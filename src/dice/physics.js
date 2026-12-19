import * as CANNON from 'cannon-es';
import { DICE } from './shapes';

export const FLOOR_Y = -7;
export const STEP = 1 / 60; // simulated seconds
// The simulation runs this many times faster than real time, so the dice move like real ones.
// A d6 here is 1 unit across and falls at 50 units/s²; a real 16 mm die falls at 9.81 m/s², which is
// 613 of its widths per second², 12.3 times as much. Motion under gravity scales with its square root.
export const SPEED = 3.5;
const MAX_FRAME_TIME = 0.1; // real seconds simulated at most per frame, so a stalled page doesn't jump ahead
const MAX_ROLL_TIME = 8; // simulated seconds before a roll is read as it lies
// Units per simulated second at which a die and what it touches close in; slower is a die settling.
export const HIT_SPEED = 1.5;
const MAX_NUDGES = 5;
export const TILT_LIMIT = 0.2; // radians (~11°); a die tilted more is leaning on something

const READINGS = Object.fromEntries(
  Object.values(DICE).map((die) => [
    die.type,
    die.readings.map(({ direction: [x, y, z], value }) => ({ direction: new CANNON.Vec3(x, y, z), value })),
  ]),
);
const worldDirection = new CANNON.Vec3();
const drawnPosition = new CANNON.Vec3();
const drawnQuaternion = new CANNON.Quaternion();
// Only the table has friction: dice slide off walls and each other rather than resting propped against them.
const diceMaterial = new CANNON.Material('dice');
const wallMaterial = new CANNON.Material('wall');

/** The value a die of the given type shows, and its tilt (radians) away from lying flat. */
export function readFace(quaternion, type) {
  let best = null;
  let bestY = -Infinity;
  for (const reading of READINGS[type]) {
    quaternion.vmult(reading.direction, worldDirection);
    if (worldDirection.y > bestY) {
      bestY = worldDirection.y;
      best = reading;
    }
  }
  return { value: best.value, tilt: Math.acos(Math.min(1, bestY)) };
}

// Calls back once a step, after contacts are found and before they're resolved, while each still has
// the speed it closed at. That is when cannon-es fires 'collide', but that reports only a first contact.
class ContactSolver extends CANNON.GSSolver {
  constructor(onContacts) {
    super();
    this.onContacts = onContacts;
  }

  solve(dt, world) {
    this.onContacts(world.contacts);
    return super.solve(dt, world);
  }
}

function createBody(type) {
  const die = DICE[type];
  const shape = new CANNON.ConvexPolyhedron({
    vertices: die.vertices.map(([x, y, z]) => new CANNON.Vec3(x, y, z)),
    faces: die.faces.map((face) => face.indices),
  });
  return new CANNON.Body({ mass: 1, shape, material: diceMaterial, linearDamping: 0.1, angularDamping: 0.1, sleepTimeLimit: 0.1 });
}

// A uniformly random orientation makes every face equally likely, by the die's symmetry.
function turnRandomly(quaternion, r) {
  const [u, a, b] = [r(), 2 * Math.PI * r(), 2 * Math.PI * r()];
  quaternion.set(Math.sqrt(1 - u) * Math.sin(a), Math.sqrt(1 - u) * Math.cos(a), Math.sqrt(u) * Math.sin(b), Math.sqrt(u) * Math.cos(b));
}

/**
 * Physics for a set of dice, of any types. A roll ends exactly once, with onResult(values, types),
 * when every die has come to rest lying flat. Dice that come to rest leaning on another die
 * are nudged; a roll that takes too long is read as it lies. onImpact(speed, surface, delay) reports
 * each hit of a die on the 'floor', a 'wall' or another 'die': its closing speed, and when it came in
 * the frame being simulated, in real seconds after the frame's start.
 */
export class DicePhysics {
  world = new CANNON.World({ allowSleep: true, gravity: new CANNON.Vec3(0, -50, 0) });
  bodies = [];
  types = []; // of the dice in bodies
  #random;
  #onResult;
  #onImpact;
  #rolling = false;
  #rollTime = 0;
  #nudges = 0;
  #settleTime = 0; // simulated seconds the dice have been moving outside a roll
  #accumulator = 0; // simulated seconds not yet stepped
  #poses = []; // each die's position and orientation before the latest step
  #closing = new Map(); // each touching pair's fastest closing speed in the latest step
  #hitDelay = 0;
  #floor;
  #walls = [];

