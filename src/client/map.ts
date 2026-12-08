// The community map: listening posts, their bearings, your fix and (later) the transmitter.
import type { Bearing } from '../shared/api';
import { rng } from '../shared/daily';

export type MapView = {
  bearings: Bearing[];
  me: string | null;
  post: { x: number; y: number } | null;
  fix: { x: number; y: number } | null;
  transmitter: { x: number; y: number } | null;
  pulse: number;
  reveal?: number; // 0..1, bearings draw in one by one
};

export function drawMap(canvas: HTMLCanvasElement, seed: number, v: MapView): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  const S = canvas.width;
  const r = rng(seed);
  // sea
  const sea = c.createLinearGradient(0, 0, S, 0);
  sea.addColorStop(0, '#07111a');
  sea.addColorStop(0.3, '#0b1822');
  c.fillStyle = sea;
  c.fillRect(0, 0, S, S);
  // the coast: a ragged line down the west side; land to the east
  const coast: [number, number][] = [];
  const base = 0.14 + r() * 0.05;
  const k1 = r() * 6, k2 = r() * 6;
  for (let i = 0; i <= 60; i++) {
    const y = i / 60;
    const x = base + Math.sin(y * 7 + k1) * 0.035 + Math.sin(y * 19 + k2) * 0.012 + (r() - 0.5) * 0.008;
    coast.push([x * S, y * S]);
  }
  const land = () => {
    c.beginPath();
    c.moveTo(S, 0);
    for (const [x, y] of coast) c.lineTo(x, y);
    c.lineTo(S, S);
    c.closePath();
  };
  // shallow-water rings
  for (let ring = 4; ring >= 1; ring--) {
    c.save();
    c.translate(-ring * S * 0.012, 0);
    land();
    c.strokeStyle = `rgba(120,170,190,${0.05 + 0.03 * (4 - ring)})`;
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }
  land();
  const g = c.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#2a1d14');
  g.addColorStop(1, '#1a120c');
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = '#c9a66b';
  c.lineWidth = 2;
  c.stroke();
  // waves in the sea
  c.strokeStyle = 'rgba(120,170,190,0.18)';
  c.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const y = r() * S, x = r() * base * S * 0.8;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 5, y - 4, x + 10, y);
    c.quadraticCurveTo(x + 15, y + 4, x + 20, y);
    c.stroke();
  }
  // contour hills inland
  c.save();
  land();
  c.clip();
  for (let i = 0; i < 7; i++) {
    const x = (0.3 + r() * 0.65) * S, y = r() * S, rad = S * (0.06 + r() * 0.12), rot = r() * Math.PI;
    for (let k = 4; k > 0; k--) {
      c.beginPath();
      c.ellipse(x, y, (rad * k) / 4, (rad * k * 0.65) / 4, rot, 0, Math.PI * 2);
      c.strokeStyle = `rgba(201,166,107,${0.06 + (4 - k) * 0.03})`;
      c.lineWidth = 1.2;
      c.stroke();
    }
  }
  // a river
  c.beginPath();
  let rx = coast[30]![0], ry = coast[30]![1];
  c.moveTo(rx, ry);
  for (let i = 0; i < 12; i++) {
    rx += S * (0.04 + r() * 0.03);
    ry += S * (r() - 0.5) * 0.08;
    c.lineTo(rx, ry);
  }
  c.strokeStyle = 'rgba(120,170,190,0.35)';
  c.lineWidth = 2;
  c.stroke();
  // pine marks
  c.fillStyle = 'rgba(140,160,110,0.35)';
  for (let i = 0; i < 60; i++) {
    const x = (0.25 + r() * 0.75) * S, y = r() * S;
    c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x - 4, y + 4); c.lineTo(x + 4, y + 4); c.closePath(); c.fill();
  }
  c.restore();
  // the relay station on the coast
  const relay = coast[Math.floor(10 + r() * 40)]!;
  c.fillStyle = '#e9c58e';
  c.beginPath(); c.moveTo(relay[0], relay[1] - 18); c.lineTo(relay[0] - 6, relay[1]); c.lineTo(relay[0] + 6, relay[1]); c.closePath(); c.fill();
  c.font = `${Math.round(S / 42)}px "IBM Plex Mono",ui-monospace,monospace`;
  c.fillText('OLD RELAY', relay[0] + 10, relay[1] - 4);
  // once bearings are on the map, the terrain steps back so the lines read first
  if (v.bearings.length) {
    c.fillStyle = 'rgba(10,6,8,0.42)';
    c.fillRect(0, 0, S, S);
  }
  // grid
  c.strokeStyle = 'rgba(241,230,214,0.06)';
  c.lineWidth = 1;
  c.font = `${Math.round(S / 40)}px "IBM Plex Mono",ui-monospace,monospace`;
  c.fillStyle = 'rgba(241,230,214,0.4)';
  for (let i = 1; i < 10; i++) {
    const p = (i / 10) * S;
    c.beginPath(); c.moveTo(p, 0); c.lineTo(p, S); c.stroke();
    c.beginPath(); c.moveTo(0, p); c.lineTo(S, p); c.stroke();
  }
  for (let i = 0; i < 10; i++) {
    c.fillText(String.fromCharCode(65 + i), (i + 0.4) * (S / 10), S / 30);
    c.fillText(String(i + 1), S / 120, (i + 0.65) * (S / 10));
  }
  // compass
  const cx = S * 0.9, cy = S * 0.9;
  c.strokeStyle = 'rgba(233,197,142,0.6)';
  c.beginPath(); c.arc(cx, cy, S * 0.04, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(233,197,142,0.8)';
  c.beginPath(); c.moveTo(cx, cy - S * 0.05); c.lineTo(cx - 5, cy); c.lineTo(cx + 5, cy); c.closePath(); c.fill();
  c.fillText('N', cx - 4, cy - S * 0.055);

  // bearings
  const L = S * 1.6;
  const n = v.bearings.length;
  // where the bearings cross: a warm cloud that builds up where the crowd agrees
  if (n > 1 && (v.reveal === undefined || v.reveal >= 1)) {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = v.bearings[i]!, b = v.bearings[j]!;
        const dax = Math.cos(a.angle), day = Math.sin(a.angle), dbx = Math.cos(b.angle), dby = Math.sin(b.angle);
        const den = dax * dby - day * dbx;
        if (Math.abs(den) < 0.05) continue;
        const t = ((b.x - a.x) * dby - (b.y - a.y) * dbx) / den;
        const u = ((b.x - a.x) * day - (b.y - a.y) * dax) / den;
        if (t <= 0 || u <= 0) continue;
        const px = a.x + dax * t, py = a.y + day * t;
        if (px > 0 && px < 1 && py > 0 && py < 1) pts.push([px * S, py * S]);
      }
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const [px, py] of pts.slice(0, 300)) {
      const gr = c.createRadialGradient(px, py, 0, px, py, S * 0.07);
      gr.addColorStop(0, `rgba(255,179,71,${Math.min(0.5, 2.2 / Math.max(1, pts.length))})`);
      gr.addColorStop(1, 'rgba(255,179,71,0)');
      c.fillStyle = gr;
      c.fillRect(px - S * 0.07, py - S * 0.07, S * 0.14, S * 0.14);
    }
    c.restore();
  }
  v.bearings.forEach((b, idx) => {
    const grow = v.reveal === undefined ? 1 : Math.max(0, Math.min(1, (v.reveal * (n + 1)) - idx));
    if (grow <= 0) return;
    const mine = b.user === v.me;
    const x = b.x * S, y = b.y * S;
    const spread = (b.err * Math.PI) / 180;
    // the uncertainty wedge
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(b.angle - spread) * L * grow, y + Math.sin(b.angle - spread) * L * grow);
    c.lineTo(x + Math.cos(b.angle + spread) * L * grow, y + Math.sin(b.angle + spread) * L * grow);
    c.closePath();
    c.fillStyle = mine ? 'rgba(255,92,97,0.10)' : 'rgba(157,255,122,0.025)';
    c.fill();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(b.angle) * L * grow, y + Math.sin(b.angle) * L * grow);
    c.strokeStyle = mine ? 'rgba(255,92,97,0.95)' : 'rgba(190,240,170,0.55)';
    c.lineWidth = mine ? 3 : 1.25;
    c.stroke();
    c.beginPath();
    c.arc(x, y, mine ? 7 : 4, 0, Math.PI * 2);
    c.fillStyle = mine ? '#ff5c61' : '#9dff7a';
    c.fill();
  });
  if (v.post && !v.bearings.some((b) => b.user === v.me)) {
    c.beginPath();
    c.arc(v.post.x * S, v.post.y * S, 7, 0, Math.PI * 2);
    c.fillStyle = '#ff5c61';
    c.fill();
  }

  // your fix
  if (v.fix) {
    const x = v.fix.x * S, y = v.fix.y * S, k = S / 36;
    c.strokeStyle = '#f1e6d6';
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(x - k, y); c.lineTo(x + k, y); c.moveTo(x, y - k); c.lineTo(x, y + k); c.stroke();
    c.beginPath(); c.arc(x, y, k * 0.7, 0, Math.PI * 2); c.stroke();
  }

  // the transmitter, once revealed
  if (v.transmitter) {
    const x = v.transmitter.x * S, y = v.transmitter.y * S;
    for (let i = 0; i < 3; i++) {
      const rr = ((v.pulse / 40 + i / 3) % 1) * S * 0.12;
      c.beginPath();
      c.arc(x, y, rr, 0, Math.PI * 2);
      c.strokeStyle = `rgba(255,92,97,${1 - rr / (S * 0.12)})`;
      c.lineWidth = 3;
      c.stroke();
    }
    c.fillStyle = '#ff5c61';
    c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x - 9, y + 10); c.lineTo(x + 9, y + 10); c.closePath(); c.fill();
    if (v.fix) {
      c.setLineDash([8, 8]);
      c.strokeStyle = 'rgba(241,230,214,0.6)';
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(v.fix.x * S, v.fix.y * S); c.lineTo(x, y); c.stroke();
      c.setLineDash([]);
    }
  }
}

export function gridRef(p: { x: number; y: number }): string {
  return `${String.fromCharCode(65 + Math.min(9, Math.floor(p.x * 10)))}${Math.min(10, Math.floor(p.y * 10) + 1)}`;
}
