// All sound is synthesised. Nothing plays until the player turns sound on.
import { MORSE } from '../shared/daily';

export class Radio {
  on = false;
  private ac: AudioContext | null = null;
  private noiseGain: GainNode | null = null;
  private carrierGain: GainNode | null = null;
  private keyGain: GainNode | null = null;
  private voices: OscillatorNode[] = [];
  private timers: number[] = [];

  stopMorse(): void {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
    if (this.ac && this.keyGain) this.keyGain.gain.setTargetAtTime(0, this.ac.currentTime, 0.005);
  }

  enable(chorus: number): void {
    this.on = true;
    if (this.ac) {
      void this.ac.resume();
      return;
    }
    const ac = new AudioContext();
    this.ac = ac;
    const master = ac.createGain();
    master.gain.value = 0.5;
    master.connect(ac.destination);

    // static
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.6;
    this.noiseGain = ac.createGain();
    this.noiseGain.gain.value = 0;
    src.connect(bp).connect(this.noiseGain).connect(master);
    src.start();

    // the carrier: one voice per few listeners tonight, so busy nights sound fuller
    this.carrierGain = ac.createGain();
    this.carrierGain.gain.value = 0;
    this.carrierGain.connect(master);
    const n = Math.max(1, Math.min(5, chorus));
    const base = [220, 277.18, 329.63, 415.3, 493.88];
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = base[i] ?? 220;
      o.detune.value = (i % 2 ? 1 : -1) * 6 * i;
      const g = ac.createGain();
      g.gain.value = i === 0 ? 0.18 : 0.06;
      o.connect(g).connect(this.carrierGain);
      o.start();
      this.voices.push(o);
    }

    // morse key
    const key = ac.createOscillator();
    key.frequency.value = 680;
    this.keyGain = ac.createGain();
    this.keyGain.gain.value = 0;
    key.connect(this.keyGain).connect(master);
    key.start();
  }

  disable(): void {
    this.on = false;
    void this.ac?.suspend();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  /** signal: 0..1, locked: whether the station is held */
  update(signal: number, locked: boolean): void {
    if (!this.ac || !this.noiseGain || !this.carrierGain) return;
    const t = this.ac.currentTime;
    this.noiseGain.gain.setTargetAtTime(locked ? 0.03 : 0.22 * (1 - signal * 0.8), t, 0.05);
    this.carrierGain.gain.setTargetAtTime(locked ? 0.25 : signal * 0.3, t, 0.05);
    const wobble = locked ? 0 : (1 - signal) * 40;
    this.voices.forEach((o, i) => o.detune.setTargetAtTime((i % 2 ? 1 : -1) * 6 * i + (Math.random() - 0.5) * wobble, t, 0.08));
  }

  /** Key a word in morse. Calls onKey(true/false) for the lamp, in step with the sound. Returns total ms. */
  morse(word: string, onKey: (down: boolean) => void, onLetter: (i: number) => void): number {
    const unit = 110;
    let t = 0;
    this.stopMorse();
    const at = (ms: number, fn: () => void) => this.timers.push(window.setTimeout(fn, ms));
    [...word].forEach((ch, li) => {
      at(t, () => onLetter(li));
      const code = ch === ' ' ? '' : MORSE[ch] ?? '';
      if (!code) {
        t += unit * 7;
        return;
      }
      for (const sym of code) {
        const len = sym === '.' ? unit : unit * 3;
        at(t, () => this.key(true, onKey));
        at(t + len, () => this.key(false, onKey));
        t += len + unit;
      }
      t += unit * 2;
    });
    at(t, () => onLetter(word.length));
    return t;
  }

  private key(down: boolean, onKey: (d: boolean) => void): void {
    onKey(down);
    if (this.on && this.ac && this.keyGain) this.keyGain.gain.setTargetAtTime(down ? 0.22 : 0, this.ac.currentTime, 0.005);
  }

  /** a short rising chord when you lock on */
  chime(): void {
    if (!this.on || !this.ac) return;
    const ac = this.ac;
    [440, 554.37, 659.25].forEach((hz, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'triangle';
      o.frequency.value = hz;
      const t = ac.currentTime + i * 0.07;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
  }

  /** voice: 0..1, picks tonight's operator's pitch and pace */
  voice = 0.5;
  speak(text: string): void {
    if (!this.on || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.65 + this.voice * 0.25;
    u.pitch = 0.2 + this.voice * 0.9;
    u.volume = 0.9;
    speechSynthesis.speak(u);
  }
}
