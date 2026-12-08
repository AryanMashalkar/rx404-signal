import './game.css';
import { showToast, navigateTo, context } from '@devvit/web/client';
import type { Bearing, FixResponse, LeaderRow, Result, SolveResponse, StateResponse } from '../shared/api';
import { BADGES, HOME_F, LEVEL_NAMES, interceptLine, nightOf, secretFor, MAX_F, MIN_F, MORSE, PICTURES, fnv, nightBonus, tuningFor, stationReply, genDay, msToNextDay, normalise, rng, type Day, type Fragment } from '../shared/daily';
import { Radio } from './audio';
import { Waterfall } from './waterfall';
import { drawMap, gridRef } from './map';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pct = (f: number) => ((f - MIN_F) / (MAX_F - MIN_F)) * 100;
const fmtTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

let state: StateResponse | null = null;
let day: Day = genDay(1);
const radio = new Radio();

// ---------- run state ----------
let fragIdx = 0;
let stationF = 15;
let drift = 0;
let locked = false;
let decoding = false;
let misses = 0;
let assisted = false;
let t0: number | null = null;
let tEnd: number | null = null;
const answers: string[] = [];
let fall: Waterfall | null = null;
let bearings: Bearing[] = [];
let fix: { x: number; y: number } | null = null;
let txReveal: { x: number; y: number } | null = null;
let decoys: { f: number; name: string; phase: number }[] = [];
let tune = tuningFor(0);
let practice = false;
let secretF = -10;
let intercepted = false;
const freshBadges: string[] = [];
let checkQ: Promise<unknown> = Promise.resolve();
let assistPending = false;
let wired = false;

function makeDecoys(n: number) {
  const r = rng(fnv(`decoy/${n}`));
  const names = ['a weather beacon reading tide tables', 'a looping time signal', 'a fishing fleet arguing about nets', 'a jazz station from another decade', 'a lighthouse ident in morse, not ours', 'an empty carrier with no voice', 'a numbers station in a language nobody here speaks', 'a child reading a bedtime story, years old', 'a ship asking for a weather report', 'a choir, very far away'];
  const out: { f: number; name: string; phase: number }[] = [];
  for (let g = 0; out.length < tune.decoys && g < 800; g++) {
    const f = Math.round((5 + r() * 24) * 100) / 100;
    const clear = day.fragments.every((fr) => Math.abs(fr.freq - f) > 1.6) && out.every((d) => Math.abs(d.f - f) > 1.6) && Math.abs(f - HOME_F) > 1.2 && Math.abs(f - secretF) > 1.2;
    if (clear) out.push({ f, name: names[Math.floor(r() * names.length)] ?? names[0]!, phase: r() * 6 });
  }
  return out;
}

function show(id: 'intro' | 'radio' | 'map' | 'result') {
  for (const s of ['intro', 'radio', 'map', 'result']) $(s).hidden = s !== id;
  window.scrollTo(0, 0);
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json: unknown = await res.json();
  return json as T;
}

