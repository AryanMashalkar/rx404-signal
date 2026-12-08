import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type { Bearing, CheckRequest, CheckResponse, FixRequest, FixResponse, Result, SolveRequest, SolveResponse, SplashResponse, StartRequest, StateResponse } from '../../shared/api';
import { bearingFor, dayNumber, genDay, nightOf, secretFor, listeningPost, normalise, rankName, scoreFor } from '../../shared/daily';
import { K, award, badgesFor, bearingsFor, dayForPost, getRun, heardFor, logbookFor, putRun, recordStreak, resultFor, topFor, transmitterFor, userStats } from '../core/store';

// Floor on a run's time. Speed points are full under 30s anyway, so this only keeps logs sane.
const MIN_RUN_MS = 10_000;
const EMPTY_LOG = { signs: [] as string[], stations: [] as string[] };
const BULLSEYE = 0.03;

export const api = new Hono();

const me = async () => (await reddit.getCurrentUsername()) ?? null;

api.get('/splash', async (c) => {
  const today = dayNumber();
  const day = await dayForPost(context.postId, today);
  const user = await me();
  const [operators, stats, solved] = await Promise.all([
    redis.hLen(K.bearings(day)),
    user ? userStats(user) : Promise.resolve({ streak: 0, last: 0, best: 0 }),
    user ? redis.hGet(K.results(day), user) : Promise.resolve(undefined),
  ]);
  return c.json<SplashResponse>({ type: 'splash', day, live: day === today, operators, streak: stats.streak, solved: !!solved, callsign: genDay(day).callsign });
});

api.get('/state', async (c) => {
  const today = dayNumber();
  const day = await dayForPost(context.postId, today);
  const user = await me();
  const live = day === today;
  const [bearings, top, stats, result, solvedRaw, operators, heard, logbook, badges] = await Promise.all([
    bearingsFor(day),
    topFor(day),
    user ? userStats(user) : Promise.resolve({ streak: 0, last: 0, best: 0 }),
    user ? resultFor(day, user) : Promise.resolve(null),
    user ? redis.hGet(K.solve(day), user) : Promise.resolve(undefined),
    redis.hLen(K.bearings(day)),
    heardFor(day),
    user ? logbookFor(user) : Promise.resolve(EMPTY_LOG),
    user ? badgesFor(user) : Promise.resolve([] as string[]),
  ]);
  const solved = !!solvedRaw;
  const showBearings = solved || !live;
  return c.json<StateResponse>({
    type: 'state',
    day,
    today,
    live,
    operators,
    me: { username: user, post: user ? listeningPost(user) : null, streak: stats.streak, best: stats.best, title: rankName(stats.streak), solved, result, logbook, badges },
    bearings: showBearings ? bearings : [],
    top,
    transmitter: result || !live ? await transmitterFor(day) : null,
    heard,
  });
});

// The clock starts on the server when you first touch the dial.
api.post('/start', async (c) => {
  const user = await me();
  const body = await c.req.json<StartRequest>();
  const today = dayNumber();
  if (!user || body.day !== today) return c.json({ ok: false }, 400);
  if (!(await getRun(today, user))) await putRun(today, user, { start: Date.now(), misses: 0, assisted: false, step: 0 });
  return c.json({ ok: true });
});

// Each decode is checked and counted on the server, so misses can't be hidden.
api.post('/check', async (c) => {
  const user = await me();
  const body = await c.req.json<CheckRequest>();
  const today = dayNumber();
  const fail = (message: string) => c.json<CheckResponse>({ type: 'check', ok: false, correct: false, message }, 400);
  if (!user) return fail('Log in to Reddit to play.');
  if (body.day !== today) return fail('That transmission has ended.');
  const run = await getRun(today, user);
  if (!run) return fail('Tune in first.');
  const d = genDay(today);
  const i = Math.floor(Number(body.i));
  const f = d.fragments[i];
  if (!f || i !== run.step) return c.json<CheckResponse>({ type: 'check', ok: true, correct: i < run.step });
  const correct = normalise(String(body.answer ?? '')) === normalise(f.answer);
  if (correct) run.step++;
  else run.misses = Math.min(50, run.misses + 1);
  run.assisted = run.assisted || !!body.assisted;
  await putRun(today, user, run);
  return c.json<CheckResponse>({ type: 'check', ok: true, correct });
});

