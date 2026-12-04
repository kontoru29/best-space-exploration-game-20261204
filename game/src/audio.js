// audio.js — tiny synthesised sounds for Voidrunner: Deep Survey.
//
// Every sound is an oscillator shaped in code through the Web Audio API:
// no audio files, no network, nothing to load. Sounds only start after the
// player first presses a key or clicks, so a quiet page load stays quiet.

let context = null;

function ensureContext() {
  if (context) return context;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/** Prime the audio context from a real player gesture. */
export function primeAudio() {
  const ctx = ensureContext();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

/** One shaped tone: frequency, length in seconds, wave shape, volume. */
export function tone(freq, seconds, type = 'sine', volume = 0.12) {
  const ctx = ensureContext();
  // A suspended context queues tones that burst out later when it resumes;
  // skip them instead, since sound is garnish and never breaks the game.
  if (!ctx || ctx.state === 'suspended') return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  } catch {
    // Sound is garnish: a failed tone never breaks the game.
  }
}

/** A short rising chirp while a scan runs. */
export function scanSound() {
  tone(620, 0.12, 'sine', 0.08);
  setTimeout(() => tone(880, 0.14, 'sine', 0.08), 110);
}

/** A warm two-note chime when a scan lands a find. */
export function discoverySound() {
  tone(523, 0.22, 'triangle', 0.12);
  setTimeout(() => tone(784, 0.3, 'triangle', 0.12), 140);
}

/** A low three-note fanfare for a rare discovery. */
export function rareSound() {
  tone(392, 0.2, 'triangle', 0.13);
  setTimeout(() => tone(523, 0.2, 'triangle', 0.13), 150);
  setTimeout(() => tone(784, 0.42, 'triangle', 0.13), 300);
}

/** A soft thud when the survey ends, won or lost. */
export function endSound() {
  tone(220, 0.5, 'sine', 0.1);
  setTimeout(() => tone(165, 0.6, 'sine', 0.09), 220);
}