// ---------- boot ----------
async function boot() {
  try {
    state = await api<StateResponse>('/api/state');
  } catch {
    $('introOps').textContent = 'The receiver could not reach the station. Try reopening the post.';
    return;
  }
  day = genDay(state.day);
  tune = tuningFor(day.level);
  const nightEl = $('night');
  const meter = document.createElement('span');
  meter.className = 'meter';
  meter.setAttribute('aria-label', `difficulty ${day.level + 1} of 6`);
  for (let i = 0; i < 6; i++) meter.append(Object.assign(document.createElement('i'), { className: i <= day.level ? 'on' : '' }));
  const label = document.createElement('span');
  label.textContent = day.blackout
    ? `${day.weekday} blackout. The waterfall is down: tune by ear and by the needle. +150 bonus.`
    : `${day.weekday}, ${LEVEL_NAMES[day.level]?.toLowerCase()}${day.level ? `. +${nightBonus(day.n, false)} bonus` : ''}`;
  nightEl.replaceChildren(...(day.blackout ? [label] : [meter, label]));
  nightEl.classList.toggle('blackout', day.blackout);
  $('practice').onclick = startPractice;
  $('practice2').onclick = startPractice;
  radio.voice = (fnv(day.operator) % 100) / 100;
  $('tx').textContent = `TX #${state.day}`;
  $('introKicker').textContent = `Transmission #${state.day} · ${day.callsign} on the air`;
  $('introStory').textContent = state.day > 1 ? `Last night: ${genDay(state.day - 1).story}` : 'Night one. The relay station has been dark for eleven years. Tonight, something switched it back on.';
  $('introOps').textContent =
    state.operators === 0
      ? 'No one has found it yet tonight. Be the first bearing on the map.'
      : `${state.operators} ${state.operators === 1 ? 'listener has' : 'listeners have'} tuned in tonight.` + (state.me.streak ? ` Streak: ${state.me.streak} nights, ${state.me.title}.` : '');
  if (state.me.logbook.signs.length) $('introOps').textContent += ` Logbook: ${state.me.logbook.signs.length}/${Object.keys(PICTURES).length} signs.`;
  if (state.heard) {
    $('heard').hidden = false;
    $('heardText').textContent = `u/${state.heard.user} wrote: “${state.heard.text}”`;
    $('heardReply').textContent = stationReply(state.day, state.heard.user);
  }
  if (state.day > 1) {
    $('archive').hidden = false;
    $('archiveList').replaceChildren(
      ...Array.from({ length: Math.min(29, state.day - 1) }, (_, i) => {
        const li = document.createElement('li');
        const n = state!.day - 1 - i;
        li.value = n;
        li.textContent = `${genDay(n).callsign}: ${genDay(n).story}`;
        return li;
      })
    );
  }
  $('chartBody').textContent = Object.entries(MORSE)
    .filter(([k]) => /[A-Z]/.test(k))
    .map(([k, v]) => `${k} ${v}`)
    .join('\n');

  if (!state.live) {
    $('introTitle').textContent = 'This transmission has ended.';
    $('start').textContent = 'See where it was';
    $('start').onclick = () => showResult(state?.me.result ?? null, state?.transmitter ?? null, state?.top ?? []);
    return;
  }
  if (state.me.result) return showResult(state.me.result, state.transmitter, state.top);
  if (state.me.solved) {
    bearings = state.bearings;
    return showMap();
  }
  $('start').onclick = startRadio;
}

// ---------- the receiver ----------
function startPractice() {
  practice = true;
  cancelAnimationFrame(mapRaf);
  day = genDay(100 + Math.floor(Math.random() * 900));
  tune = tuningFor(day.level);
  fragIdx = 0;
  misses = 0;
  assisted = false;
  t0 = null;
  tEnd = null;
  answers.length = 0;
  decoding = false;
  drift = 0;
  fix = null;
  $('tx').textContent = `TAPE #${day.n}`;
  $('clock').textContent = '00:00';
  $('scan').textContent = 'Stuck? Use the scanner';
  $('hint').hidden = false;
  startRadio();
  $('status').textContent = `Training tape: a ${day.weekday} night (${day.blackout ? 'blackout' : LEVEL_NAMES[day.level]?.toLowerCase()}). Nothing here is scored.`;
}

function startRadio() {
  show('radio');
  if (!state) return;
  fall = new Waterfall($<HTMLCanvasElement>('fall'), fnv(`fall/${day.n}`));
  secretF = secretFor(day.n, day.fragments.map((f) => f.freq));
  decoys = makeDecoys(day.n);
  intercepted = false;
  document.querySelector('.set')?.classList.toggle('dark', day.blackout);
  const ticks = document.getElementById('vuTicks');
  if (!wired && ticks) {
    buildScale();
    for (let i = 0; i <= 10; i++) {
      const a = (-55 + i * 11) * (Math.PI / 180);
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('x1', String(60 + Math.sin(a) * 46));
      l.setAttribute('y1', String(62 - Math.cos(a) * 46));
      l.setAttribute('x2', String(60 + Math.sin(a) * (i % 5 ? 41 : 37)));
      l.setAttribute('y2', String(62 - Math.cos(a) * (i % 5 ? 41 : 37)));
      l.setAttribute('stroke', i >= 8 ? '#c0201a' : '#5a3d1a');
      l.setAttribute('stroke-width', i % 5 ? '1' : '2');
      ticks.append(l);
    }
  }
  beginFragment(0);
  $('knob').classList.add('pulse');
  if (!wired) {
    wired = true;
    wireControls();
    requestAnimationFrame(loop);
  }
}

