import { useEffect } from 'react';
import { HIT_SPEED } from '../dice/physics';
import { renderImpact, SURFACES } from '../dice/sounds';

// The sound of each hit, at the moment it happened, and a short buzz for a hard one.

const MIN_BUZZ_GAP = 60; // milliseconds
const VARIANTS = 6; // sounds made for each surface, picked from at random
const IDLE_TIME = 2000; // milliseconds of quiet before audio pauses, to save power
// Some browsers (Safari) start audio only during one of these.
const GESTURES = ['click', 'touchend', 'keydown'];

let audio;
let sounds; // for each surface, VARIANTS audio buffers
let audioStarted = false; // after that, resuming needs no tap and a sound can wait for it
let idleTimer;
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

// delay: seconds after now at which the hit happened, as the dice report it within a frame.
function feedback(speed, surface, delay = 0) {
  // Browsers allow sound and vibration only after the user's first tap.
  if (navigator.userActivation?.hasBeenActive === false) return;
  const strength = Math.min(1, (speed - HIT_SPEED) / 15);
  wakeAudio();
  if (audioStarted) play(surface, strength, audio.currentTime + delay);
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

// One of the surface's sounds, slightly retuned, at the given audio time. A softer hit is quieter and duller.
// Hits at the same moment all play, adding up as real ones do: six dice peak at about 0.6 of full scale.
function play(surface, strength, time) {
  const choices = sounds[surface];
  const source = new AudioBufferSourceNode(audio, {
    buffer: choices[Math.floor(Math.random() * choices.length)],
    playbackRate: 0.95 + 0.1 * Math.random(),
  });
  const filter = new BiquadFilterNode(audio, { type: 'lowpass', frequency: 1500 * 8 ** strength });
  const gain = new GainNode(audio, { gain: strength });
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(time);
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
