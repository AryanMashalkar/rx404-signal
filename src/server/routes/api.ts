import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type { Bearing, FixRequest, FixResponse, Result, SolveRequest, SolveResponse, SplashResponse, StateResponse } from '../../shared/api';
import { bearingFor, dayNumber, genDay, listeningPost, normalise, rankName, scoreFor } from '../../shared/daily';
import { K, bearingsFor, dayForPost, heardFor, recordStreak, resultFor, topFor, userStats } from '../core/store';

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
  const [bearings, top, stats, result, solvedRaw, operators, heard] = await Promise.all([
    bearingsFor(day),
    topFor(day),
    user ? userStats(user) : Promise.resolve({ streak: 0, last: 0, best: 0 }),
    user ? resultFor(day, user) : Promise.resolve(null),
    user ? redis.hGet(K.solve(day), user) : Promise.resolve(undefined),
    redis.hLen(K.bearings(day)),
    heardFor(day),
  ]);
  const solved = !!solvedRaw;
  const showBearings = solved || !live;
  return c.json<StateResponse>({
    type: 'state',
    day,
    today,
    live,
    operators,
    me: { username: user, post: user ? listeningPost(user) : null, streak: stats.streak, best: stats.best, title: rankName(stats.streak), solved, result },
    bearings: showBearings ? bearings : [],
    top,
    transmitter: result || !live ? genDay(day).transmitter : null,
    heard,
  });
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
  const ms = Math.max(5000, Math.min(3_600_000, Number(body.ms) || 0));
  const misses = Math.max(0, Math.min(50, Math.floor(Number(body.misses) || 0)));
  const assisted = !!body.assisted;

  const existing = await redis.hGet(K.solve(today), user);
  if (!existing) {
    await redis.hSet(K.solve(today), { [user]: JSON.stringify({ ms, misses, assisted }) });
    const post = listeningPost(user);
    const b = bearingFor(post, d.transmitter, misses, assisted, `${today}/${user}`);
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
    c.json<FixResponse>({ type: 'fix', ok: false, message, result: null, transmitter: null, top: [], streak: 0, title: rankName(0) }, 400);
  if (!user) return fail('Log in to Reddit to log your fix.');
  if (body.day !== today) return fail('That transmission has ended.');
  const solvedRaw = await redis.hGet(K.solve(today), user);
  if (!solvedRaw) return fail('Recover all three fragments first.');
  const d = genDay(today);

  let result = await resultFor(today, user);
  if (!result) {
    const run = JSON.parse(solvedRaw) as { ms: number; misses: number; assisted: boolean };
    const x = Math.min(1, Math.max(0, Number(body.x) || 0));
    const y = Math.min(1, Math.max(0, Number(body.y) || 0));
    const distance = Math.hypot(x - d.transmitter.x, y - d.transmitter.y);
    const s = scoreFor(run.ms, run.misses, run.assisted, distance);
    await redis.zAdd(K.lb(today), { member: user, score: s.total });
    const of = await redis.zCard(K.lb(today));
    const asc = await redis.zRank(K.lb(today), user);
    const rank = asc === undefined ? of : of - asc;
    result = { score: s.total, speed: s.speed, clean: s.clean, fix: s.fix, ms: run.ms, misses: run.misses, assisted: run.assisted, fixX: x, fixY: y, distance, rank, of };
    await redis.hSet(K.results(today), { [user]: JSON.stringify(result) });
  } else {
    const of = await redis.zCard(K.lb(today));
    const asc = await redis.zRank(K.lb(today), user);
    result = { ...result, rank: asc === undefined ? of : of - asc, of } satisfies Result;
  }
  const stats = await recordStreak(user, today, result.score);
  return c.json<FixResponse>({ type: 'fix', ok: true, result, transmitter: d.transmitter, top: await topFor(today), streak: stats.streak, title: rankName(stats.streak) });
});