api.post('/solve', async (c) => {
  const user = await me();
  const body = await c.req.json<SolveRequest>();
  const today = dayNumber();
  const fail = (message: string) => c.json<SolveResponse>({ type: 'solve', ok: false, message, bearings: [] }, 400);
  if (!user) return fail('Log in to Reddit to log your transmission.');
  if (body.day !== today) return fail('That transmission has ended. Tune in to today’s.');
  const d = genDay(today);
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const good = d.fragments.every((f, i) => normalise(String(answers[i] ?? '')) === normalise(f.answer));
  if (!good) return fail('Those fragments do not match tonight’s broadcast.');
  const run = await getRun(today, user);
  if (!run || run.step < d.fragments.length) return fail('Decode all three fragments on the receiver first.');
  const ms = Math.max(MIN_RUN_MS, Math.min(3_600_000, Date.now() - run.start));
  const misses = run.misses;
  const assisted = run.assisted || !!body.assisted;

  const existing = await redis.hGet(K.solve(today), user);
  if (!existing) {
    const order = (await redis.hLen(K.solve(today))) + 1;
    await redis.hSet(K.solve(today), { [user]: JSON.stringify({ ms, misses, assisted, order }) });
    const post = listeningPost(user);
    const b = bearingFor(post, await transmitterFor(today), misses, assisted, `${today}/${user}`);
    const bearing: Bearing = { user, x: post.x, y: post.y, angle: b.angle, err: b.err };
    await redis.hSet(K.bearings(today), { [user]: JSON.stringify(bearing) });
  }
  return c.json<SolveResponse>({ type: 'solve', ok: true, bearings: await bearingsFor(today) });
});

api.post('/fix', async (c) => {
  const user = await me();
  const body = await c.req.json<FixRequest>();
  const today = dayNumber();
  const fail = (message: string) =>
    c.json<FixResponse>({ type: 'fix', ok: false, message, result: null, transmitter: null, top: [], streak: 0, title: rankName(0), logbook: EMPTY_LOG, badges: [], earned: [] }, 400);
  if (!user) return fail('Log in to Reddit to log your fix.');
  if (body.day !== today) return fail('That transmission has ended.');
  const solvedRaw = await redis.hGet(K.solve(today), user);
  if (!solvedRaw) return fail('Recover all three fragments first.');
  const d = genDay(today);
  const tx = await transmitterFor(today);

  let result = await resultFor(today, user);
  let run: { ms: number; misses: number; assisted: boolean; order?: number } | null = null;
  const fresh = !result;
  if (!result) {
    run = JSON.parse(solvedRaw) as { ms: number; misses: number; assisted: boolean; order?: number };
    const x = Math.min(1, Math.max(0, Number(body.x) || 0));
    const y = Math.min(1, Math.max(0, Number(body.y) || 0));
    const distance = Math.hypot(x - tx.x, y - tx.y);
    const s = scoreFor(run.ms, run.misses, run.assisted, distance, today);
    await redis.zAdd(K.lb(today), { member: user, score: s.total });
    const of = await redis.zCard(K.lb(today));
    const asc = await redis.zRank(K.lb(today), user);
    const rank = asc === undefined ? of : of - asc;
    result = { score: s.total, speed: s.speed, clean: s.clean, fix: s.fix, bonus: s.bonus, ms: run.ms, misses: run.misses, assisted: run.assisted, fixX: x, fixY: y, distance, rank, of };
    await redis.hSet(K.results(today), { [user]: JSON.stringify(result) });
    // the logbook: every station heard and every sign seen, collected over the month
    const sign = d.fragments.find((f) => f.type === 'picture')?.answer;
    if (sign) await redis.hSet(K.signs(user), { [sign]: String(today) });
    await redis.hSet(K.stations(user), { [d.callsign]: String(today) });
  } else {
    const of = await redis.zCard(K.lb(today));
    const asc = await redis.zRank(K.lb(today), user);
    result = { ...result, rank: asc === undefined ? of : of - asc, of } satisfies Result;
  }
  const stats = await recordStreak(user, today, result.score);
  const logbook = await logbookFor(user);
  let earned: string[] = [];
  if (fresh && run) {
    const night = nightOf(today);
    const ids = ['first_light'];
    if (run.misses === 0) ids.push('clean_ear');
    if (run.ms < 60_000) ids.push('quick_hands');
    if (result.distance < BULLSEYE) ids.push('bullseye');
    if ((run.order ?? 99) <= 3) ids.push('early_ear');
    if (night.blackout && !run.assisted) ids.push('lights_out');
    if (night.level === 5 && !night.blackout && !run.assisted) ids.push('solar');
    if (stats.streak >= 3) ids.push('streak_3');
    if (stats.streak >= 7) ids.push('streak_7');
    if (logbook.signs.length >= 8) ids.push('collector');
    earned = await award(user, today, ids);
  }
  return c.json<FixResponse>({ type: 'fix', ok: true, result, transmitter: tx, top: await topFor(today), streak: stats.streak, title: rankName(stats.streak), logbook, badges: await badgesFor(user), earned });
});

// The hidden second station. Found by ear on the receiver; the server checks the frequency.
api.post('/intercept', async (c) => {
  const user = await me();
  const body = await c.req.json<{ day: number; f: number }>();
  const today = dayNumber();
  if (!user || body.day !== today) return c.json({ ok: false, earned: [] as string[] }, 400);
  const d = genDay(today);
  const secret = secretFor(today, d.fragments.map((f) => f.freq));
  if (Math.abs(Number(body.f) - secret) > 0.3) return c.json({ ok: false, earned: [] as string[] });
  await redis.hSet(`d:${today}:intercepts`, { [user]: String(Date.now()) });
  return c.json({ ok: true, earned: await award(user, today, ['intercept']) });
});
