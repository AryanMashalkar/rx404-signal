// One transmission per UTC day. Everything about a day comes from its number,
// so the client and the server always agree on it.

export const EPOCH_MS = Date.UTC(2026, 11, 8); // Transmission #1
export const DAY_MS = 86_400_000;
export const MIN_F = 3;
export const MAX_F = 30;
export const HOME_F = 4.04;

export type PuzzleType = 'numbers' | 'morse' | 'spectrum' | 'picture';

export type Fragment = {
  type: PuzzleType;
  freq: number;
  answer: string;
  choices?: string[];
};

export type Day = {
  n: number;
  callsign: string;
  operator: string;
  fragments: Fragment[];
  transmitter: { x: number; y: number };
  story: string;
  signoff: string;
  /** 0 (Monday, easy) to 5 (Saturday, hard). Sunday is a blackout night. */
  level: number;
  blackout: boolean;
  weekday: string;
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const LEVEL_NAMES = ['Clear skies', 'Light static', 'Choppy', 'Heavy static', 'Storm front', 'Solar flare'];

// How hard a given night is. Difficulty climbs Monday to Saturday; Sunday the waterfall goes dark.
export function nightOf(n: number): { level: number; blackout: boolean; weekday: string } {
  const wd = new Date(EPOCH_MS + (n - 1) * DAY_MS).getUTCDay();
  return { level: wd === 0 ? 3 : wd - 1, blackout: wd === 0, weekday: WEEKDAYS[wd] ?? 'Night' };
}

// Tuning parameters that follow from the difficulty.
export function tuningFor(level: number) {
  return {
    decoys: 3 + level,
    drift: 0.12 + level * 0.05,
    lockWindow: 0.15 - level * 0.012,
    flashMs: Math.max(220, 750 - level * 110), // how long each spoken digit stays on screen
    morseUnit: Math.max(70, 120 - level * 9), // ms per morse dot
    paintAmp: Math.max(0.55, 1.1 - level * 0.1), // how bright painted pictures and words are
    interference: level >= 3, // painted words get broken up by noise
  };
}

export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dayNumber(now = Date.now()): number {
  return Math.max(1, Math.floor((now - EPOCH_MS) / DAY_MS) + 1);
}

export function msToNextDay(now = Date.now()): number {
  return DAY_MS - ((now - EPOCH_MS) % DAY_MS);
}

const CALLSIGNS = ['WNTF', 'KXLR', 'VOIDLINE', 'ECHO-4', 'R404', 'NIGHTSIDE', 'LANTERN', 'GREYWATER', 'MERIDIAN', 'STILLWAVE'];
const OPERATORS = ['Ilse, the night operator', 'M. Okafor, relief operator', 'Teodor at the desk', 'the last operator on shift', 'June, who stayed late', 'an operator who never gave a name'];
const MORSE_HARD = ['BEACON', 'SILENCE', 'FREQUENCY', 'LANTERN', 'MIDNIGHT', 'OPERATOR', 'WHISPER', 'COMPASS', 'HORIZON', 'STATION'];
const MORSE_WORDS = ['ECHO', 'MAST', 'LAMP', 'TIDE', 'RELAY', 'GHOST', 'NORTH', 'EMBER', 'STATIC', 'SIGNAL', 'TOWER', 'HOLLOW', 'CINDER', 'RIVER', 'ORBIT', 'QUIET', 'HARBOR', 'LOST', 'DRIFT', 'VAULT'];
// Pictures the station paints into the static. Key is the answer, glyph is drawn.
export const PICTURES: Record<string, string> = {
  TOWER: '🗼', EYE: '👁', KEY: '🔑', SKULL: '💀', ANCHOR: '⚓', DOVE: '🕊', MOON: '🌙', HAND: '✋',
  FISH: '🐟', TREE: '🌲', BELL: '🔔', STAR: '⭐', HOUSE: '🏠', SHIP: '🚢', BIRD: '🐦', HEART: '❤',
};
const SPECTRUM_WORDS = ['HELLO', 'LISTEN', 'FOLLOW', 'BELOW', 'HOMEWARD', 'WAKE UP', 'NOT ALONE', 'COME BACK', 'STAY', 'REMEMBER', 'KEEP TUNING', 'WE SEE YOU', 'ALMOST', 'TONIGHT'];

// The 30-night arc. Each night's broadcast is one entry, read in order.
const STORY = [
  'Something switched itself on at the old relay station tonight. Nobody has worked there in eleven years.',
  'The transmitter answered our test tone. Not with a tone. With a voice reading numbers we do not recognise.',
  'Whoever is out there knows the operators by name. They asked for Ilse. Ilse left in 2015.',
  'The numbers are not random. They are bearings, and they all point inland, away from the relay.',
  'A second carrier appeared under the first one tonight, very faint, like someone breathing on the line.',
  'We sent a listener to the relay. The doors were locked from inside. The lamp in the mast was lit.',
  'The broadcast mentioned this community by name tonight. It said it could hear you tuning.',
  'Every listener who locks on makes the signal a little stronger. We think it is using us as an antenna.',
  'Tonight it played back a recording from the night the station closed. There was someone else in the room.',
  'It asked a question for the first time: how many of you are listening? Keep your logs honest.',
  'The bearings from last night crossed in a place that is not on any map we own.',
  'A retired engineer wrote in. She says the station never had a transmitter that powerful.',
  'The voice is getting clearer. It is not a recording. It hesitates. It corrects itself.',
  'Tonight the station went silent for nine minutes, then came back mid-sentence, as if it had been interrupted.',
  'Halfway. Whoever it is says the signal will stop on the thirtieth night unless someone answers in kind.',
  'It knows which of you tuned in first. It thanked you by callsign.',
  'The second carrier is a person. It said one word tonight before the static took it: stay.',
  'Our map of bearings is tightening. The crowd is closing in on the source.',
  'Someone has been leaving the relay lamp on for eleven years. The power bills were paid in cash.',
  'Tonight the voice read out the names of every operator who ever worked here, and then one more.',
  'The extra name is not in any record. The station logs from 2015 have a page torn out.',
  'It is asking for directions now. It says it is lost, and that you are the only ones who answer.',
  'The bearings point to the same place every night now. The crowd has found it.',
  'Whatever is broadcasting is moving toward the coast, toward the relay, toward home.',
  'Tonight it was so close the dial barely had to turn. The static sounded almost like rain.',
  'It told us what happened the night the station closed. The page we lost is the last operator signing off.',
  'Three nights left. The voice is calm. It says it is not afraid of the quiet.',
  'It asked everyone to tune in together tomorrow. It wants to hear a full room one last time.',
  'Every listener at once. The carrier was the strongest it has ever been. It said thank you.',
  'Final transmission. The relay lamp went dark at midnight. The operator signed off properly this time. Goodnight, and thank you for listening.',
];

export function genDay(n: number): Day {
  const R = rng(fnv(`rx404-signal/${n}`));
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(R() * arr.length)] as T;

  // three frequencies, far apart, clear of the home carrier
  const freqs: number[] = [];
  for (let guard = 0; freqs.length < 3 && guard < 500; guard++) {
    const f = Math.round((6 + R() * 22) * 100) / 100;
    if (freqs.every((x) => Math.abs(x - f) > 5) && Math.abs(f - HOME_F) > 2) freqs.push(f);
  }
  while (freqs.length < 3) freqs.push([8.4, 16.6, 25.2][freqs.length] ?? 12);

  // puzzle order rotates through the week
  const orders: PuzzleType[][] = [
    ['numbers', 'morse', 'picture'],
    ['morse', 'picture', 'spectrum'],
    ['picture', 'spectrum', 'numbers'],
    ['spectrum', 'numbers', 'morse'],
    ['numbers', 'picture', 'morse'],
    ['morse', 'numbers', 'spectrum'],
    ['picture', 'morse', 'numbers'],
  ];
  const night = nightOf(n);
  // blackout nights are played by ear: no pictures or words in a dark waterfall
  const order = night.blackout ? (['numbers', 'morse', 'numbers'] as PuzzleType[]) : orders[(n - 1) % orders.length] ?? orders[0]!;

  const answerFor = (t: PuzzleType): string => {
    if (t === 'numbers') return String(Math.floor(R() * 9000) + 1000);
    if (t === 'morse') return night.level >= 4 ? pick(MORSE_HARD) : pick(MORSE_WORDS);
    if (t === 'picture') return pick(Object.keys(PICTURES));
    return pick(SPECTRUM_WORDS);
  };

  const fragments: Fragment[] = order.map((type, i) => ({ type, freq: freqs[i]!, answer: answerFor(type) }));
  // the picture puzzle offers six choices, the answer among them, same for everyone
  for (const f of fragments) {
    if (f.type !== 'picture') continue;
    const pool = Object.keys(PICTURES).filter((k) => k !== f.answer);
    const choices = [f.answer];
    while (choices.length < 6 && pool.length) choices.push(pool.splice(Math.floor(R() * pool.length), 1)[0]!);
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      [choices[i], choices[j]] = [choices[j]!, choices[i]!];
    }
    f.choices = choices;
  }
  const story = STORY[(n - 1) % STORY.length] ?? STORY[0]!;

  return {
    n,
    callsign: pick(CALLSIGNS),
    operator: pick(OPERATORS),
    fragments,
    transmitter: { x: 0.32 + R() * 0.58, y: 0.12 + R() * 0.76 },
    story,
    signoff: `If you can hear this, keep listening. Tomorrow at midnight, same dial.`,
    ...night,
  };
}

