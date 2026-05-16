import { nanoid, customAlphabet } from 'nanoid';
import type { Server, Socket } from 'socket.io';
import type {
  GameSettings,
  GameState,
  PublicGameSnapshot,
  Round,
  Team,
} from '@zavalinka/shared';
import {
  applyScoreDelta,
  computeRoundScoreDelta,
  DEFAULT_SETTINGS,
  definitionIdForSubmission,
  shuffleArray,
  shuffleDefinitions,
  toPublicSnapshot,
} from './engine.js';
import { pickWordForRound, normalizeCustomWordPool, prepareDefinitionPipeline } from '../words/pipeline.js';

const genRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 5);
const MAX_DEF_LEN = 280;
const MIN_TEAMS_TO_START = 2;

export type CaptainSession = {
  teamId: string;
  captainToken: string;
};

export class GameRoom {
  readonly roomCode: string;
  readonly hostToken: string;
  readonly hostId: string;
  private hostSocketId: string | null = null;
  private captainTokens = new Map<string, string>(); // teamId -> token
  private tokenToTeam = new Map<string, string>(); // captainToken -> teamId
  private usedWords = new Set<string>();
  private state: GameState;
  private inputTimer: ReturnType<typeof setTimeout> | null = null;
  private voteTimer: ReturnType<typeof setTimeout> | null = null;
  private pauseAnchor: number | null = null;

  constructor(
    roomCode: string,
    hostToken: string,
    hostId: string,
    initial: GameState,
    private readonly io: Server,
    private readonly clientOrigin: string,
  ) {
    this.roomCode = roomCode;
    this.hostToken = hostToken;
    this.hostId = hostId;
    this.state = initial;
  }

  static async create(io: Server, clientOrigin: string, settings: Partial<GameSettings>): Promise<GameRoom> {
    const roomCode = genRoomCode();
    const hostToken = nanoid(24);
    const hostId = nanoid(12);
    const merged: GameSettings = { ...DEFAULT_SETTINGS, ...settings };
    merged.wordSource = settings.wordSource ?? merged.wordSource ?? 'random';
    if (merged.wordSource === 'custom') {
      merged.customWordPool = normalizeCustomWordPool(settings.customWordPool);
      if (!merged.customWordPool.length) {
        throw new Error('В режиме «свой список» нужно хотя бы одно слово с непустым определением');
      }
    } else {
      merged.customWordPool = [];
    }
    const state: GameState = {
      roomCode,
      hostId,
      status: 'LOBBY',
      settings: merged,
      teams: [],
      currentRound: 0,
      rounds: [],
      paused: false,
    };
    return new GameRoom(roomCode, hostToken, hostId, state, io, clientOrigin);
  }

  getState(): GameState {
    return this.state;
  }

  getJoinLink(): string {
    return `${this.clientOrigin.replace(/\/$/, '')}/join/${this.roomCode}`;
  }

  isHostToken(t: string | undefined): boolean {
    return !!t && t === this.hostToken;
  }

  resolveCaptainToken(token: string | undefined): CaptainSession | null {
    if (!token) return null;
    const teamId = this.tokenToTeam.get(token);
    if (!teamId) return null;
    return { teamId, captainToken: token };
  }

  attachHostSocket(socketId: string): void {
    this.hostSocketId = socketId;
  }

  detachSocket(socketId: string): void {
    if (this.hostSocketId === socketId) this.hostSocketId = null;
    for (const t of this.state.teams) {
      if (t.captainSocketId === socketId) {
        t.captainSocketId = null;
      }
    }
  }

  attachCaptainSocket(teamId: string, socketId: string): void {
    const team = this.state.teams.find((t) => t.id === teamId);
    if (team) team.captainSocketId = socketId;
  }

  private clearTimers(): void {
    if (this.inputTimer) clearTimeout(this.inputTimer);
    if (this.voteTimer) clearTimeout(this.voteTimer);
    this.inputTimer = null;
    this.voteTimer = null;
  }

