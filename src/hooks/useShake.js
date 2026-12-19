import { useEffect, useEffectEvent, useState } from 'react';

const SHAKE_THRESHOLD = 7; // m/s² of change between two motion readings (about 60 a second)
const SHAKE_COOLDOWN = 2000; // milliseconds

const supported = typeof DeviceMotionEvent !== 'undefined';
// Safari on iOS and recent Chrome gate motion data behind requestPermission(); iOS prompts only from a tap.
const gated = supported && typeof DeviceMotionEvent.requestPermission === 'function';

/**
 * Calls onShake when the device is shaken, at most once per cooldown.
 * status: 'on' once motion data arrives, 'prompt' while iOS needs a tap on enable(), else 'off'.
 */
export function useShake(onShake) {
  const [allowed, setAllowed] = useState(supported && !gated);
  const [status, setStatus] = useState('off');
  const handleShake = useEffectEvent(onShake);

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
    let last = null;
    let lastShake = 0;

    const onMotion = ({ accelerationIncludingGravity: a }) => {
      if (a?.x == null) return;
      if (!last) {
        setStatus('on');
      } else {
        const movement = Math.hypot(a.x - last.x, a.y - last.y, a.z - last.z);
        const now = Date.now();
        if (movement > SHAKE_THRESHOLD && now - lastShake >= SHAKE_COOLDOWN) {
          lastShake = now;
          handleShake();
        }
      }
      last = { x: a.x, y: a.y, z: a.z };
    };

    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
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
