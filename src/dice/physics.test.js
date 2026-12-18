import * as CANNON from 'cannon-es';
import { describe, expect, it } from 'vitest';
import { D6_FACES, DicePhysics, readFace, TILT_LIMIT } from './physics';

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rotation that turns a die-local face normal to point straight up.
function faceUp(normal) {
  const q = new CANNON.Quaternion();
  q.setFromVectors(normal, new CANNON.Vec3(0, 1, 0));
  return q;
}

function rollUntilDone(physics, maxSeconds = 20) {
  for (let t = 0; t < maxSeconds && physics.rolling; t += 1 / 60) physics.step();
}

describe('readFace', () => {
  it('reads every face of a die lying flat', () => {
    for (const { normal, value } of D6_FACES) {
      const face = readFace(faceUp(normal));
      expect(face.value).toBe(value);
      expect(face.tilt).toBeCloseTo(0, 5);
    }
  });

  it('reads the most upward face of a tilted die', () => {
    const q = new CANNON.Quaternion();
    q.setFromEuler(0.5, 0, 0);
    const face = readFace(q);
    expect(face.value).toBe(1);
    expect(face.tilt).toBeCloseTo(0.5, 5);
  });
});

describe('DicePhysics', () => {
  it.each([1, 2, 3, 4])('ends every %i-dice roll with exactly one result', (count) => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(count), onResult: (values) => results.push(values) });
    physics.setDiceCount(count);
    const rolls = 200;
    let leaning = 0;

    for (let i = 0; i < rolls; i++) {
      results.length = 0;
      physics.roll();
      rollUntilDone(physics);
      for (let s = 0; s < 60; s++) physics.step(); // a resting roll reports nothing more

      expect(results).toHaveLength(1);
      expect(results[0]).toEqual(physics.bodies.map((body) => readFace(body.quaternion).value));
      if (physics.bodies.some((body) => readFace(body.quaternion).tilt > TILT_LIMIT)) leaning++;
    }
    expect(leaning / rolls).toBeLessThan(0.01);
  });

  it('reports only the latest roll when rolled again mid-air', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(7), onResult: (values) => results.push(values) });
    physics.setDiceCount(2);
    physics.roll();
    for (let s = 0; s < 20; s++) physics.step();
    physics.roll();
    rollUntilDone(physics);
    expect(results).toHaveLength(1);
  });
});
