// The waterfall: a scrolling spectrogram of the dial. Stations show as bright
// vertical traces; words can be written into the static one pixel row at a time.
import { HOME_F, MAX_F, MIN_F, rng } from '../shared/daily';

const STOPS: [number, number, number, number][] = [
  [0, 18, 9, 12],
  [0.3, 70, 16, 24],
  [0.55, 255, 92, 97],
  [0.8, 241, 230, 214],
  [1, 157, 255, 122],
];

function heat(v: number): [number, number, number] {
  v = Math.min(1, Math.max(0, v));
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1]!;
    const b = STOPS[i]!;
    if (v <= b[0]) {
      const k = (v - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
    }
  }
  const last = STOPS[STOPS.length - 1]!;
  return [last[1], last[2], last[3]];
}

const gauss = (d: number, w: number) => Math.exp(-(d * d) / (2 * w * w));

export type Carrier = { f: number; amp: number; width?: number };

export class Waterfall {
  private ctx: CanvasRenderingContext2D;
  private row: ImageData;
  private W: number;
  private H: number;
  private textQ: (Float32Array | null)[] = [];
  private ghosts: number[];
  carriers: Carrier[] = [];
  noise = 0.26;

  constructor(private canvas: HTMLCanvasElement, seed: number, withHome = true) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    this.ctx = ctx;
    this.W = canvas.width;
    this.H = canvas.height;
    this.row = ctx.createImageData(this.W, 1);
    const r = rng(seed);
    this.ghosts = Array.from({ length: 7 }, () => 3.5 + r() * 26);
    if (withHome) this.carriers.push({ f: HOME_F, amp: 0.7, width: 0.06 });
    for (let y = 0; y < this.H; y++) this.ctx.putImageData(this.makeRow(null), 0, y);
  }

  private makeRow(extra: Float32Array | null | undefined): ImageData {
    const d = this.row.data;
    const span = MAX_F - MIN_F;
    for (let x = 0; x < this.W; x++) {
      const f = MIN_F + (x / (this.W - 1)) * span;
      let v = Math.random() * this.noise;
      for (const g of this.ghosts) v += 0.14 * gauss(f - g, 0.05) * Math.random();
      for (const c of this.carriers) v += c.amp * gauss(f - c.f, c.width ?? 0.09);
      if (extra) v += (extra[x] ?? 0) * (0.75 + Math.random() * 0.35);
      const [r, g, b] = heat(v);
      d[x * 4] = r;
      d[x * 4 + 1] = g;
      d[x * 4 + 2] = b;
      d[x * 4 + 3] = 255;
    }
    return this.row;
  }

  step(): void {
    this.ctx.drawImage(this.canvas, 0, 0, this.W, this.H - 1, 0, 1, this.W, this.H - 1);
    this.ctx.putImageData(this.makeRow(this.textQ.shift()), 0, 0);
  }

  /** Write text into the spectrum, centred on a frequency. It scrolls down out of the static. */
  write(text: string, centerF: number, amp = 1, size = 13, font = 'ui-monospace,Consolas,monospace'): void {
    const TH = size + 3;
    const off = document.createElement('canvas');
    off.width = this.W;
    off.height = TH;
    const c = off.getContext('2d');
    if (!c) return;
    c.font = `bold ${size}px ${font}`;
    c.textBaseline = 'top';
    c.fillStyle = '#fff';
    const w = c.measureText(text).width;
    const x = Math.max(2, Math.min(this.W - w - 2, ((centerF - MIN_F) / (MAX_F - MIN_F)) * this.W - w / 2));
    c.fillText(text, x, 1);
    const px = c.getImageData(0, 0, this.W, TH).data;
    for (let y = TH - 1; y >= 0; y--) {
      const r = new Float32Array(this.W);
      for (let i = 0; i < this.W; i++) r[i] = ((px[(y * this.W + i) * 4 + 3] ?? 0) / 255) * amp;
      this.textQ.push(r);
    }
    for (let i = 0; i < 6; i++) this.textQ.push(null);
  }

  clearText(): void {
    this.textQ.length = 0;
  }

  /** Print all queued rows at once (reduced motion). */
  flush(): void {
    while (this.textQ.length) this.step();
  }
}