function buildScale() {
  const scale = $('scale');
  for (let f = 3.5; f < 30; f += 0.5) {
    if (f % 3 === 0) continue;
    const t = document.createElement('i');
    t.style.left = `${pct(f)}%`;
    scale.append(t);
  }
  for (let f = 6; f <= 27; f += 3) {
    const s = document.createElement('span');
    s.textContent = String(f);
    s.style.left = `${pct(f)}%`;
    scale.append(s);
  }
  const h = document.createElement('span');
  h.className = 'home';
  h.textContent = 'H';
  h.title = 'Home carrier';
  h.style.left = `${pct(HOME_F)}%`;
  scale.append(h);
}

const frag = (): Fragment => day.fragments[fragIdx] ?? day.fragments[0]!;
const tuner = () => $<HTMLInputElement>('tuner');

function beginFragment(i: number) {
  fragIdx = i;
  locked = false;
  decoding = false;
  stationF = frag().freq;
  $('fragLabel').textContent = `${practice ? 'TRAINING · ' : ''}FRAGMENT ${i + 1} / 3`;
  for (let k = 0; k < 3; k++) $(`dot${k}`).classList.toggle('on', k < i);
  $('decode').hidden = true;
  tuner().disabled = false;
  if (i === 0) {
    // start well away from the first station
    let start = stationF > 16 ? stationF - 9 : stationF + 9;
    start = Math.min(MAX_F - 1, Math.max(MIN_F + 1, start));
    tuner().value = start.toFixed(2);
  }
  render();
}

function signalAt(f: number): number {
  const d = Math.abs(f - (stationF + drift));
  return Math.max(0, 1 - d / 2.6) ** 2.2;
}
// the hidden station barely moves the needle and never shows on the waterfall
const secretAt = (f: number) => (intercepted ? 0 : Math.max(0, 1 - Math.abs(f - secretF) / 0.5) ** 2 * 0.55);

function onIntercept() {
  intercepted = true;
  const line = interceptLine(day.n);
  $('status').textContent = `Intercepted a second station at ${secretF.toFixed(2)} MHz: “${line}”`;
  radio.chime();
  if (radio.on) radio.speak(line);
  try {
    navigator.vibrate?.([20, 40, 20, 40, 60]);
  } catch {
    /* not supported */
  }
  if (practice || !state) return;
  void api<{ ok: boolean; earned: string[] }>('/api/intercept', { day: state.day, f: secretF })
    .then((r) => {
      if (r.earned?.length) {
        freshBadges.push(...r.earned);
        showToast(`Badge earned: ${BADGES[r.earned[0]!]?.name ?? 'Interceptor'}`);
        state?.me.badges.push(...r.earned);
      }
    })
    .catch(() => undefined);
}

function setFreq(f: number) {
  if (decoding) return;
  if (t0 === null) {
    t0 = performance.now();
    if (!practice && state) void api('/api/start', { day: state.day }).catch(() => undefined);
    $('hint').hidden = true;
    $('knob').classList.remove('pulse');
  }
  tuner().value = Math.min(MAX_F, Math.max(MIN_F, f)).toFixed(2);
  render();
}

function render() {
  const f = +tuner().value;
  const s = signalAt(f);
  const isLocked = Math.abs(f - (stationF + drift)) < tune.lockWindow;
  $('freq').textContent = f.toFixed(2);
  $('needle').style.left = `${pct(f)}%`;
  $('dialNeedle').style.left = `${pct(f)}%`;
  const sec = decoding ? 0 : secretAt(f);
  const level = isLocked || decoding ? 1 : Math.max(s, sec);
  $('vuNeedle').style.transform = `rotate(${-55 + level * 110 + (level < 1 ? (Math.random() - 0.5) * 6 * (1 - level) : 0)}deg)`;
  $('knob').style.transform = `rotate(${((f - MIN_F) / (MAX_F - MIN_F)) * 540 - 270}deg)`;
  tuner().setAttribute('aria-valuetext', `${f.toFixed(2)} megahertz, signal ${Math.round((isLocked ? 1 : s) * 100)} percent`);
  radio.update(s, isLocked || decoding);
  const nearSecret = !decoding && !intercepted && sec > 0.05 && s < 0.2;
  if (nearSecret && Math.abs(f - secretF) < tune.lockWindow * 1.3) onIntercept();
  else if (nearSecret) $('status').textContent = 'A second voice, very faint, nowhere on the waterfall. Hold still…';
  else if (!decoding && !(intercepted && Math.abs(f - secretF) < 0.3)) {
    $('status').textContent =
      isLocked ? 'Locked.' : decoys.some((d) => Math.abs(f - d.f) < 0.15) ? `Wrong station: ${decoys.find((d) => Math.abs(f - d.f) < 0.15)?.name}. Keep hunting.` : s > 0.6 ? 'Voices under the static. Almost there.' : s > 0.2 ? 'Something faint. Keep tuning.' : Math.abs(f - HOME_F) < 0.3 ? 'The home carrier. Steady, but empty.' : 'Static. Keep tuning.';
  }
  if (isLocked && !locked && !decoding) onLock();
  locked = isLocked;
}

