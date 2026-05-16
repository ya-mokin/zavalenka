import { randomInt } from 'node:crypto';
import type {
  DefinitionId,
  GameSettings,
  GameState,
  GameStatus,
  PublicGameSnapshot,
  PublicRoundSnapshot,
  Round,
  RoundDefinitionResult,
  ShuffledDefinition,
  SubmissionEntry,
  Team,
  VoteEntry,
} from '@zavalinka/shared';

export const DEFAULT_SETTINGS: GameSettings = {
  inputSeconds: 90,
  voteSeconds: 45,
  difficulty: 'medium',
  maxRounds: 3,
  wordSource: 'random',
  customWordPool: [],
};

export function definitionIdForSubmission(teamId: string): DefinitionId {
  return `sub_${teamId}`;
}

export function isSubmissionId(id: DefinitionId): boolean {
  return id !== 'true' && id.startsWith('sub_');
}

export function teamIdFromSubmissionId(id: DefinitionId): string | null {
  if (!isSubmissionId(id)) return null;
  return id.slice(4);
}

/** Копия массива в случайном порядке (Fisher–Yates, `crypto.randomInt`). */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function shuffleDefinitions(
  _word: string,
  trueText: string,
  submissions: SubmissionEntry[],
): ShuffledDefinition[] {
  const items: ShuffledDefinition[] = [
    { id: 'true', displayIndex: 0, text: trueText },
    ...submissions
      .filter((s) => s.text.trim().length > 0)
      .map((s) => ({
        id: definitionIdForSubmission(s.teamId) as DefinitionId,
        displayIndex: 0,
        text: s.text.trim(),
      })),
  ];
  const shuffled = shuffleArray(items);
  shuffled.forEach((it, idx) => {
    it.displayIndex = idx + 1;
  });
  return shuffled;
}

export type ScoreRoundInput = {
  teams: Team[];
  votes: VoteEntry[];
  submissions: SubmissionEntry[];
};

/** +2 за голос за правду; +1 за каждый чужой голос за твою подделку. */
export function computeRoundScoreDelta(input: ScoreRoundInput): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const t of input.teams) deltas[t.id] = 0;

  for (const v of input.votes) {
    if (v.definitionId === 'true') {
      deltas[v.teamId] = (deltas[v.teamId] ?? 0) + 2;
      continue;
    }
    const author = teamIdFromSubmissionId(v.definitionId);
    if (!author || author === v.teamId) continue;
    deltas[author] = (deltas[author] ?? 0) + 1;
  }

  return deltas;
}

export function buildResultDefinitions(
  teams: Team[],
  trueText: string,
  submissions: SubmissionEntry[],
  votes: VoteEntry[],
): RoundDefinitionResult[] {
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? id;

  const defs: RoundDefinitionResult[] = [
    {
      id: 'true',
      text: trueText,
      authorTeamId: null,
      isTrue: true,
      votes: [],
    },
    ...submissions
      .filter((s) => s.text.trim().length > 0)
      .map((s) => ({
        id: definitionIdForSubmission(s.teamId) as DefinitionId,
        text: s.text.trim(),
        authorTeamId: s.teamId,
        isTrue: false,
        votes: [] as { teamId: string; teamName: string }[],
      })),
  ];

  for (const v of votes) {
    const row = defs.find((d) => d.id === v.definitionId);
    if (!row) continue;
    row.votes.push({ teamId: v.teamId, teamName: teamName(v.teamId) });
  }
  return defs;
}

export function applyScoreDelta(teams: Team[], delta: Record<string, number>): Team[] {
  return teams.map((t) => ({
    ...t,
    score: t.score + (delta[t.id] ?? 0),
  }));
}

function submissionForTeam(round: Round, teamId: string): SubmissionEntry | undefined {
  return round.submissions.find((s) => s.teamId === teamId);
}

function voteForTeam(round: Round, teamId: string): VoteEntry | undefined {
  return round.votes.find((v) => v.teamId === teamId);
}

export function toPublicRound(round: Round, status: GameStatus, forHost: boolean, teams: Team[]): PublicRoundSnapshot {
  const hideTruth = status === 'ROUND_INPUT' && !forHost;

  const submissionsSummary = teams.map((t) => {
    const s = submissionForTeam(round, t.id);
    return { teamId: t.id, submitted: !!s && s.text.trim().length > 0 };
  });

  const votesSummary = teams.map((t) => {
    const v = voteForTeam(round, t.id);
    return { teamId: t.id, voted: !!v && !!v.definitionId };
  });

  const base: PublicRoundSnapshot = {
    roundNumber: round.roundNumber,
    word: round.word,
    submissions: submissionsSummary,
    votes: votesSummary,
    scoreDelta: round.scoreDelta,
    shuffledDefinitions:
      status === 'ROUND_VOTING' || status === 'ROUND_RESULTS' || status === 'GAME_OVER'
        ? round.shuffledDefinitions
        : null,
    phaseDeadline: round.phaseDeadline,
  };

  if (!hideTruth) {
    base.trueDefinition = round.trueDefinition;
    base.rawDefinition = round.rawDefinition;
  }

  if (status === 'ROUND_RESULTS' || status === 'GAME_OVER') {
    base.resultDefinitions = buildResultDefinitions(
      teams,
      round.trueDefinition,
      round.submissions,
      round.votes,
    );
  }

  return base;
}

export function toPublicSnapshot(state: GameState, forHost: boolean): PublicGameSnapshot {
  return {
    roomCode: state.roomCode,
    status: state.status,
    settings: state.settings,
    teams: state.teams.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      captainName: t.captainName,
      members: t.members,
      score: t.score,
    })),
    currentRound: state.currentRound,
    rounds: state.rounds.map((r) => toPublicRound(r, state.status, forHost, state.teams)),
    paused: state.paused,
  };
}
