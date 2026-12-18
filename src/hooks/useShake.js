import { useEffect, useEffectEvent } from 'react';

const SHAKE_THRESHOLD = 9;
const SHAKE_COOLDOWN = 2000;

/** Calls onShake when the device is shaken, at most once per cooldown. */
export function useShake(onShake) {
  const handleShake = useEffectEvent(onShake);

  useEffect(() => {
    if (!window.DeviceMotionEvent) return;
    let lastShake = 0;
    let last = { x: 0, y: 0, z: 0 };

    const onMotion = ({ accelerationIncludingGravity: a }) => {
      if (!a) return;
      const movement = Math.hypot(a.x - last.x, a.y - last.y, a.z - last.z);
      last = { x: a.x, y: a.y, z: a.z };
      const now = Date.now();
      if (movement > SHAKE_THRESHOLD && now - lastShake >= SHAKE_COOLDOWN) {
        lastShake = now;
        handleShake();
      }
    };

    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, []);
}
