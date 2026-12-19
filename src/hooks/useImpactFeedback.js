import { useEffect } from 'react';
import { HIT_SPEED } from '../dice/physics';
import { renderImpact, SURFACES } from '../dice/sounds';

// The sound of each hit, at the moment it happened, and a short buzz for a hard one; and the rattle of
// dice shaken in the hand.

const MIN_BUZZ_GAP = 60; // milliseconds
const VARIANTS = 6; // sounds made for each surface, picked from at random
const IDLE_TIME = 2000; // milliseconds of quiet before audio pauses, to save power
// Dice shaken in a cupped hand sound muffled: a die on the palm is a dull tap, dice on each other a dull click.
const PALM_CUTOFF = 500; // Hz
const HAND_CUTOFF = 2500; // Hz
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
  if (strength > 0.2) buzz(10 + 20 * strength);
}

/**
 * Dice shaken in a cupped hand, at a jolt of the given strength (0 to 1): they knock on the palm and,
 * two or more, on each other. You feel each knock.
 */
export function rattle(strength, count) {
  if (navigator.userActivation?.hasBeenActive === false) return;
  wakeAudio();
  if (audioStarted) {
    const time = audio.currentTime;
    play('floor', 0.2 + 0.3 * strength, time + 0.02 * Math.random(), PALM_CUTOFF);
    for (let i = 1; i < Math.min(count, 4); i++) play('die', 0.15 + 0.35 * strength, time + 0.04 * Math.random(), HAND_CUTOFF);
  }
  buzz(8 + 12 * strength);
}

function buzz(milliseconds) {
  if (performance.now() - lastBuzz <= MIN_BUZZ_GAP) return;
  lastBuzz = performance.now();
  navigator.vibrate?.(Math.round(milliseconds));
}

function wakeAudio() {
  audio ??= createAudio();
  if (audio.state !== 'running') audio.resume();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => audio.suspend(), IDLE_TIME);
}

// One of the surface's sounds, slightly retuned, at the given audio time, through a lowpass filter at cutoff.
// A softer hit is quieter and, unless given a cutoff, duller. Hits at the same moment all play, adding up
// as real ones do: six dice peak at about 0.6 of full scale.
function play(surface, strength, time, cutoff = 1500 * 8 ** strength) {
  const choices = sounds[surface];
  const source = new AudioBufferSourceNode(audio, {
    buffer: choices[Math.floor(Math.random() * choices.length)],
    playbackRate: 0.95 + 0.1 * Math.random(),
  });
  const filter = new BiquadFilterNode(audio, { type: 'lowpass', frequency: cutoff });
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
