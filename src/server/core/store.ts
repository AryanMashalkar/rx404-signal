import { redis, reddit, context } from '@devvit/web/server';
import type { Bearing, Heard, LeaderRow, Result } from '../../shared/api';
import { fnv, rankName, rng } from '../../shared/daily';

export const K = {
  solve: (d: number) => `d:${d}:solve`, // hash user -> json {ms,misses,assisted}
  bearings: (d: number) => `d:${d}:bearings`, // hash user -> json Bearing
  results: (d: number) => `d:${d}:results`, // hash user -> json Result
  lb: (d: number) => `d:${d}:lb`, // zset user -> score
  user: (u: string) => `u:${u}`, // hash streak,last,best
  run: (d: number) => `d:${d}:run`, // hash user -> json Run (server-timed, server-counted)
  signs: (u: string) => `u:${u}:signs`, // hash sign -> day first logged
  stations: (u: string) => `u:${u}:stations`, // hash callsign -> day first logged
  badges: (u: string) => `u:${u}:badges`, // hash badge -> day earned
};

export type Run = { start: number; misses: number; assisted: boolean; step: number };

export async function getRun(day: number, user: string): Promise<Run | null> {
  const s = await redis.hGet(K.run(day), user);
  if (!s) return null;
  try {
    return JSON.parse(s) as Run;
  } catch {
    return null;
  }
}

export async function putRun(day: number, user: string, run: Run) {
  await redis.hSet(K.run(day), { [user]: JSON.stringify(run) });
}

// The transmitter's real position comes from a secret that only the server knows,
// so reading the client code can't give away where it is.
let secretCache: string | null = null;
export async function transmitterFor(day: number): Promise<{ x: number; y: number }> {
  if (!secretCache) {
    let s = await redis.get('secret:tx');
    if (!s) {
      s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      await redis.set('secret:tx', s);
    }
    secretCache = s;
  }
  const r = rng(fnv(`${secretCache}/tx/${day}`));
  return { x: 0.32 + r() * 0.58, y: 0.12 + r() * 0.76 };
}

export async function logbookFor(user: string): Promise<{ signs: string[]; stations: string[] }> {
  const [signs, stations] = await Promise.all([redis.hGetAll(K.signs(user)), redis.hGetAll(K.stations(user))]);
  return { signs: Object.keys(signs), stations: Object.keys(stations) };
}

export async function dayForPost(postId: string | undefined, today: number): Promise<number> {
  if (!postId) return today;
  const v = await redis.get(`post:${postId}`);
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) && n > 0 && n <= today ? n : today;
}

export async function bearingsFor(day: number): Promise<Bearing[]> {
  const all = await redis.hGetAll(K.bearings(day));
  return Object.values(all)
    .map((s) => {
      try {
        return JSON.parse(s) as Bearing;
      } catch {
        return null;
      }
    })
    .filter((b): b is Bearing => b !== null)
    .slice(-400);
}

export async function topFor(day: number, count = 10): Promise<LeaderRow[]> {
  const rows = await redis.zRange(K.lb(day), 0, count - 1, { by: 'rank', reverse: true });
  return rows.map((r) => ({ user: r.member, score: r.score }));
}

export async function resultFor(day: number, user: string): Promise<Result | null> {
  const s = await redis.hGet(K.results(day), user);
  if (!s) return null;
  try {
    return JSON.parse(s) as Result;
  } catch {
    return null;
  }
}

export async function userStats(user: string): Promise<{ streak: number; last: number; best: number }> {
  const h = await redis.hGetAll(K.user(user));
  return { streak: +(h.streak ?? 0) || 0, last: +(h.last ?? 0) || 0, best: +(h.best ?? 0) || 0 };
}

export async function recordStreak(user: string, day: number, score: number) {
  const s = await userStats(user);
  if (s.last === day) return s;
  const streak = s.last === day - 1 ? s.streak + 1 : 1;
  const best = Math.max(s.best, score);
  await redis.hSet(K.user(user), { streak: String(streak), last: String(day), best: String(best) });
  // flair is a nice-to-have: never fail the request over it
  try {
    if (context.subredditName) {
      await reddit.setUserFlair({
        subredditName: context.subredditName,
        username: user,
        text: `📻 ${rankName(streak)} · ${streak}🔥`,
        backgroundColor: '#12090c',
        textColor: 'light',
      });
    }
  } catch (e) {
    console.log(`flair skipped: ${String(e)}`);
  }
  return { streak, last: day, best };
}

function clean(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~`>#|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/** The top real comment under last night's post. The station answers it tonight. Cached per day. */
export async function heardFor(day: number): Promise<Heard | null> {
  if (day <= 1) return null;
  const cached = await redis.get(`heard:${day}`);
  if (cached !== undefined) {
    try {
      return cached ? (JSON.parse(cached) as Heard) : null;
    } catch {
      return null;
    }
  }
  let heard: Heard | null = null;
  try {
    const postId = await redis.get(`daypost:${day - 1}`);
    if (postId && postId.startsWith('t3_')) {
      const comments = await reddit.getComments({ postId: postId as `t3_${string}`, sort: 'top', limit: 25 }).all();
      const best = comments
        .filter((c) => c.authorName && !/^\[deleted\]$/.test(c.body) && !c.body.trim().startsWith('📻'))
        .map((c) => ({ user: c.authorName, text: clean(c.body), score: c.score }))
        .filter((c) => c.text.length >= 8)
        .sort((a, b) => b.score - a.score)[0];
      if (best) heard = { user: best.user, text: best.text };
    }
  } catch (e) {
    console.log(`heard lookup failed: ${String(e)}`);
  }
  // cache for an hour even when empty, so quiet nights don't hammer the API
  await redis.set(`heard:${day}`, heard ? JSON.stringify(heard) : '', { expiration: new Date(Date.now() + 3_600_000) });
  return heard;
}

export async function badgesFor(user: string): Promise<string[]> {
  return Object.keys(await redis.hGetAll(K.badges(user)));
}

/** Award any badges not held yet; returns the newly earned ones. */
export async function award(user: string, day: number, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const have = await redis.hGetAll(K.badges(user));
  const fresh = ids.filter((id) => !(id in have));
  if (fresh.length) await redis.hSet(K.badges(user), Object.fromEntries(fresh.map((id) => [id, String(day)])));
  return fresh;
}
