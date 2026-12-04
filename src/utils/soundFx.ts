let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextCtor) {
      audioCtx = new AudioContextCtor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context failures in restricted environments
  }
}

export function playDiceSound(muted: boolean) {
  if (muted) return;
  playTone(320, 0.06, 'triangle', 0.07);
  setTimeout(() => playTone(440, 0.07, 'triangle', 0.06), 55);
}

export function playStepSound(muted: boolean) {
  if (muted) return;
  playTone(520, 0.08, 'sine', 0.06);
}

export function playCaptureSound(muted: boolean) {
  if (muted) return;
  playTone(260, 0.12, 'sawtooth', 0.07);
  setTimeout(() => playTone(180, 0.16, 'sawtooth', 0.07), 80);
}

export function playHomeSound(muted: boolean) {
  if (muted) return;
  playTone(523.25, 0.12, 'sine', 0.08);
  setTimeout(() => playTone(659.25, 0.14, 'sine', 0.08), 90);
  setTimeout(() => playTone(783.99, 0.22, 'sine', 0.09), 180);
}

export function playVictorySound(muted: boolean) {
  if (muted) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    setTimeout(() => playTone(n, 0.24, 'triangle', 0.09), idx * 110);
  });
}
