import { useEffect } from 'react';
import { renderImpact, SURFACES } from '../dice/sounds';

// The sound of each hit, and a short buzz for a hard one.

const MIN_SPEED = 1.5; // slower contacts are silent
const MIN_GAP = 0.01; // seconds; hits closer together than this sound as one
const MIN_BUZZ_GAP = 60; // milliseconds
const VARIANTS = 6; // sounds made for each surface, picked from at random
const IDLE_TIME = 2000; // milliseconds of quiet before audio pauses, to save power
// Some browsers (Safari) start audio only during one of these.
const GESTURES = ['click', 'touchend', 'keydown'];

let audio;
let sounds; // for each surface, VARIANTS audio buffers
let audioStarted = false; // after that, resuming needs no tap and a sound can wait for it
let idleTimer;
let lastSound = -Infinity;
let lastBuzz = -Infinity;

/** The dice's onImpact handler while on, or undefined. */
export function useImpactFeedback(on) {
  useEffect(() => {
    if (!on) return;
    GESTURES.forEach((type) => window.addEventListener(type, wakeAudio, true));
    return () => GESTURES.forEach((type) => window.removeEventListener(type, wakeAudio, true));
  }, [on]);
  return on ? feedback : undefined;
}

function feedback(speed, surface) {
  // Browsers allow sound and vibration only after the user's first tap.
  if (speed < MIN_SPEED || navigator.userActivation?.hasBeenActive === false) return;
  const strength = Math.min(1, (speed - MIN_SPEED) / 15);
  wakeAudio();
  if (audioStarted) play(surface, strength);
  if (strength > 0.2 && performance.now() - lastBuzz > MIN_BUZZ_GAP) {
    lastBuzz = performance.now();
    navigator.vibrate?.(Math.round(10 + 20 * strength));
  }
}

function wakeAudio() {
  audio ??= createAudio();
  if (audio.state !== 'running') audio.resume();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => audio.suspend(), IDLE_TIME);
}

// One of the surface's sounds, slightly retuned. A softer hit is quieter and duller.
function play(surface, strength) {
  const now = audio.currentTime;
  if (now - lastSound < MIN_GAP) return;
  lastSound = now;

  const choices = sounds[surface];
  const source = new AudioBufferSourceNode(audio, {
    buffer: choices[Math.floor(Math.random() * choices.length)],
    playbackRate: 0.95 + 0.1 * Math.random(),
  });
  const filter = new BiquadFilterNode(audio, { type: 'lowpass', frequency: 1500 * 8 ** strength });
  const gain = new GainNode(audio, { gain: strength });
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(now);
}

function createAudio() {
  // Mix with other audio and, on iPhone, stay quiet when the ringer is off.
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  const context = new AudioContext();
  context.addEventListener('statechange', () => (audioStarted ||= context.state === 'running'));
  sounds = Object.fromEntries(
    SURFACES.map((surface) => [
      surface,
      Array.from({ length: VARIANTS }, () => {
        const samples = renderImpact(surface, context.sampleRate);
        const buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.copyToChannel(samples, 0);
        return buffer;
      }),
    ]),
  );
  return context;
}
