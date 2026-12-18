import { useEffect } from 'react';

// A click and a short buzz when a die hits something.

const MIN_SPEED = 1.5; // slower contacts are silent
const MIN_CLICK_GAP = 0.03; // seconds
const MIN_BUZZ_GAP = 60; // milliseconds
const IDLE_TIME = 2000; // milliseconds of quiet before audio pauses, to save power
// Some browsers (Safari) start audio only during one of these.
const GESTURES = ['click', 'touchend', 'keydown'];

let audio;
let audioStarted = false; // after that, resuming needs no tap and a click can wait for it
let noise;
let idleTimer;
let lastClick = -Infinity;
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

function feedback(speed) {
  // Browsers allow sound and vibration only after the user's first tap.
  if (speed < MIN_SPEED || navigator.userActivation?.hasBeenActive === false) return;
  const strength = Math.min(1, (speed - MIN_SPEED) / 15);
  wakeAudio();
  if (audioStarted) click(strength);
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

// A burst of band-passed noise at a random pitch: plastic on a table.
function click(strength) {
  const now = audio.currentTime;
  if (now - lastClick < MIN_CLICK_GAP) return;
  lastClick = now;

  const source = audio.createBufferSource();
  source.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1500 + 2000 * Math.random();
  filter.Q.value = 3;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.5 * strength, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + noise.duration);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(now);
}

function createAudio() {
  // Mix with other audio and, on iPhone, stay quiet when the ringer is off.
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  const context = new AudioContext();
  context.addEventListener('statechange', () => (audioStarted ||= context.state === 'running'));
  noise = context.createBuffer(1, Math.round(context.sampleRate * 0.06), context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (2 * Math.random() - 1) * (1 - i / samples.length) ** 3;
  return context;
}