let lastStep = 0;
function loop(now: number) {
  if (fall) {
    // the station drifts slowly unless you're holding it
    if (!decoding) drift = Math.sin(now / 2600) * tune.drift + Math.sin(now / 900) * (0.03 + tune.drift * 0.15);
    // the real station is faint and flickers until your receiver gets close; decoys are steadier
    const near = signalAt(+tuner().value);
    const flick = Math.max(0, Math.sin(now / 650 + Math.sin(now / 1900) * 2)) ** 3;
    fall.noise = 0.26 + (decoding && tune.interference ? 0.05 * day.level : 0);
    fall.carriers = day.blackout && !decoding ? [] : [
      { f: HOME_F, amp: 0.6, width: 0.06 },
      ...decoys.map((d) => ({ f: d.f + Math.sin(now / 3000 + d.phase) * 0.05, amp: 0.32 + 0.12 * Math.sin(now / 900 + d.phase), width: 0.07 })),
      { f: stationF + drift, amp: decoding ? 0.95 : 0.1 + 0.3 * flick + 0.5 * near },
    ];
    if (now - lastStep > (reduce ? 120 : 33)) {
      fall.step();
      lastStep = now;
      if (!decoding) render();
    }
  }
  if (t0 !== null && tEnd === null) $('clock').textContent = fmtTime(now - t0);
  requestAnimationFrame(loop);
}

function wireControls() {
  tuner().addEventListener('input', () => setFreq(+tuner().value));
  const nudge = (d: number) => setFreq(+tuner().value + d);
  $('down').onclick = () => nudge(-0.05);
  $('up').onclick = () => nudge(0.05);
  window.addEventListener('keydown', (e) => {
    if (decoding) return;
    if (e.key === 'ArrowLeft') nudge(e.shiftKey ? -0.5 : -0.02);
    if (e.key === 'ArrowRight') nudge(e.shiftKey ? 0.5 : 0.02);
  });
  // drag across the waterfall to tune: fine control that works on a phone
  const wrap = $('fall').parentElement!;
  wrap.addEventListener('pointerdown', (e) => {
    if (decoding) return;
    wrap.setPointerCapture(e.pointerId);
    let lastX = e.clientX;
    const rect = wrap.getBoundingClientRect();
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - lastX;
      lastX = ev.clientX;
      nudge((dx / rect.width) * (MAX_F - MIN_F) * 0.35);
    };
    const up = () => {
      wrap.removeEventListener('pointermove', mv);
      wrap.removeEventListener('pointerup', up);
    };
    wrap.addEventListener('pointermove', mv);
    wrap.addEventListener('pointerup', up);
  });
  const knob = $('knob');
  knob.addEventListener('pointerdown', (e) => {
    if (decoding) return;
    knob.setPointerCapture(e.pointerId);
    const r = knob.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let prev = Math.atan2(e.clientY - cy, e.clientX - cx);
    const mv = (ev: PointerEvent) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      let d = a - prev;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      prev = a;
      nudge(d * (180 / Math.PI) * 0.03);
    };
    const up = () => {
      knob.removeEventListener('pointermove', mv);
      knob.removeEventListener('pointerup', up);
    };
    knob.addEventListener('pointermove', mv);
    knob.addEventListener('pointerup', up);
  });
  $('scan').onclick = () => {
    if (decoding) return;
    assisted = true;
    assistPending = true;
    $('scan').textContent = 'Scanner used tonight';
    const from = +tuner().value;
    const to = stationF + drift;
    const t = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t) / (reduce ? 1 : 1400));
      setFreq(from + (to - from) * (k * k * (3 - 2 * k)));
      if (k < 1 && !decoding) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  $('sound').onclick = () => {
    if (radio.on) radio.disable();
    else radio.enable(1 + Math.floor(Math.log2((state?.operators ?? 0) + 1)));
    $('soundLbl').textContent = radio.on ? 'Sound on' : 'Sound off';
    $('sound').setAttribute('aria-pressed', String(radio.on));
    if (radio.on && decoding) playCue();
  };
  $('answerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitAnswer();
  });
  $('replay').onclick = () => playCue();
}