// Where a listener sits on the map. Stable per username.
export function listeningPost(username: string): { x: number; y: number } {
  const r = rng(fnv(`post/${username.toLowerCase()}`));
  return { x: 0.05 + r() * 0.9, y: 0.05 + r() * 0.9 };
}

export function normalise(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
};

// Scoring. Kept in shared code so the client can show the same breakdown the server records.
export type ScoreParts = { speed: number; clean: number; fix: number; bonus: number; total: number };

// Night bonus: harder nights pay more, blackout nights pay most. The scanner forfeits it.
export function nightBonus(n: number, assisted: boolean): number {
  if (assisted) return 0;
  const night = nightOf(n);
  return night.blackout ? 150 : night.level * 20;
}

export function scoreFor(ms: number, misses: number, assisted: boolean, fixDistance: number | null, n = 0): ScoreParts {
  const secs = ms / 1000;
  const speed = Math.round(Math.max(0, 500 - Math.max(0, secs - 30) * 2));
  const clean = Math.max(0, 300 - misses * 60 - (assisted ? 150 : 0));
  const fix = fixDistance === null ? 0 : Math.round(Math.max(0, 1 - fixDistance / 0.35) * 200);
  const bonus = n > 0 ? nightBonus(n, assisted) : 0;
  return { speed, clean, fix, bonus, total: speed + clean + fix + bonus };
}