  private broadcast(): void {
    const roomName = `room:${this.roomCode}`;
    for (const sock of this.io.sockets.adapter.rooms.get(roomName) ?? []) {
      const s = this.io.sockets.sockets.get(sock);
      if (!s) continue;
      const snap = this.snapshotForSocket(s);
      s.emit('state:update', snap);
    }
  }

  snapshotForSocket(socket: Socket): PublicGameSnapshot {
    const isHost = socket.data.isHost === true;
    let snap = toPublicSnapshot(this.state, isHost);
    const cap = socket.data.captain as CaptainSession | undefined;
    if (cap && this.state.status === 'ROUND_VOTING') {
      snap = this.filterVotingForCaptain(snap, cap.teamId);
    }
    return snap;
  }

  private filterVotingForCaptain(snap: PublicGameSnapshot, teamId: string): PublicGameSnapshot {
    const ownId = definitionIdForSubmission(teamId);
    const rounds = snap.rounds.map((r) => {
      if (!r.shuffledDefinitions) return r;
      const filtered = shuffleArray(r.shuffledDefinitions.filter((d) => d.id !== ownId)).map((d, i) => ({
        ...d,
        displayIndex: i + 1,
      }));
      return { ...r, shuffledDefinitions: filtered };
    });
    return { ...snap, rounds };
  }

  private scheduleInputDeadline(): void {
    this.clearTimers();
    const round = this.currentRoundObj();
    if (!round || this.state.paused) return;
    const ms = Math.max(0, (round.phaseDeadline ?? 0) - Date.now());
    this.inputTimer = setTimeout(() => void this.onInputDeadline(), ms);
  }

  private scheduleVoteDeadline(): void {
    this.clearTimers();
    const round = this.currentRoundObj();
    if (!round || this.state.paused) return;
    const ms = Math.max(0, (round.phaseDeadline ?? 0) - Date.now());
    this.voteTimer = setTimeout(() => void this.onVoteDeadline(), ms);
  }

  private async onInputDeadline(): Promise<void> {
    if (this.state.status !== 'ROUND_INPUT') return;
    if (this.state.paused) return;
    await this.beginVotingInternal();
  }

  private async onVoteDeadline(): Promise<void> {
    if (this.state.status !== 'ROUND_VOTING') return;
    if (this.state.paused) return;
    this.finishVotingInternal();
  }

  private currentRoundObj(): Round | undefined {
    return this.state.rounds[this.state.rounds.length - 1];
  }