// ---------- decoding ----------
function onLock() {
  decoding = true;
  const set = document.querySelector('.set');
  set?.classList.add('flash');
  $('stamp').classList.add('show');
  setTimeout(() => {
    set?.classList.remove('flash');
    $('stamp').classList.remove('show');
  }, 900);
  radio.chime();
  try {
    navigator.vibrate?.([40, 30, 80]);
  } catch {
    /* not supported */
  }
  drift = 0;
  tuner().value = stationF.toFixed(2);
  tuner().disabled = true;
  const f = frag();
  const prompts: Record<Fragment['type'], string> = {
    numbers: 'A voice is reading numbers under the static. Type the four digits.',
    morse: 'The lamp is keying morse. Decode the word. The chart below helps.',
    spectrum: 'Words are forming in the waterfall. Watch it and type what it says.',
    picture: 'The station is painting something into the static. Watch the waterfall, then pick what you saw.',
  };
  $('status').textContent = `Locked on ${day.callsign} at ${stationF.toFixed(2)} MHz.`;
  $('prompt').textContent = prompts[f.type];
  $<HTMLDetailsElement>('chart').hidden = f.type !== 'morse';
  (document.querySelector('.tape') as HTMLElement | null)?.toggleAttribute('hidden', f.type === 'picture' || f.type === 'spectrum');
  $('decode').hidden = false;
  $<HTMLInputElement>('answer').value = '';
  $<HTMLInputElement>('answer').inputMode = f.type === 'numbers' ? 'numeric' : 'text';
  $('answerForm').hidden = f.type === 'picture';
  const choices = $('choices');
  choices.hidden = f.type !== 'picture';
  choices.replaceChildren(
    ...(f.choices ?? []).map((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      const g = document.createElement('span');
      g.textContent = PICTURES[k] ?? '?';
      const l = document.createElement('small');
      l.textContent = k;
      b.append(g, l);
      b.onclick = () => {
        $<HTMLInputElement>('answer').value = k;
        if (!submitAnswer()) b.classList.add('bad');
      };
      return b;
    })
  );
  playCue();
  setTimeout(() => $('decode').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }), 50);
}

let cueTimers: number[] = [];
function playCue() {
  cueTimers.forEach((t) => clearTimeout(t));
  cueTimers = [];
  radio.stopMorse();
  const f = frag();
  const cue = $('cue');
  const lamp = $('lamp');
  lamp.hidden = f.type !== 'morse';
  if (f.type === 'numbers') {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    radio.speak(`Attention. ${[...f.answer].map((d) => words[+d]).join('. ')}. Repeat. ${[...f.answer].map((d) => words[+d]).join('. ')}.`);
    cue.textContent = '';
    const glyphs = '░▒▓#%';
    [...f.answer].forEach((d, i) => {
      cueTimers.push(window.setTimeout(() => (cue.textContent = `${'· '.repeat(i)}${d}`), 900 + i * 1100));
      cueTimers.push(window.setTimeout(() => (cue.textContent = `${'· '.repeat(i + 1)}${glyphs[i % glyphs.length]}`), 900 + i * 1100 + tune.flashMs));
    });
    cueTimers.push(window.setTimeout(() => (cue.textContent = '· · · ·  (replay to hear it again)'), 900 + f.answer.length * 1100));
  } else if (f.type === 'morse') {
    const word = f.answer;
    let shown = '';
    cue.textContent = '';
    radio.morse(
      word,
      (down) => lamp.classList.toggle('on', down),
      (li) => {
        if (li > 0) shown += `${MORSE[word[li - 1] ?? ''] ?? ''}  `;
        // on the hardest nights the transcript only appears once the whole word has been keyed
        if (day.level >= 5 && li < word.length) cue.textContent = '· · ·  read the lamp';
        else cue.textContent = shown.trim().replace(/\./g, '·').replace(/-/g, '–');
      },
      tune.morseUnit
    );
  } else if (f.type === 'picture') {
    cue.textContent = '';
    if (fall) {
      fall.clearText();
      const glyph = PICTURES[f.answer] ?? '?';
      fall.write(glyph, stationF, tune.paintAmp, 64, '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif');
      if (reduce) fall.flush();
    }
  } else {
    cue.textContent = '';
    $('prompt').textContent = 'Words are forming in the waterfall above, at the station’s frequency. Read them and type what they say.';
    if (fall) {
      fall.clearText();
      fall.write(f.answer, stationF, tune.paintAmp, 15);
      if (!tune.interference) fall.write(f.answer, stationF, 0.9, 15);
      if (reduce) fall.flush();
    }
    radio.speak('');
  }
}