  constructor({ random = Math.random, onResult, onImpact } = {}) {
    this.#random = random;
    this.#onResult = onResult;
    this.#onImpact = onImpact;
    this.world.defaultContactMaterial.restitution = 0.3;
    this.world.solver = new ContactSolver((contacts) => this.#findHits(contacts));
    // With the default 10, a d12 resting on its five corners keeps jittering and never sleeps.
    this.world.solver.iterations = 20;
    for (const other of [diceMaterial, wallMaterial]) {
      this.world.addContactMaterial(new CANNON.ContactMaterial(diceMaterial, other, { friction: 0, restitution: 0.3 }));
    }

    this.#floor = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
    this.#floor.position.set(0, FLOOR_Y, 0);
    this.#floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.#floor);
  }

  get rolling() {
    return this.#rolling;
  }

  /** True once a roll has ended and every die is at rest. */
  get idle() {
    return !this.#rolling && this.bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING);
  }

  /** Vertical walls, each a point (x, z) and a unit normal (nx, nz) pointing into the play area. */
  setWalls(walls) {
    walls.forEach(({ x, z, nx, nz }, i) => {
      if (!this.#walls[i]) {
        this.#walls[i] = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), material: wallMaterial });
        this.world.addBody(this.#walls[i]);
      }
      this.#walls[i].position.set(x, 0, z);
      this.#walls[i].quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3(nx, 0, nz));
    });
  }

  /**
   * Sets the dice on the table, by type. Dice still in the set stay where they are, the others are
   * taken away, and new ones are dropped onto the table. A roll under way ends without a result.
   */
  setDice(types) {
    const leaving = this.bodies.map((body, i) => ({ body, type: this.types[i] }));
    const staying = types.map((type) => {
      const i = leaving.findIndex((die) => die.type === type);
      return i < 0 ? null : leaving.splice(i, 1)[0].body;
    });
    leaving.forEach(({ body }) => this.world.removeBody(body));
    // A die that may have rested on one taken away settles again.
    staying.forEach((body, i) => {
      if (!body) return;
      const touched = (gone) => body.position.distanceTo(gone.body.position) < DICE[types[i]].radius + DICE[gone.type].radius;
      if (leaving.some(touched)) body.wakeUp();
    });
    const placed = staying.filter(Boolean);
    let dropped = 0;
    this.bodies = types.map((type, i) => staying[i] ?? this.#drop(type, placed, dropped++));
    this.types = [...types];
    this.#poses.length = 0;
    this.#rolling = false;
    this.#settleTime = 0;
  }

  // A new die, let fall from a little above the table onto the freest of a few spots near its middle,
  // away from the dice placed. The k-th die dropped at once starts higher, clear of the others.
  #drop(type, placed, k) {
    const r = this.#random;
    const room = ([x, z]) => Math.min(...placed.map(({ position }) => Math.hypot(position.x - x, position.z - z)));
    const spots = Array.from({ length: 16 }, () => [4 * r() - 2, 4.5 * r() - 1.5]);
    const [x, z] = spots.reduce((best, spot) => (room(spot) > room(best) ? spot : best));
    const body = createBody(type);
    body.position.set(x, FLOOR_Y + 3 + 2.5 * k, z);
    turnRandomly(body.quaternion, r);
    body.angularVelocity.set(6 * (r() - 0.5), 6 * (r() - 0.5), 6 * (r() - 0.5));
    this.world.addBody(body);
    placed.push(body);
    return body;
  }

  /** Throws the dice from the hand: strength from 0 (gentle) to 1 (hard), 0.5 being the usual throw. */
  roll(strength = 0.5) {
    const r = this.#random;
    this.#toHand();
    this.bodies.forEach((body) => {
      turnRandomly(body.quaternion, r);
      const force = (3 + 5 * r()) * (0.6 + 0.8 * strength);
      body.applyImpulse(new CANNON.Vec3(-force, force, 3 * (r() - 0.5)), new CANNON.Vec3(0, 0, 0.2));
    });
    this.#keepPoses(); // the dice jump to the throw, rather than being drawn on their way to it
    this.#rolling = true;
    this.#rollTime = 0;
    this.#nudges = 0;
  }

  /** Takes the dice off the table into the hand, still until thrown. A roll under way ends without a result. */
  pickUp() {
    this.#toHand();
    this.bodies.forEach((body) => body.sleep());
    this.#rolling = false;
  }

  // The dice to where they're thrown from, above the side of the table: two columns, so they land apart.
  #toHand() {
    const spacing = 2 * Math.max(...this.types.map((type) => DICE[type].radius)) + 0.1;
    this.bodies.forEach((body, i) => {
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.position.set(3, Math.floor(i / 2) * spacing + 2, ((i % 2) - 0.5) * spacing);
    });
  }

  /** Advances the simulation by real elapsed seconds, in fixed steps, at real-life speed. */
  advance(elapsed) {
    this.#accumulator += Math.min(elapsed, MAX_FRAME_TIME) * SPEED;
    for (let steps = 0; this.#accumulator + 1e-9 >= STEP; steps++) {
      this.#hitDelay = (steps * STEP) / SPEED;
      this.#keepPoses();
      this.step();
      this.#accumulator -= STEP;
    }
    this.#hitDelay = 0;
  }

  /**
   * Sets position and quaternion (anything with set(), as in three.js) to where die i is drawn:
   * between its last two steps, by the time since the latest, so motion is smooth at any frame rate.
   */
  drawPose(i, position, quaternion) {
    const body = this.bodies[i];
    const before = this.#poses[i];
    const t = Math.min(1, this.#accumulator / STEP);
    if (before) {
      before.position.lerp(body.position, t, drawnPosition);
      before.quaternion.slerp(body.quaternion, t, drawnQuaternion);
    } else {
      drawnPosition.copy(body.position);
      drawnQuaternion.copy(body.quaternion);
    }
    position.set(drawnPosition.x, drawnPosition.y, drawnPosition.z);
    quaternion.set(drawnQuaternion.x, drawnQuaternion.y, drawnQuaternion.z, drawnQuaternion.w);
  }

  #keepPoses() {
    this.bodies.forEach((body, i) => {
      const pose = (this.#poses[i] ??= { position: new CANNON.Vec3(), quaternion: new CANNON.Quaternion() });
      pose.position.copy(body.position);
      pose.quaternion.copy(body.quaternion);
    });
  }

  step() {
    this.world.step(STEP);
    if (!this.#rolling) {
      this.#settle();
      return;
    }
    this.#rollTime += STEP;

    const timedOut = this.#rollTime > MAX_ROLL_TIME;
    if (!timedOut && !this.bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING)) return;

    const faces = this.bodies.map((body, i) => readFace(body.quaternion, this.types[i]));
    if (!timedOut && this.#nudges < MAX_NUDGES) {
      const leaning = this.bodies.filter((_, i) => faces[i].tilt > TILT_LIMIT);
      if (leaning.length) {
        leaning.forEach((body) => this.#nudge(body));
        return;
      }
    }

    this.#rolling = false;
    // Stop any die still creeping, so the dice shown match the result and frames stop.
    if (timedOut) this.bodies.forEach((body) => body.sleep());
    this.#onResult?.(faces.map((face) => face.value), this.types);
  }

  // Dice moving outside a roll, as when put on the table, stop by the time a roll would: dice propped
  // against each other can keep shaking slightly, never still enough to rest.
  #settle() {
    if (this.bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING)) {
      this.#settleTime = 0;
      return;
    }
    this.#settleTime += STEP;
    if (this.#settleTime > MAX_ROLL_TIME) this.bodies.forEach((body) => body.sleep());
  }

  // A hit is a die and what it touches closing in at HIT_SPEED or more: as they first touch, or as a
  // die already touching something slams down on another edge or face while it tumbles.
  #findHits(contacts) {
    const closing = new Map();
    for (const contact of contacts) {
      const { bi, bj } = contact;
      const key = bi.id < bj.id ? `${bi.id} ${bj.id}` : `${bj.id} ${bi.id}`;
      const speed = contact.getImpactVelocityAlongNormal(); // negative while moving apart
      const pair = closing.get(key);
      if (!pair) closing.set(key, { speed, bi, bj });
      else pair.speed = Math.max(pair.speed, speed);
    }
    for (const [key, { speed, bi, bj }] of closing) {
      if (speed >= HIT_SPEED && !(this.#closing.get(key)?.speed >= HIT_SPEED)) {
        this.#onImpact?.(speed, this.#surface(bi, bj), this.#hitDelay);
      }
    }
    this.#closing = closing;
  }

  #surface(a, b) {
    if (a === this.#floor || b === this.#floor) return 'floor';
    return this.#walls.includes(a) || this.#walls.includes(b) ? 'wall' : 'die';
  }

  #nudge(body) {
    const r = this.#random;
    this.#nudges++;
    body.applyImpulse(new CANNON.Vec3(3 * (r() - 0.5), 7, 3 * (r() - 0.5)), new CANNON.Vec3(r() - 0.5, 0, r() - 0.5));
  }
}
