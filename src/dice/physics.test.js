import * as CANNON from 'cannon-es';
import { describe, expect, it } from 'vitest';
import { DicePhysics, FLOOR_Y, HAND_HEIGHT, readFace, SPEED, STEP, TILT_LIMIT } from './physics';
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

// Walls around a table this wide and deep, its middle at (0, 0).
const box = (width, depth) => [
  { x: -width / 2, z: 0, nx: 1, nz: 0 },
  { x: width / 2, z: 0, nx: -1, nz: 0 },
  { x: 0, z: -depth / 2, nx: 0, nz: 1 },
  { x: 0, z: depth / 2, nx: 0, nz: -1 },
];
const BOX = box(8, 6);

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

  it.each(DIE_TYPES)('ends every flick of 1 to 6 %s, from a drop to a hard flick, with one fair result', (type) => {
    const { sides } = DICE[type];
    const results = [];
    const r = seeded(100 + sides);
    const physics = new DicePhysics({ random: seeded(sides), onResult: (values) => results.push(values) });
    physics.setWalls(BOX);
    const tally = new Array(sides + 1).fill(0);
    for (let i = 0; i < 120; i++) {
      physics.setDice(Array((i % 6) + 1).fill(type));
      results.length = 0;
      physics.hold(6 * r() - 3, 4 * r() - 2);
      for (let s = 0; s < 10; s++) physics.step();
      const [speed, angle] = [[0, 4, 10, 25][i % 4], 2 * Math.PI * r()];
      physics.release(speed * Math.cos(angle), speed * Math.sin(angle));
      rollUntilDone(physics);
      expect(results).toHaveLength(1);
      results[0].forEach((value) => tally[value]++);
    }
    const expected = tally.reduce((a, b) => a + b) / sides;
    const chi2 = tally.slice(1).reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
    expect(chi2).toBeLessThan(CHI2_LIMIT[sides - 1]);
  });

  it('picks the dice up from where they lie into a hand above the table, following it inside its walls', () => {
    const hits = [];
    const physics = new DicePhysics({ random: seeded(14), onImpact: (speed, surface) => hits.push(surface) });
    // The hand is kept further in than the dice on the table, as on screen, where dice held higher look bigger.
    physics.setWalls(box(12, 10), box(10, 8));
    physics.setDice(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);
    for (let s = 0; s < 600 && !physics.idle; s++) physics.step();
    const lying = physics.bodies.map(({ position }) => position.clone());
    const middle = () => ['x', 'z'].map((axis) => physics.bodies.reduce((sum, body) => sum + body.position[axis], 0) / 6);

    hits.length = 0;
    physics.hold(0, 0);
    expect(physics.holding).toBe(true);
    expect(physics.idle).toBe(false);
    physics.bodies.forEach(({ position }, i) => expect(position.distanceTo(lying[i])).toBe(0));
    for (let s = 0; s < 60; s++) physics.step();
    expect(physics.bodies.every(({ position }) => Math.abs(position.y - FLOOR_Y - HAND_HEIGHT) < 0.05)).toBe(true);
    expect(physics.bodies.every(({ velocity }) => velocity.length() < 0.05)).toBe(true);
    expect(hits).toEqual([]); // they come to the hand together, clear of each other

    physics.moveHand(1, -0.5);
    for (let s = 0; s < 60; s++) physics.step();
    const [x, z] = middle();
    expect(x).toBeCloseTo(1, 1);
    expect(z).toBeCloseTo(-0.5, 1);

    for (const [toX, toZ] of [[100, 100], [-100, -100]]) {
      physics.moveHand(toX, toZ);
      for (let s = 0; s < 60; s++) physics.step();
      physics.bodies.forEach(({ position }, i) => {
        const { radius } = DICE[physics.types[i]];
        expect(Math.abs(position.x)).toBeLessThan(5 - radius);
        expect(Math.abs(position.z)).toBeLessThan(4 - radius);
      });
    }
    expect(hits).toEqual([]);
  });

  it('throws the dice the way the hand flicks them, and drops them when let go without a flick', () => {
    const results = [];
    const physics = new DicePhysics({ random: seeded(15), onResult: (values) => results.push(values) });
    physics.setWalls(BOX);
    physics.setDice(['d6', 'd6']);
    physics.hold(-2, 0);
    for (let s = 0; s < 10; s++) physics.step();
    physics.release(10, 0);
    expect(physics.holding).toBe(false);
    expect(physics.rolling).toBe(true);
    for (const { velocity } of physics.bodies) {
      expect(velocity.x).toBeGreaterThan(8);
      expect(Math.abs(velocity.z)).toBeLessThan(0.01);
    }
    rollUntilDone(physics);
    expect(results).toHaveLength(1);

    physics.hold(0, 0);
    for (let s = 0; s < 10; s++) physics.step();
    physics.release(0, 0);
    for (const { velocity } of physics.bodies) expect(Math.hypot(velocity.x, velocity.z)).toBe(0);
    rollUntilDone(physics);
    expect(results).toHaveLength(2);
  });

  it('turns each die at random as it leaves the hand, so the face it showed there decides nothing', () => {
    const physics = new DicePhysics({ random: seeded(16) });
    physics.setWalls(BOX);
    physics.setDice(['d6']);
    let same = 0;
    for (let i = 0; i < 120; i++) {
      physics.hold(0, 0);
      for (let s = 0; s < 5; s++) physics.step();
      const shown = readFace(physics.bodies[0].quaternion, 'd6').value;
      physics.release(0, 0);
      if (readFace(physics.bodies[0].quaternion, 'd6').value === shown) same++;
    }
    expect(same).toBeGreaterThan(8); // a sixth of 120 is 20
    expect(same).toBeLessThan(35);
  });

  it('lets go of the dice, thrown or not, when they are thrown, picked up or changed', () => {
    const physics = new DicePhysics({ random: seeded(17) });
    physics.setDice(['d6']);
    for (const end of [() => physics.roll(), () => physics.pickUp(), () => physics.setDice(['d8'])]) {
      physics.hold(0, 0);
      end();
      expect(physics.holding).toBe(false);
    }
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