  async startGame(): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.state.status !== 'LOBBY') return { ok: false, error: 'Игра уже началась' };
    if (this.state.teams.length < MIN_TEAMS_TO_START) return { ok: false, error: 'Нужно минимум две команды' };
    if (this.state.paused) return { ok: false, error: 'Игра на паузе' };
    if (
      (this.state.settings.wordSource ?? 'random') === 'custom' &&
      !normalizeCustomWordPool(this.state.settings.customWordPool).length
    ) {
      return { ok: false, error: 'Пустой список своих слов — создайте игру заново с непустым списком' };
    }
    this.state.currentRound = 1;
    this.state.rounds = [];
    await this.pushNewRound(1);
    this.state.status = 'ROUND_INPUT';
    this.broadcast();
    this.scheduleInputDeadline();
    return { ok: true };
  }

  private async pushNewRound(num: number): Promise<void> {
    const entry = pickWordForRound(this.state.settings, this.usedWords);
    this.usedWords.add(entry.word.toLowerCase());
    const prep = await prepareDefinitionPipeline(entry.word, entry.rawDefinition);
    const round: Round = {
      roundNumber: num,
      word: entry.word,
      rawDefinition: prep.rawDefinition,
      trueDefinition: prep.trueDefinition,
      submissions: [],
      votes: [],
      scoreDelta: {},
      shuffledDefinitions: null,
      phaseDeadline: Date.now() + this.state.settings.inputSeconds * 1000,
    };
    this.state.rounds.push(round);
  }

  async skipWord(): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.state.status !== 'ROUND_INPUT') return { ok: false, error: 'Пропуск доступен только на этапе ввода' };
    const r = this.currentRoundObj();
    if (!r) return { ok: false, error: 'Нет активного раунда' };
    this.usedWords.delete(r.word.toLowerCase());
    this.state.rounds.pop();
    await this.pushNewRound(r.roundNumber);
    this.broadcast();
    this.clearTimers();
    this.scheduleInputDeadline();
    return { ok: true };
  }

  async goVote(): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.state.status !== 'ROUND_INPUT') return { ok: false, error: 'Неверная фаза' };
    await this.beginVotingInternal();
    return { ok: true };
  }

  private async beginVotingInternal(): Promise<void> {
    if (this.state.status !== 'ROUND_INPUT') return;
    const round = this.currentRoundObj();
    if (!round) return;
    this.clearTimers();
    round.shuffledDefinitions = shuffleDefinitions(round.word, round.trueDefinition, round.submissions);
    round.votes = [];
    round.phaseDeadline = Date.now() + this.state.settings.voteSeconds * 1000;
    this.state.status = 'ROUND_VOTING';
    this.broadcast();
    this.scheduleVoteDeadline();
  }

  showResults(): { ok: true } | { ok: false; error: string } {
    if (this.state.status !== 'ROUND_VOTING') return { ok: false, error: 'Сейчас не голосование' };
    this.clearTimers();
    this.finishVotingInternal();
    return { ok: true };
  }

  private finishVotingInternal(): void {
    const round = this.currentRoundObj();
    if (!round || this.state.status !== 'ROUND_VOTING') return;
    const delta = computeRoundScoreDelta({
      teams: this.state.teams,
      votes: round.votes,
      submissions: round.submissions,
    });
    round.scoreDelta = delta;
    this.state.teams = applyScoreDelta(this.state.teams, delta);
    round.phaseDeadline = null;
    this.state.status = 'ROUND_RESULTS';
    this.broadcast();
  }

  async nextRound(): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.state.status !== 'ROUND_RESULTS') return { ok: false, error: 'Сначала завершите текущий раунд' };
    const max = this.state.settings.maxRounds;
    if (max > 0 && this.state.currentRound >= max) {
      this.endGame();
      return { ok: true };
    }
    this.state.currentRound += 1;
    await this.pushNewRound(this.state.currentRound);
    this.state.status = 'ROUND_INPUT';
    this.broadcast();
    this.scheduleInputDeadline();
    return { ok: true };
  }

  endGame(): void {
    this.clearTimers();
    this.state.status = 'GAME_OVER';
    this.broadcast();
  }

  updateSettings(patch: Partial<GameSettings>): { ok: true } | { ok: false; error: string } {
    if (this.state.status !== 'LOBBY') return { ok: false, error: 'Настройки можно менять только в лобби' };
    const next: GameSettings = {
      ...this.state.settings,
      ...patch,
      inputSeconds: clamp(patch.inputSeconds ?? this.state.settings.inputSeconds, 20, 600),
      voteSeconds: clamp(patch.voteSeconds ?? this.state.settings.voteSeconds, 15, 300),
      maxRounds: clamp(patch.maxRounds ?? this.state.settings.maxRounds, 0, 50),
    };
    if (patch.customWordPool !== undefined) {
      next.customWordPool = normalizeCustomWordPool(patch.customWordPool);
    }
    if (patch.wordSource === 'random') {
      next.customWordPool = [];
    }
    if ((next.wordSource ?? 'random') === 'custom' && !normalizeCustomWordPool(next.customWordPool).length) {
      return { ok: false, error: 'В режиме «свой список» нужны слова с определениями' };
    }
    this.state.settings = next;
    this.broadcast();
    return { ok: true };
  }

  pauseToggle(): void {
    this.state.paused = !this.state.paused;
    if (this.state.paused) {
      this.pauseAnchor = Date.now();
      this.clearTimers();
    } else if (this.pauseAnchor) {
      const pausedMs = Date.now() - this.pauseAnchor;
      const round = this.currentRoundObj();
      if (round?.phaseDeadline) round.phaseDeadline += pausedMs;
      this.pauseAnchor = null;
      if (this.state.status === 'ROUND_INPUT') this.scheduleInputDeadline();
      if (this.state.status === 'ROUND_VOTING') this.scheduleVoteDeadline();
    }
    this.broadcast();
  }

  removeTeam(teamId: string): { ok: true } | { ok: false; error: string } {
    if (this.state.status !== 'LOBBY') return { ok: false, error: 'Удалять команды можно только до старта' };
    const before = this.state.teams.length;
    this.state.teams = this.state.teams.filter((t) => t.id !== teamId);
    const tok = [...this.tokenToTeam.entries()].find(([, id]) => id === teamId)?.[0];
    if (tok) this.tokenToTeam.delete(tok);
    this.captainTokens.delete(teamId);
    if (before === this.state.teams.length) return { ok: false, error: 'Команда не найдена' };
    this.broadcast();
    return { ok: true };
  }

  joinTeam(input: {
    teamName: string;
    captainName: string;
    color: string;
    members: string[];
  }): { ok: true; teamId: string; captainToken: string } | { ok: false; error: string } {
    if (this.state.status === 'GAME_OVER') return { ok: false, error: 'Игра завершена' };
    const name = input.teamName.trim();
    if (name.length < 2 || name.length > 30) return { ok: false, error: 'Название команды: 2–30 символов' };
    if (this.state.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, error: 'Имя команды занято' };
    }
    if (this.state.teams.some((t) => t.color === input.color)) {
      return { ok: false, error: 'Цвет занят' };
    }
    const team: Team = {
      id: nanoid(10),
      name,
      color: input.color,
      captainName: input.captainName.trim(),
      members: input.members.map((m) => m.trim()).filter(Boolean),
      score: 0,
      captainSocketId: null,
    };
    const captainToken = nanoid(32);
    this.captainTokens.set(team.id, captainToken);
    this.tokenToTeam.set(captainToken, team.id);
    this.state.teams.push(team);
    this.broadcast();
    return { ok: true, teamId: team.id, captainToken };
  }

  submitDefinition(teamId: string, text: string): { ok: true } | { ok: false; error: string } {
    if (this.state.status !== 'ROUND_INPUT') return { ok: false, error: 'Сейчас не этап ввода' };
    const round = this.currentRoundObj();
    if (!round?.phaseDeadline || Date.now() > round.phaseDeadline) return { ok: false, error: 'Время вышло' };
    const trimmed = text.trim();
    if (!trimmed) return { ok: false, error: 'Пустой текст' };
    if (trimmed.length > MAX_DEF_LEN) return { ok: false, error: `Максимум ${MAX_DEF_LEN} символов` };
    const idx = round.submissions.findIndex((s) => s.teamId === teamId);
    if (idx >= 0) round.submissions[idx] = { teamId, text: trimmed };
    else round.submissions.push({ teamId, text: trimmed });
    this.broadcast();
    return { ok: true };
  }

  vote(teamId: string, definitionId: string): { ok: true } | { ok: false; error: string } {
    if (this.state.status !== 'ROUND_VOTING') return { ok: false, error: 'Сейчас не голосование' };
    const round = this.currentRoundObj();
    if (!round?.shuffledDefinitions) return { ok: false, error: 'Нет вариантов' };
    if (!round.phaseDeadline || Date.now() > round.phaseDeadline) return { ok: false, error: 'Время вышло' };
    if (definitionId === definitionIdForSubmission(teamId)) return { ok: false, error: 'Нельзя голосовать за свой вариант' };
    const allowed = new Set(round.shuffledDefinitions.map((d) => String(d.id)));
    if (!allowed.has(String(definitionId))) return { ok: false, error: 'Неверный вариант' };
    const existing = round.votes.findIndex((v) => v.teamId === teamId);
    if (existing >= 0) round.votes[existing] = { teamId, definitionId };
    else round.votes.push({ teamId, definitionId });
    this.broadcast();
    return { ok: true };
  }

  enterRoom(socket: Socket): void {
    socket.join(`room:${this.roomCode}`);
    this.broadcast();
  }

  afterConnection(): void {
    this.broadcast();
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export const rooms = new Map<string, GameRoom>();
export const hostTokenIndex = new Map<string, string>();
