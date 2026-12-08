import { Hono } from 'hono';
import { reddit, redis } from '@devvit/web/server';
import { createPost } from '../core/post';
import { heardFor } from '../core/store';
import { stationReply } from '../../shared/daily';
import { dayNumber } from '../../shared/daily';

export const scheduler = new Hono();

scheduler.post('/new-day', async (c) => {
  const day = dayNumber();
  // one post per day, even if the job fires twice
  if (!(await redis.get(`posted:${day}`))) {
    await redis.set(`posted:${day}`, '1');
    const post = await createPost(day);
    // the station answers last night's top comment, in public, on tonight's post
    const heard = await heardFor(day);
    if (heard) {
      try {
        await reddit.submitComment({ id: post.id, text: `📻 *Last night u/${heard.user} wrote:* "${heard.text}"\n\n**${stationReply(day, heard.user)}**` });
      } catch (e) {
        console.log(`reply comment failed: ${String(e)}`);
      }
    }
  }
  return c.json({ status: 'ok', day }, 200);
});
