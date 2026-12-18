// Helpers for the physics tests.

/** A repeatable random number generator (mulberry32). */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollUntilDone(physics, maxSeconds = 20) {
  for (let t = 0; t < maxSeconds && physics.rolling; t += 1 / 60) physics.step();
}
