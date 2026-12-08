export type Bearing = { user: string; x: number; y: number; angle: number; err: number };
export type Heard = { user: string; text: string };
export type LeaderRow = { user: string; score: number };

export type Result = {
  score: number;
  speed: number;
  clean: number;
  fix: number;
  bonus?: number;
  ms: number;
  misses: number;
  assisted: boolean;
  fixX: number;
  fixY: number;
  distance: number;
  rank: number;
  of: number;
};

export type Me = {
  username: string | null;
  post: { x: number; y: number } | null;
  streak: number;
  best: number;
  title: string;
  solved: boolean;
  result: Result | null;
  logbook: { signs: string[]; stations: string[] };
  badges: string[];
};

export type StateResponse = {
  type: 'state';
  day: number;
  today: number;
  live: boolean;
  operators: number;
  me: Me;
  bearings: Bearing[];
  top: LeaderRow[];
  transmitter: { x: number; y: number } | null; // revealed only once you have a fix, or on past days
  heard: Heard | null; // last night's top comment, which the station answers
};

export type SolveRequest = { day: number; answers: string[]; ms: number; misses: number; assisted: boolean };
export type StartRequest = { day: number };
export type CheckRequest = { day: number; i: number; answer: string; assisted: boolean };
export type CheckResponse = { type: 'check'; ok: boolean; correct: boolean; message?: string };
export type SolveResponse = { type: 'solve'; ok: boolean; message?: string; bearings: Bearing[] };

export type FixRequest = { day: number; x: number; y: number };
export type FixResponse = {
  type: 'fix';
  ok: boolean;
  message?: string;
  result: Result | null;
  transmitter: { x: number; y: number } | null;
  top: LeaderRow[];
  streak: number;
  title: string;
  logbook: { signs: string[]; stations: string[] };
  badges: string[];
  earned: string[]; // badges first earned on this fix
};

export type SplashResponse = { type: 'splash'; day: number; live: boolean; operators: number; streak: number; solved: boolean; callsign: string };
