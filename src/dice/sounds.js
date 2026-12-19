// The sound of a die hitting something: a click where it strikes, then the ringing of what it
// strikes, fading faster at higher pitches, as wood does. Each call makes a slightly different hit.

const MAX_LENGTH = 0.12; // seconds
const FADE = 0.01; // seconds; the end fades out, so nothing is cut off with a click
const PEAK = 0.2; // loudest sample of a hit on the table, about as loud as the app's earlier click

// For each surface: its loudness against the table's; the click's decay time (s) and share of the
// sound; and the ringing, as bands of noise an octave wide (the many close resonances of a
// tabletop) and tones (the few clear ones of a small piece of wood), each [frequency (Hz), decay time (s), level].
const SOUNDS = {
  // A wooden table: a knock under the click.
  floor: {
    level: 1,
    click: [0.001, 0.35],
    bands: [[250, 0.04, 0.5], [500, 0.03, 0.8], [1000, 0.016, 1], [2000, 0.008, 0.9], [4000, 0.004, 0.6], [8000, 0.002, 0.35]],
    tones: [[180, 0.03, 0.3]],
  },
  // The walls at the screen's edges, heard as the rim of a dice tray: a hollow knock.
  wall: {
    level: 0.75,
    click: [0.0012, 0.3],
    bands: [[1000, 0.012, 0.5], [2000, 0.006, 0.5], [4000, 0.003, 0.3]],
    tones: [[420, 0.03, 1], [910, 0.016, 0.7], [1750, 0.009, 0.4]],
  },
  // Another die: a short, bright clack.
  die: {
    level: 1.3,
    click: [0.0005, 0.5],
    bands: [[2000, 0.006, 0.6], [4000, 0.004, 1], [8000, 0.002, 0.7]],
    tones: [],
  },
};

export const SURFACES = Object.keys(SOUNDS);

/** A full-strength hit on a surface ('floor', 'wall' or 'die'), as samples. */
export function renderImpact(surface, sampleRate, random = Math.random) {
  const { level, click, bands, tones } = SOUNDS[surface];
  const [clickDecay, clickShare] = click;
  // Long enough for the slowest part to die away, within MAX_LENGTH.
  const longest = Math.max(clickDecay, ...[...bands, ...tones].map(([, decay]) => decay));
  const length = Math.round(Math.min(MAX_LENGTH, 8 * longest) * sampleRate);
  const vary = (spread) => 1 + spread * (2 * random() - 1);
  const noise = Float32Array.from({ length }, () => 2 * random() - 1);

  const ring = new Float32Array(length);
  for (const [frequency, decay, level] of bands) {
    addBand(ring, noise, (frequency * vary(0.1)) / sampleRate, decay * sampleRate * vary(0.15), level * vary(0.3));
  }
  for (const [frequency, decay, level] of tones) {
    addTone(ring, (frequency * vary(0.1)) / sampleRate, decay * sampleRate * vary(0.15), level * vary(0.3));
  }
  const tap = new Float32Array(length);
  const fall = Math.exp(-1 / (clickDecay * sampleRate * vary(0.2)));
  for (let i = 0, envelope = 1; i < length && envelope > 1e-3; i++, envelope *= fall) tap[i] = noise[i] * envelope;
  scaleToPeak(ring, 1 - clickShare);
  scaleToPeak(tap, clickShare);

  const samples = new Float32Array(length);
  const fade = FADE * sampleRate;
  for (let i = 0; i < length; i++) samples[i] = (ring[i] + tap[i]) * Math.min(1, (length - 1 - i) / fade);
  return scaleToPeak(samples, PEAK * level);
}

// Adds noise filtered to an octave around cycles (per sample), fading exponentially (decay in samples).
function addBand(samples, noise, cycles, decay, level) {
  const w = 2 * Math.PI * cycles;
  const alpha = Math.sin(w) / (2 * Math.SQRT2);
  const [b0, a1, a2] = [alpha / (1 + alpha), (-2 * Math.cos(w)) / (1 + alpha), (1 - alpha) / (1 + alpha)];
  const fall = Math.exp(-1 / decay);
  const end = Math.min(samples.length, Math.ceil(7 * decay)); // e⁻⁷ is below a thousandth
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  let envelope = level;
  for (let i = 0; i < end; i++) {
    const y = b0 * (noise[i] - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = noise[i];
    y2 = y1;
    y1 = y;
    samples[i] += y * envelope;
    envelope *= fall;
  }
}

// Adds a sine that fades exponentially; cycles and decay are per sample.
function addTone(samples, cycles, decay, level) {
  const w = 2 * Math.PI * cycles;
  const r = Math.exp(-1 / decay);
  const c = 2 * r * Math.cos(w);
  // level · rⁿ · sin(wn), each sample from the last two
  let previous = 0;
  let current = level * r * Math.sin(w);
  for (let n = 1; n < samples.length; n++) {
    samples[n] += current;
    const next = c * current - r * r * previous;
    previous = current;
    current = next;
  }
}

function scaleToPeak(samples, peak) {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  if (max > 0) for (let i = 0; i < samples.length; i++) samples[i] *= peak / max;
  return samples;
}
