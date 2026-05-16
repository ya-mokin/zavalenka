export type GameStatus =
  | 'LOBBY'
  | 'ROUND_INPUT'
  | 'ROUND_VOTING'
  | 'ROUND_RESULTS'
  | 'GAME_OVER';

export type DictionaryDifficulty = 'easy' | 'medium' | 'hard';

/** Откуда брать слова для раундов. */
export type WordSourceMode = 'random' | 'custom';

/** Своя пара «слово — словарное толкование» для режима `custom`. */
export type CustomWordEntry = {
  word: string;
  definition: string;
};

export type GameSettings = {
  inputSeconds: number;
  voteSeconds: number;
  difficulty: DictionaryDifficulty;
  /** Сколько раундов до автоматического завершения (0 = только вручную / «Завершить игру»). */
  maxRounds: number;
  /** По умолчанию `random` — встроенный словарь. */
  wordSource?: WordSourceMode;
  /** Свои слова с определениями при `wordSource === 'custom'`. */
  customWordPool?: CustomWordEntry[];
};

export type Team = {
  id: string;
  name: string;
  color: string;
  captainName: string;
  members: string[];
  score: number;
  captainSocketId: string | null;
};

export type VoteEntry = {
  teamId: string;
  definitionId: string;
};

export type SubmissionEntry = {
  teamId: string;
  text: string;
};

/** Идентификатор варианта: настоящее определение или чужая подставка. */
export type DefinitionId = 'true' | string;

export type ShuffledDefinition = {
  id: DefinitionId;
  /** Порядковый номер для экрана (1..n). */
  displayIndex: number;
  text: string;
};

export type RoundDefinitionResult = {
  id: DefinitionId;
  text: string;
  authorTeamId: string | null;
  isTrue: boolean;
  votes: { teamId: string; teamName: string }[];
};

export type Round = {
  roundNumber: number;
  word: string;
  rawDefinition: string;
  trueDefinition: string;
  submissions: SubmissionEntry[];
  votes: VoteEntry[];
  scoreDelta: Record<string, number>;
  /** Заполняется при переходе к голосованию. */
  shuffledDefinitions: ShuffledDefinition[] | null;
  /** Дедлайн текущей фазы раунда (ms epoch). */
  phaseDeadline: number | null;
};

export type GameState = {
  roomCode: string;
  hostId: string;
  status: GameStatus;
  settings: GameSettings;
  teams: Team[];
  currentRound: number;
  rounds: Round[];
  paused: boolean;
};

/** Снапшот для клиентов (без секретов). */
export type PublicGameSnapshot = {
  roomCode: string;
  status: GameStatus;
  settings: GameSettings;
  teams: Omit<Team, 'captainSocketId'>[];
  currentRound: number;
  rounds: PublicRoundSnapshot[];
  paused: boolean;
};

export type PublicRoundSnapshot = {
  roundNumber: number;
  word: string;
  /** Только для ведущего на этапе ввода — у капитанов скрыто. */
  trueDefinition?: string;
  rawDefinition?: string;
  submissions: { teamId: string; submitted: boolean }[];
  votes: { teamId: string; voted: boolean }[];
  scoreDelta: Record<string, number>;
  shuffledDefinitions: ShuffledDefinition[] | null;
  phaseDeadline: number | null;
  /** На этапе результатов. */
  resultDefinitions?: RoundDefinitionResult[];
};

export type ClientRole = 'host' | 'captain' | 'spectator';

export type SocketAuthPayload = {
  roomCode?: string;
  hostToken?: string;
  captainToken?: string;
};