// A listener's bearing to the transmitter. Better runs give tighter bearings.
export function bearingFor(
  post: { x: number; y: number },
  tx: { x: number; y: number },
  misses: number,
  assisted: boolean,
  salt: string
): { angle: number; err: number } {
  const r = rng(fnv(`bearing/${salt}`));
  const err = 3 + misses * 3 + (assisted ? 6 : 0);
  const true_ = Math.atan2(tx.y - post.y, tx.x - post.x);
  const noise = ((r() * 2 - 1) * err * Math.PI) / 180;
  return { angle: true_ + noise, err };
}

export function rankName(streak: number): string {
  if (streak >= 20) return 'Ghost Hunter';
  if (streak >= 10) return 'Chief Operator';
  if (streak >= 5) return 'Operator';
  if (streak >= 2) return 'Night Listener';
  return 'Listener';
}

const REPLIES = [
  'We heard you, u/{u}. Keep the dial where it is.',
  'u/{u}, the operator read your message out loud. Twice.',
  'Received, u/{u}. The carrier held steady while we listened.',
  'u/{u}: the station does not answer questions. Tonight it made an exception.',
  'Logged, u/{u}. Your words are on the tape now.',
  'u/{u}, it repeated your last line back at 03:17. We do not know why.',
];

export function stationReply(day: number, user: string): string {
  const r = rng(fnv(`reply/${day}/${user}`));
  return (REPLIES[Math.floor(r() * REPLIES.length)] ?? REPLIES[0]!).replace('{u}', user);
}

// ---------- badges ----------
export const BADGES: Record<string, { name: string; how: string }> = {
  first_light: { name: 'First light', how: 'Log your first night' },
  clean_ear: { name: 'Clean ear', how: 'A night with no misses' },
  quick_hands: { name: 'Quick hands', how: 'All three fragments in under a minute' },
  bullseye: { name: 'Bullseye', how: 'Fix within a hair of the transmitter' },
  early_ear: { name: 'Early ear', how: 'One of the first three bearings of a night' },
  lights_out: { name: 'Lights out', how: 'Clear a blackout night without the scanner' },
  solar: { name: 'Flare rider', how: 'Clear a Saturday solar flare without the scanner' },
  streak_3: { name: 'Regular', how: 'Three nights in a row' },
  streak_7: { name: 'Night shift', how: 'Seven nights in a row' },
  intercept: { name: 'Interceptor', how: 'Find the hidden second station' },
  collector: { name: 'Archivist', how: 'Collect eight signs' },
};

// One hidden station a night: never drawn on the waterfall, only heard and felt on the needle.
export function secretFor(n: number, avoid: number[]): number {
  const r = rng(fnv(`secret/${n}`));
  for (let g = 0; g < 200; g++) {
    const f = Math.round((5 + r() * 24) * 100) / 100;
    if (avoid.every((a) => Math.abs(a - f) > 1.4) && Math.abs(f - HOME_F) > 1.4) return f;
  }
  return 27.7;
}

const INTERCEPTS = [
  'is anyone still on this frequency',
  'the lamp is on because I left it on',
  'do not tell Ilse I am still here',
  'page fourteen of the log is under the floor',
  'the bearings are lying to you, a little',
  'eleven years is not that long, for a signal',
  'I can hear you breathing on the line',
  'tell the next one to listen lower',
];
export function interceptLine(n: number): string {
  return INTERCEPTS[fnv(`icpt/${n}`) % INTERCEPTS.length] ?? INTERCEPTS[0]!;
}
