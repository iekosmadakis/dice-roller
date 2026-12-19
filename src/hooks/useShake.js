import { useEffect, useEffectEvent, useState } from 'react';

// Shaking the device is shaking the dice in a cupped hand. Motion is measured as the change in
// acceleration between two motion readings (about 60 a second), in m/s².
const JOLT = 7; // a change that starts a shake, and knocks the dice together
const STILL = 3; // less change than this is a still hand
const STILL_TIME = 300; // milliseconds of still hand before the dice are thrown
const HARD_SHAKE = 30; // a change in the hardest shake, for the hardest throw
const KNOCK_GAP = 80; // milliseconds at least between knocks
const COOLDOWN = 1000; // milliseconds after a throw before a shake can start, so the hand stopping doesn't start one

const supported = typeof DeviceMotionEvent !== 'undefined';
// Safari on iOS and recent Chrome gate motion data behind requestPermission(); iOS prompts only from a tap.
const gated = supported && typeof DeviceMotionEvent.requestPermission === 'function';

const strength = (change) => Math.min(1, Math.max(0, (change - JOLT) / (HARD_SHAKE - JOLT)));

/**
 * Follows motion readings (acceleration including gravity, m/s², at a time in milliseconds) for shakes:
 * onStart() at a jolt, onRattle(strength) at each jolt, and onThrow(strength) once the device has been
 * still for STILL_TIME, as hard as the hardest jolt. Strengths go from 0 to 1. check(time) throws
 * also when readings stop coming.
 */
export function detectShakes({ onStart, onRattle, onThrow }) {
  let last = null;
  let shaking = false;
  let hardest = 0;
  let lastMove = 0;
  let lastKnock = -Infinity;
  let lastThrow = -Infinity;

  const check = (time) => {
    if (!shaking || time - lastMove < STILL_TIME) return;
    shaking = false;
    lastThrow = time;
    onThrow(strength(hardest));
  };

  const read = ({ x, y, z }, time) => {
    const change = last ? Math.hypot(x - last.x, y - last.y, z - last.z) : 0;
    last = { x, y, z };
    if (!shaking && change > JOLT && time - lastThrow >= COOLDOWN) {
      shaking = true;
      hardest = 0;
      onStart();
    }
    if (!shaking) return;
    if (change > STILL) lastMove = time;
    if (change > JOLT) {
      hardest = Math.max(hardest, change);
      if (time - lastKnock >= KNOCK_GAP) {
        lastKnock = time;
        onRattle(strength(change));
      }
    }
    check(time);
  };

  return {
    read,
    check,
    get shaking() {
      return shaking;
    },
  };
}

/**
 * Shakes of the device, as detectShakes reports them.
 * status: 'on' once motion data arrives, 'prompt' while iOS needs a tap on enable(), else 'off'.
 */
export function useShake({ onStart, onRattle, onThrow }) {
  const [allowed, setAllowed] = useState(supported && !gated);
  const [status, setStatus] = useState('off');
  const handleStart = useEffectEvent(onStart);
  const handleRattle = useEffectEvent(onRattle);
  const handleThrow = useEffectEvent(onThrow);

  useEffect(() => {
    if (!gated) return;
    // Settles without a tap if access was granted or denied before; otherwise needs enable().
    DeviceMotionEvent.requestPermission().then(
      (state) => setAllowed(state === 'granted'),
      () => setStatus(matchMedia('(any-pointer: coarse)').matches ? 'prompt' : 'off'),
    );
  }, []);

  useEffect(() => {
    if (!allowed) return;
    const shakes = detectShakes({
      onStart: () => handleStart(),
      onRattle: (strength) => handleRattle(strength),
      onThrow: (strength) => handleThrow(strength),
    });
    let receiving = false;
    let timer;

    const onMotion = ({ accelerationIncludingGravity: a }) => {
      if (a?.x == null) return;
      if (!receiving) {
        receiving = true;
        setStatus('on');
      }
      shakes.read(a, performance.now());
      // The dice are thrown also if readings stop, as they do when the page is hidden.
      clearTimeout(timer);
      if (shakes.shaking) timer = setTimeout(() => shakes.check(performance.now()), STILL_TIME);
    };

    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      clearTimeout(timer);
    };
  }, [allowed]);

  const enable = () =>
    DeviceMotionEvent.requestPermission().then(
      (state) => {
        setStatus('off');
        setAllowed(state === 'granted');
      },
      () => {},
    );

  return { status, enable };
}
