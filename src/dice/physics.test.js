import * as CANNON from 'cannon-es';
import { describe, expect, it } from 'vitest';
import { DicePhysics, FLOOR_Y, readFace, SPEED, STEP, TILT_LIMIT } from './physics';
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

// Walls around a table 8 units wide and 6 deep.
const BOX = [
  { x: -4, z: 0, nx: 1, nz: 0 },
  { x: 4, z: 0, nx: -1, nz: 0 },
  { x: 0, z: -3, nx: 0, nz: 1 },
  { x: 0, z: 3, nx: 0, nz: -1 },
];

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
  it.each(DIE_TYPES)('ends every roll of 1 to 6 %s, gentle to hard, with one fair result', (type) => {
    const { sides } = DICE[type];
    const results = [];
    const physics = new DicePhysics({ random: seeded(sides), onResult: (values) => results.push(values) });
    const tally = new Array(sides + 1).fill(0);
    const rolls = 120;
    let leaning = 0;

    for (let i = 0; i < rolls; i++) {
      physics.setDice(Array((i % 6) + 1).fill(type));
      results.length = 0;
      physics.roll((i % 5) / 4); // every strength, with all counts of dice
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

  it('simulates 3.5 seconds per real second, and at most a tenth of a real second per frame', () => {
    const physics = new DicePhysics();
    let steps = 0;
    physics.world.addEventListener('postStep', () => steps++);
    for (let frame = 0; frame < 60; frame++) physics.advance(1 / 60);
    expect(steps * STEP).toBeCloseTo(SPEED, 9);

    steps = 0;
    physics.advance(5); // a page that stalled for 5 seconds
    expect(steps * STEP).toBeCloseTo(0.1 * SPEED, 9);
  });

  it('draws a die between its last two steps', () => {
    const physics = new DicePhysics({ random: seeded(1) });
    physics.setDice(['d6']);
    physics.roll();
    const [die] = physics.bodies;
    const start = die.position.clone();
    physics.advance((1.5 * STEP) / SPEED); // one step, and half the time to the next
    const drawn = new CANNON.Vec3();
    physics.drawPose(0, drawn, new CANNON.Quaternion());
    expect(die.position.distanceTo(start)).toBeGreaterThan(0.01);
    expect(drawn.distanceTo(start.vadd(die.position).scale(0.5))).toBeLessThan(1e-9);
  });

  it('reports only the latest roll when rolled again mid-air', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(7), onResult: (values) => results.push(values) });
    physics.setDice(['d20', 'd20']);
    physics.roll();
    for (let s = 0; s < 20; s++) physics.step();
    physics.roll();
    rollUntilDone(physics);
    expect(results).toHaveLength(1);
  });

  it('throws harder at a higher strength: a hard throw over twice as fast as a gentle one', () => {
    const [gentle, usual, hard] = [0, 0.5, 1].map((strength) => {
      const physics = new DicePhysics({ random: seeded(12) });
      physics.setDice(['d6', 'd20']);
      physics.roll(strength);
      return physics.bodies.map((body) => body.velocity.length());
    });
    gentle.forEach((speed, i) => {
      expect(usual[i]).toBeGreaterThan(speed);
      expect(hard[i]).toBeGreaterThan(2 * speed);
    });
  });

  it('picks the dice up, ending a roll under way without a result, and throws them from the hand', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(13), onResult: (values) => results.push(values) });
    physics.setWalls(BOX);
    physics.setDice(['d6', 'd8']);
    physics.roll();
    for (let s = 0; s < 10; s++) physics.step();

    physics.pickUp();
    expect(physics.idle).toBe(true);
    const held = physics.bodies.map(({ position }) => position.clone());
    expect(held.every(({ y }) => y > FLOOR_Y + 5)).toBe(true); // off the table
    for (let s = 0; s < 120; s++) physics.step();
    expect(physics.bodies.map(({ position }) => position)).toEqual(held);
    expect(results).toHaveLength(0);

    physics.roll(1);
    rollUntilDone(physics);
    expect(results).toHaveLength(1);
  });

  it('reports impacts with the floor, walls and other dice while the dice land, and none once they rest', () => {
    const impacts = [];
    const physics = new DicePhysics({ random: seeded(5), onImpact: (speed, surface) => impacts.push({ speed, surface }) });
    physics.setWalls(BOX);
    physics.setDice(['d6', 'd6', 'd6']);
    physics.roll();
    rollUntilDone(physics);
    expect(new Set(impacts.map((impact) => impact.surface))).toEqual(new Set(['floor', 'wall', 'die']));
    expect(Math.max(...impacts.map((impact) => impact.speed))).toBeGreaterThan(5);

    impacts.length = 0;
    for (let s = 0; s < 120; s++) physics.step();
    expect(impacts).toHaveLength(0);
  });

  it("reports a die hitting the table it already touches, which cannon-es's 'collide' misses", () => {
    let step = 0;
    const hits = [];
    const physics = new DicePhysics({ onImpact: (speed, surface) => hits.push({ step, speed, surface }) });
    physics.setDice(['d6']);
    const [die] = physics.bodies;
    die.position.set(0, FLOOR_Y + 0.5, 0); // lying flat, and still
    die.quaternion.set(0, 0, 0, 1);
    die.angularVelocity.setZero();
    for (; step < 4; step++) physics.step();
    expect(physics.world.contacts.length).toBeGreaterThan(0);

    let collides = 0;
    die.addEventListener('collide', () => collides++);
    // Struck down onto the table: a new hit where a contact already exists, as when a tumbling
    // die slams onto its next face while an edge is still down.
    die.velocity.set(0, -6, 0);
    physics.step();
    expect(collides).toBe(0);
    expect(hits).toEqual([{ step: 4, speed: expect.closeTo(6, 1), surface: 'floor' }]);
  });

  it('times each hit within the frame it was simulated in', () => {
    const delays = [];
    const physics = new DicePhysics({ random: seeded(2), onImpact: (speed, surface, delay) => delays.push(delay) });
    physics.setDice(Array(6).fill('d6'));
    physics.roll();
    for (let frame = 0; frame < 30; frame++) physics.advance(1 / 30);

    expect(delays.length).toBeGreaterThan(20);
    expect(Math.min(...delays)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...delays)).toBeLessThan(1 / 30);
    expect(new Set(delays).size).toBeGreaterThan(3);
  });

  it('reads each die of a mixed set as its own type', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(11), onResult: (values, types) => results.push({ values, types }) });
    for (let i = 0; i < 20; i++) {
      physics.setDice(DIE_TYPES);
      physics.roll();
      rollUntilDone(physics);
    }
    expect(results).toHaveLength(20);
    for (const { values, types } of results) {
      expect(types).toEqual(DIE_TYPES);
      values.forEach((value, i) => {
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(DICE[types[i]].sides);
      });
    }
    const last = results.at(-1);
    expect(last.values).toEqual(physics.bodies.map((body, i) => readFace(body.quaternion, last.types[i]).value));
  });

  it('keeps the dice still in the set where they are, takes the others away, and drops new ones onto the table', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(3), onResult: (values) => results.push(values) });
    physics.setWalls(BOX);
    physics.setDice(['d6', 'd6', 'd8']);
    physics.roll();
    rollUntilDone(physics);
    const [first, second, d8] = physics.bodies;
    const resting = [first, second].map((body) => body.position.clone());
    results.length = 0;

    physics.setDice(['d6', 'd6', 'd20']);
    expect(physics.types).toEqual(['d6', 'd6', 'd20']);
    expect(physics.bodies[0]).toBe(first);
    expect(physics.bodies[1]).toBe(second);
    expect([first.position, second.position]).toEqual(resting);
    expect(physics.world.bodies).not.toContain(d8);
    const d20 = physics.bodies[2];
    expect(d20.position.y).toBeGreaterThan(FLOOR_Y + 2);

    for (let s = 0; s < 600 && !physics.idle; s++) physics.step();
    expect(physics.idle).toBe(true);
    expect(d20.position.y).toBeLessThan(FLOOR_Y + DICE.d20.height); // on the table, not on a die
    expect(results).toHaveLength(0); // dropped, not thrown
  });

  it('drops a new die clear of the dice on the table, even one that comes first in the set', () => {
    const physics = new DicePhysics({ random: seeded(8) });
    physics.setWalls(BOX);
    physics.setDice(['d6', 'd6']);
    physics.roll();
    rollUntilDone(physics);
    const resting = physics.bodies.map(({ position }) => position.clone());

    physics.setDice(['d4', 'd6', 'd6']);
    const { x, z } = physics.bodies[0].position;
    for (const position of resting) {
      expect(Math.hypot(position.x - x, position.z - z)).toBeGreaterThan(DICE.d4.radius + DICE.d6.radius);
    }
  });

  it('lets a die resting on one taken away fall to the table', () => {
    const physics = new DicePhysics({ random: seeded(10) });
    physics.setDice(['d6', 'd6']);
    const [top, bottom] = physics.bodies;
    for (const [body, y] of [[top, 1.5], [bottom, 0.5]]) {
      body.position.set(0, FLOOR_Y + y, 0); // lying flat, one on the other
      body.quaternion.set(0, 0, 0, 1);
      body.angularVelocity.setZero();
    }
    for (let s = 0; s < 600 && !physics.idle; s++) physics.step();
    expect(top.position.y).toBeCloseTo(FLOOR_Y + 1.5, 1);

    physics.setDice(['d6']);
    expect(physics.bodies).toEqual([top]);
    for (let s = 0; s < 600 && !physics.idle; s++) physics.step();
    expect(top.position.y).toBeCloseTo(FLOOR_Y + 0.5, 1);
  });

  it('stops dice moving outside a roll by the time a roll would end, without a result', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(9), onResult: (values) => results.push(values) });
    physics.setDice(['d6']);
    physics.bodies[0].sleepSpeedLimit = 0; // never still enough to rest by itself
    let steps = 0;
    for (; steps < 1200 && !physics.idle; steps++) physics.step();
    expect(physics.idle).toBe(true);
    expect(steps * STEP).toBeLessThan(10);
    expect(results).toHaveLength(0);
  });

  it('ends a roll under way, without a result, when the dice change', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(4), onResult: (values) => results.push(values) });
    physics.setDice(['d6', 'd6']);
    physics.roll();
    for (let s = 0; s < 10; s++) physics.step();
    physics.setDice(['d6']);
    expect(physics.rolling).toBe(false);
    for (let s = 0; s < 600; s++) physics.step();
    expect(results).toHaveLength(0);
  });
});