// every decode attempt is also logged on the server, in order, so misses count there too
function report(answer: string) {
  if (practice || !state) return;
  const body = { day: state.day, i: fragIdx, answer, assisted: assistPending };
  assistPending = false;
  checkQ = checkQ.then(() => api('/api/check', body)).catch(() => undefined);
}

function submitAnswer(): boolean {
  const input = $<HTMLInputElement>('answer');
  const f = frag();
  if (!input.value.trim()) return false;
  report(input.value);
  if (normalise(input.value) !== normalise(f.answer)) {
    misses++;
    input.classList.remove('bad');
    void input.offsetWidth;
    input.classList.add('bad');
    $('status').textContent = `That's not it. ${misses} ${misses === 1 ? 'miss' : 'misses'} so far.`;
    return false;
  }
  answers[fragIdx] = f.answer;
  radio.stopMorse();
  cueTimers.forEach((t) => clearTimeout(t));
  $(`dot${fragIdx}`).classList.add('on');
  if (fragIdx < 2) {
    $('status').textContent = `Fragment ${fragIdx + 1} recovered. The station is slipping to another frequency. Follow it.`;
    $('decode').hidden = true;
    fall?.write(`${fragIdx + 1}/3`, stationF, 0.9);
    const next = fragIdx + 1;
    setTimeout(() => {
      decoding = false;
      beginFragment(next);
    }, reduce ? 0 : 900);
  } else {
    void finishRun();
  }
  return true;
}

async function finishRun() {
  tEnd = performance.now();
  const ms = Math.round(tEnd - (t0 ?? tEnd));
  if (practice) return showPracticeDone(ms);
  $('status').textContent = 'All three fragments recovered. Logging your bearing…';
  $('decode').hidden = true;
  fall?.write(day.callsign, stationF, 1);
  let res: SolveResponse;
  try {
    await checkQ;
    res = await api<SolveResponse>('/api/solve', { day: state?.day, answers, ms, misses, assisted });
  } catch {
    $('status').textContent = 'The log could not be sent. Check your connection and reopen the post.';
    return;
  }
  if (!res.ok) {
    showToast(res.message ?? 'Could not log your run');
    $('status').textContent = res.message ?? 'Could not log your run.';
    return;
  }
  bearings = res.bearings;
  setTimeout(showMap, reduce ? 0 : 1200);
}

// ---------- triangulation ----------
let mapRaf = 0;
function showMap() {
  show('map');
  if (!state) return;
  const canvas = $<HTMLCanvasElement>('mapc');
  const others = bearings.filter((b) => b.user !== state?.me.username).length;
  $('mapIntro').textContent =
    others === 0
      ? 'You are the first listener tonight, so yours is the only bearing (red). Guess along it. Later listeners will have more lines to go on.'
      : `Your bearing is red. ${others} other ${others === 1 ? 'listener' : 'listeners'} in green. Tap where the lines cross.`;
  let reveal = reduce ? 1 : 0;
  const draw = () => drawMap(canvas, fnv(`map/${state?.day}`), { bearings, me: state?.me.username ?? null, post: state?.me.post ?? null, fix, transmitter: null, pulse: 0, reveal });
  const t0m = performance.now();
  const grow = (now: number) => {
    reveal = Math.min(1, (now - t0m) / Math.max(1200, bearings.length * 250));
    draw();
    if (reveal < 1) requestAnimationFrame(grow);
  };
  requestAnimationFrame(grow);
  canvas.onpointerdown = (e) => {
    const r = canvas.getBoundingClientRect();
    fix = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    $('mapHint').textContent = `Fix at ${gridRef(fix)}.`;
    $<HTMLButtonElement>('fixBtn').disabled = false;
    draw();
  };
  $('fixBtn').onclick = async () => {
    if (!fix || !state) return;
    $<HTMLButtonElement>('fixBtn').disabled = true;
    const res = await api<FixResponse>('/api/fix', { day: state.day, x: fix.x, y: fix.y });
    if (!res.ok || !res.result) {
      showToast(res.message ?? 'Could not log your fix');
      $<HTMLButtonElement>('fixBtn').disabled = false;
      return;
    }
    state.me.streak = res.streak;
    state.me.title = res.title;
    state.me.logbook = res.logbook;
    state.me.badges = res.badges;
    freshBadges.push(...res.earned);
    if (res.earned.length) showToast(`${res.earned.length === 1 ? 'Badge' : `${res.earned.length} badges`} earned: ${res.earned.map((e) => BADGES[e]?.name ?? e).join(', ')}`);
    showResult(res.result, res.transmitter, res.top);
  };
}

