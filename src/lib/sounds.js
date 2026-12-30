// Lightweight Web Audio API notification chimes (zero external audio files)
function playTone(notes) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    let t = ctx.currentTime;
    for (const [freq, dur] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur * 0.85;
    }
  } catch {
    // Browser autoplay policies may block sound before interaction
  }
}

export function playRequestAlert() {
  playTone([
    [523.25, 0.16],
    [659.25, 0.16],
    [783.99, 0.28],
  ]);
}

export function playCallRing() {
  playTone([
    [587.33, 0.22],
    [783.99, 0.22],
    [587.33, 0.22],
  ]);
}

export function playMessagePing() {
  playTone([[660, 0.1]]);
}
