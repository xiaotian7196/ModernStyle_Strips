/**
 * Tiny WebAudio click/bleep generator - no asset files, works offline.
 * AudioContext is created lazily on the first sound triggered by a gesture.
 */

type SoundName = 'click' | 'select' | 'move' | 'delete' | 'print' | 'warn';

let ctx: AudioContext | null = null;

const getCtx = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

const tone = (
  audio: AudioContext,
  frequency: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
  delay = 0,
): void => {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.value = 0;
  osc.connect(gain);
  gain.connect(audio.destination);
  const start = audio.currentTime + delay;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.start(start);
  osc.stop(start + duration + 0.02);
};

export const playSound = (name: SoundName): void => {
  const audio = getCtx();
  if (!audio) return;
  switch (name) {
    case 'click':
      tone(audio, 620, 0.05, 'square', 0.035);
      break;
    case 'select':
      tone(audio, 880, 0.05, 'triangle', 0.05);
      break;
    case 'move':
      tone(audio, 300, 0.06, 'sine', 0.05);
      tone(audio, 420, 0.05, 'sine', 0.04, 0.03);
      break;
    case 'delete':
      tone(audio, 220, 0.1, 'sawtooth', 0.035);
      break;
    case 'print':
      tone(audio, 520, 0.05, 'square', 0.03);
      tone(audio, 760, 0.06, 'square', 0.03, 0.06);
      tone(audio, 640, 0.05, 'square', 0.025, 0.12);
      break;
    case 'warn':
      tone(audio, 300, 0.12, 'sawtooth', 0.05);
      tone(audio, 240, 0.14, 'sawtooth', 0.05, 0.14);
      break;
  }
};