// ---------- the result ----------
function showResult(result: Result | null, tx: { x: number; y: number } | null, top: LeaderRow[]) {
  show('result');
  if (!state) return;
  txReveal = tx;
  if (result) {
    fix = { x: result.fixX, y: result.fixY };
    $('resScore').textContent = String(result.score);
    $('resRank').textContent = `#${result.rank} of ${result.of} tonight · ${fmtTime(result.ms)} · ${result.misses} ${result.misses === 1 ? 'miss' : 'misses'}${result.assisted ? ' · scanner used' : ''}`;
    $('pSpeed').textContent = String(result.speed);
    $('pClean').textContent = String(result.clean);
    $('pFix').textContent = String(result.fix);
    $('pBonus').textContent = String(result.bonus ?? 0);
    const pctBeat = result.of > 1 ? Math.round(((result.of - result.rank) / (result.of - 1)) * 100) : 100;
    $('resStreak').textContent = `${state.me.streak ? `Streak ${state.me.streak} nights · ${state.me.title} · ` : ''}better than ${pctBeat}% of tonight's listeners${state.me.best ? ` · best ever ${Math.max(state.me.best, result.score)}` : ''}`;
  } else {
    $('resKicker').textContent = state.live ? 'Tonight' : 'Transmission ended';
    $('resScore').textContent = '—';
    $('resRank').textContent = state.live ? '' : 'You did not log this one. Here is where it was.';
    $('share').hidden = true;
  }
  const code = day.fragments.find((f) => f.type === 'numbers')?.answer ?? '';
  const key = day.fragments.find((f) => f.type === 'morse')?.answer ?? '';
  const phrase = day.fragments.find((f) => f.type === 'spectrum')?.answer ?? '';
  const pic = day.fragments.find((f) => f.type === 'picture')?.answer ?? '';
  $('broadcast').textContent = `“This is ${day.callsign}. ${day.story}\n${[code && `Code ${code}.`, key && `Keyword ${key}.`, phrase && `${phrase.charAt(0)}${phrase.slice(1).toLowerCase()}.`, pic && `Sign of the night: ${PICTURES[pic] ?? ''} ${pic.toLowerCase()}.`].filter(Boolean).join(' ')}\n${day.signoff}”\n— ${day.operator}`;
  const ol = $('top');
  ol.replaceChildren(
    ...top.map((r) => {
      const li = document.createElement('li');
      li.textContent = `u/${r.user} · ${r.score}`;
      if (r.user === state?.me.username) li.className = 'me';
      return li;
    })
  );
  if (!top.length) ol.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'No fixes logged yet.' }));
  $('share').onclick = async () => {
    if (!result || !state) return;
    const bars = '▮'.repeat(Math.max(1, Math.round(result.score / 200))) + '▯'.repeat(5 - Math.max(1, Math.round(result.score / 200)));
    const text = `📻 RX-404 SIGNAL #${state.day} · ${day.blackout ? 'BLACKOUT' : day.weekday} · ${result.score} pts ${bars}\n⏱ ${fmtTime(result.ms)} · ${result.misses} misses · fix ${gridRef({ x: result.fixX, y: result.fixY })} · #${result.rank} of ${result.of}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Log copied. Paste it in the comments.');
    } catch {
      showToast(text);
    }
  };
  renderLogbook();
  renderBadges();
  const rivalEl = $('rival');
  rivalEl.textContent = '';
  if (result && result.rank > 1) {
    const ahead = top[result.rank - 2];
    if (ahead) rivalEl.textContent = `u/${ahead.user} is ${ahead.score - result.score} pts ahead of you. Tomorrow, then.`;
  } else if (result && result.of > 1) rivalEl.textContent = `Top of the board tonight. ${result.of - 1} ${result.of === 2 ? 'listener is' : 'listeners are'} chasing you.`;
  const tomorrow = nightOf(state.day + 1);
  $('tomorrow').textContent = `Tomorrow: ${tomorrow.weekday}, ${tomorrow.blackout ? 'a blackout night. The waterfall goes dark, +150 bonus.' : `${LEVEL_NAMES[tomorrow.level]?.toLowerCase()}.`} Don't break the streak.`;
  if (!state.live) {
    const b = Object.assign(document.createElement('button'), { className: 'big', textContent: 'Tune in to tonight’s transmission' });
    b.onclick = () => navigateTo(`https://www.reddit.com/r/${context.subredditName ?? ''}`);
    $('next').replaceChildren(b);
  } else tickNext();
  // the map with the transmitter revealed
  cancelAnimationFrame(mapRaf);
  const canvas = $<HTMLCanvasElement>('mapr');
  const bs = bearings.length ? bearings : state.bearings;
  let p = 0;
  const anim = () => {
    drawMap(canvas, fnv(`map/${state?.day}`), { bearings: bs, me: state?.me.username ?? null, post: state?.me.post ?? null, fix, transmitter: txReveal, pulse: p++ });
    if (!reduce) mapRaf = requestAnimationFrame(anim);
  };
  anim();
}

