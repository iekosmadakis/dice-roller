import * as CANNON from 'cannon-es';
import { describe, expect, it } from 'vitest';
import { DicePhysics, readFace, TILT_LIMIT } from './physics';
import { DICE, DIE_TYPES } from './shapes';
import { rollUntilDone, seeded } from './test-utils';

// Rotation that turns a die-local direction to point straight up.
function upwards([x, y, z]) {
  const q = new CANNON.Quaternion();
  q.setFromVectors(new CANNON.Vec3(x, y, z), new CANNON.Vec3(0, 1, 0));
  return q;
}

// Chi-squared values with a 0.1% chance of being exceeded by a fair die, by degrees of freedom.
const CHI2_LIMIT = { 3: 16.27, 5: 20.52, 7: 24.32, 9: 27.88, 11: 31.26, 19: 43.82 };

describe('readFace', () => {
  it.each(DIE_TYPES)('reads every value of a %s lying flat', (type) => {
    for (const { direction, value } of DICE[type].readings) {
      const face = readFace(upwards(direction), type);
      expect(face.value).toBe(value);
      expect(face.tilt).toBeCloseTo(0, 5);
    }
  });

  it('reads the most upward face of a tilted die', () => {
    const q = new CANNON.Quaternion();
    q.setFromEuler(0.5, 0, 0);
    const face = readFace(q, 'd6');
    expect(face.value).toBe(1);
    expect(face.tilt).toBeCloseTo(0.5, 5);
  });
});

describe('DicePhysics', () => {
  it.each(DIE_TYPES)('ends every roll of 1 to 6 %s with one fair result', (type) => {
    const { sides } = DICE[type];
    const results = [];
    const physics = new DicePhysics({ random: seeded(sides), onResult: (values) => results.push(values) });
    const tally = new Array(sides + 1).fill(0);
    const rolls = 120;
    let leaning = 0;

    for (let i = 0; i < rolls; i++) {
      physics.setDice(type, (i % 6) + 1);
      results.length = 0;
      physics.roll();
      rollUntilDone(physics);
      for (let s = 0; s < 60; s++) physics.step(); // a finished roll reports nothing more

      expect(physics.idle).toBe(true);
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual(physics.bodies.map((body) => readFace(body.quaternion, type).value));
      results[0].forEach((value) => tally[value]++);
      if (physics.bodies.some((body) => readFace(body.quaternion, type).tilt > TILT_LIMIT)) leaning++;
    }

    expect(leaning / rolls).toBeLessThan(0.03);
    const expected = tally.reduce((a, b) => a + b) / sides;
    const chi2 = tally.slice(1).reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
    expect(chi2).toBeLessThan(CHI2_LIMIT[sides - 1]);
  });

  it('reports only the latest roll when rolled again mid-air', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(7), onResult: (values) => results.push(values) });
    physics.setDice('d20', 2);
    physics.roll();
    for (let s = 0; s < 20; s++) physics.step();
    physics.roll();
    rollUntilDone(physics);
    expect(results).toHaveLength(1);
  });

  it('reports impacts with the floor, walls and other dice while the dice land, and none once they rest', () => {
    const impacts = [];
    const physics = new DicePhysics({ random: seeded(5), onImpact: (speed, surface) => impacts.push({ speed, surface }) });
    physics.setWalls([
      { x: -4, z: 0, nx: 1, nz: 0 },
      { x: 4, z: 0, nx: -1, nz: 0 },
      { x: 0, z: -3, nx: 0, nz: 1 },
      { x: 0, z: 3, nx: 0, nz: -1 },
    ]);
    physics.setDice('d6', 3);
    physics.roll();
    rollUntilDone(physics);
    expect(new Set(impacts.map((impact) => impact.surface))).toEqual(new Set(['floor', 'wall', 'die']));
    expect(Math.max(...impacts.map((impact) => impact.speed))).toBeGreaterThan(5);

    impacts.length = 0;
    for (let s = 0; s < 120; s++) physics.step();
    expect(impacts).toHaveLength(0);
  });
});
