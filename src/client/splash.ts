import './game.css';
import { requestExpandedMode } from '@devvit/web/client';
import type { SplashResponse } from '../shared/api';
import { fnv, genDay } from '../shared/daily';
import { Waterfall } from './waterfall';

const el = (id: string) => document.getElementById(id);
const fall = new Waterfall(document.getElementById('sfall') as HTMLCanvasElement, fnv('splash'));
let t = 0;
const tick = (now: number) => {
  const f = 6 + ((Math.sin(now / 4000) + 1) / 2) * 20;
  fall.carriers = [{ f, amp: 0.6 + 0.3 * Math.sin(now / 500) }];
  if (now - t > 50) {
    fall.step();
    t = now;
  }
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

el('go')?.addEventListener('click', (e) => requestExpandedMode(e, 'game'));

fetch('/api/splash')
  .then((r) => r.json() as Promise<SplashResponse>)
  .then((s) => {
    const d = genDay(s.day);
    const k = el('sKicker');
    if (k) k.textContent = `TRANSMISSION #${s.day} · ${d.callsign}`;
    const line = el('sLine');
    if (line) line.textContent = s.live ? (s.day > 1 ? genDay(s.day - 1).story : 'The relay station has been dark for eleven years. Tonight something switched it back on.') : 'This transmission has ended. See where it came from.';
    const ops = el('sOps');
    if (ops) ops.textContent = (s.operators ? `${s.operators} listening tonight` : 'No one has found it yet tonight') + (s.streak ? ` · streak ${s.streak} nights` : '');
    const go = el('go');
    if (go && s.solved) go.textContent = 'See tonight’s map';
  })
  .catch(() => {});
