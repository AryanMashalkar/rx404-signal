import { reddit, redis } from '@devvit/web/server';
import { dayNumber, genDay } from '../../shared/daily';

export const createPost = async (day = dayNumber()) => {
  const d = genDay(day);
  const post = await reddit.submitCustomPost({
    title: `📻 Transmission #${day} · ${d.callsign} is on the air`,
  });
  await redis.set(`post:${post.id}`, String(day));
  await redis.set(`daypost:${day}`, post.id);
  return post;
};