function showPracticeDone(ms: number) {
  show('result');
  $('resKicker').textContent = `Training tape #${day.n}, a ${day.weekday} night`;
  $('resScore').textContent = fmtTime(ms);
  $('resOut').textContent = 'time';
  $('resRank').textContent = `${misses} ${misses === 1 ? 'miss' : 'misses'}${assisted ? ' · scanner used' : ''} · not scored. Tonight's transmission is the one that counts.`;
  for (const id of ['pSpeed', 'pClean', 'pFix', 'pBonus']) $(id).textContent = '—';
  $('broadcast').textContent = `“${day.story}”\n— an old tape from the ${day.callsign} archive`;
  $('share').hidden = true;
  $('resStreak').textContent = '';
  const b = Object.assign(document.createElement('button'), { className: 'big', textContent: 'Back to tonight' });
  b.onclick = () => location.reload();
  $('next').replaceChildren(b);
  const canvas = $<HTMLCanvasElement>('mapr');
  cancelAnimationFrame(mapRaf);
  drawMap(canvas, fnv(`map/${day.n}`), { bearings: [], me: null, post: null, fix: null, transmitter: day.transmitter, pulse: 0 });
}

function renderBadges() {
  if (!state) return;
  const have = new Set(state.me.badges);
  const ids = Object.keys(BADGES);
  $('badgeCount').textContent = `${ids.filter((i) => have.has(i)).length} of ${ids.length}`;
  $('badges').replaceChildren(
    ...ids
      .sort((a, b) => Number(have.has(b)) - Number(have.has(a)))
      .map((id) => {
        const b = BADGES[id]!;
        const li = document.createElement('li');
        li.className = have.has(id) ? (freshBadges.includes(id) ? 'got fresh' : 'got') : '';
        const n = document.createElement('b');
        n.textContent = b.name;
        const h = document.createElement('small');
        h.textContent = b.how;
        li.append(n, h);
        return li;
      })
  );
}

function renderLogbook() {
  if (!state) return;
  const log = state.me.logbook;
  const all = Object.keys(PICTURES);
  $('logCount').textContent = `${log.signs.length} of ${all.length} signs · ${log.stations.length} stations heard`;
  // collected signs first, in the order of the deck; empty slots stay numbered
  let slot = 0;
  $('logGrid').replaceChildren(
    ...all.map((k) => {
      slot++;
      const got = log.signs.includes(k);
      const el = document.createElement('span');
      el.className = got ? 'got' : 'empty';
      if (got) {
        const g = document.createElement('b');
        g.textContent = PICTURES[k] ?? '';
        const l = document.createElement('small');
        l.textContent = k.toLowerCase();
        el.append(g, l);
      } else {
        el.textContent = String(slot).padStart(2, '0');
      }
      el.setAttribute('aria-label', got ? `${k.toLowerCase()}, collected` : `sign ${slot}, not seen yet`);
      return el;
    })
  );
}

function tickNext() {
  const ms = msToNextDay();
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  $('next').textContent = `Next transmission in ${h}h ${m}m. Same dial.`;
  setTimeout(tickNext, 30_000);
}

void boot();
