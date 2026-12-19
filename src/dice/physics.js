import * as CANNON from 'cannon-es';
import { DICE } from './shapes';

export const FLOOR_Y = -7;
const STEP = 1 / 60; // seconds
const MAX_SUBSTEPS = 10;
const MAX_ROLL_TIME = 8; // seconds before a roll is read as it lies
const MAX_NUDGES = 5;
export const TILT_LIMIT = 0.2; // radians (~11°); a die tilted more is leaning on something

const READINGS = Object.fromEntries(
  Object.values(DICE).map((die) => [
    die.type,
    die.readings.map(({ direction: [x, y, z], value }) => ({ direction: new CANNON.Vec3(x, y, z), value })),
  ]),
);
const worldDirection = new CANNON.Vec3();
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

function createShape(die) {
  return new CANNON.ConvexPolyhedron({
    vertices: die.vertices.map(([x, y, z]) => new CANNON.Vec3(x, y, z)),
    faces: die.faces.map((face) => face.indices),
  });
}

/**
 * Physics for a set of dice of one type. A roll ends exactly once, with onResult(values),
 * when every die has come to rest lying flat. Dice that come to rest leaning on another die
 * are nudged; a roll that takes too long is read as it lies. onImpact(speed, surface) reports
 * each new contact of a die with the 'floor', a 'wall' or another 'die'.
 */
export class DicePhysics {
  world = new CANNON.World({ allowSleep: true, gravity: new CANNON.Vec3(0, -50, 0) });
  bodies = [];
  type = 'd6';
  #random;
  #onResult;
  #onImpact;
  #rolling = false;
  #rollTime = 0;
  #nudges = 0;
  #accumulator = 0;
  #walls = [];

  constructor({ random = Math.random, onResult, onImpact } = {}) {
    this.#random = random;
    this.#onResult = onResult;
    this.#onImpact = onImpact;
    this.world.defaultContactMaterial.restitution = 0.3;
    // With the default 10, a d12 resting on its five corners keeps jittering and never sleeps.
    this.world.solver.iterations = 20;
    for (const other of [diceMaterial, wallMaterial]) {
      this.world.addContactMaterial(new CANNON.ContactMaterial(diceMaterial, other, { friction: 0, restitution: 0.3 }));
    }

    const floor = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
    floor.position.set(0, FLOOR_Y, 0);
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floor);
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

  setDice(type, count) {
    if (type !== this.type) {
      while (this.bodies.length) this.world.removeBody(this.bodies.pop());
      this.type = type;
    }
    while (this.bodies.length > count) this.world.removeBody(this.bodies.pop());
    while (this.bodies.length < count) {
      const body = new CANNON.Body({
        mass: 1,
        shape: createShape(DICE[type]),
        material: diceMaterial,
        linearDamping: 0.1,
        angularDamping: 0.1,
        sleepTimeLimit: 0.1,
      });
      body.addEventListener('collide', this.#collide);
      this.world.addBody(body);
      this.bodies.push(body);
    }
  }

  roll() {
    const r = this.#random;
    const spacing = 2 * DICE[this.type].radius + 0.1;
    this.bodies.forEach((body, i) => {
      body.velocity.setZero();
      body.angularVelocity.setZero();
      // Two columns, thrown with some scatter, so the dice land apart.
      body.position.set(3, Math.floor(i / 2) * spacing + 2, ((i % 2) - 0.5) * spacing);
      // A uniformly random orientation makes every face equally likely, by the die's symmetry.
      const [u, a, b] = [r(), 2 * Math.PI * r(), 2 * Math.PI * r()];
      body.quaternion.set(Math.sqrt(1 - u) * Math.sin(a), Math.sqrt(1 - u) * Math.cos(a), Math.sqrt(u) * Math.sin(b), Math.sqrt(u) * Math.cos(b));
      const force = 3 + 5 * r();
      body.applyImpulse(new CANNON.Vec3(-force, force, 3 * (r() - 0.5)), new CANNON.Vec3(0, 0, 0.2));
    });
    this.#rolling = true;
    this.#rollTime = 0;
    this.#nudges = 0;
  }

  /** Advances the simulation by real elapsed time, in fixed steps. */
  advance(elapsed) {
    this.#accumulator = Math.min(this.#accumulator + elapsed, MAX_SUBSTEPS * STEP);
    while (this.#accumulator + 1e-9 >= STEP) {
      this.step();
      this.#accumulator -= STEP;
    }
  }

  step() {
    this.world.step(STEP);
    if (!this.#rolling) return;
    this.#rollTime += STEP;

    const timedOut = this.#rollTime > MAX_ROLL_TIME;
    if (!timedOut && !this.bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING)) return;

    const faces = this.bodies.map((body) => readFace(body.quaternion, this.type));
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
    this.#onResult?.(faces.map((face) => face.value));
  }

  // Both dice of a collision get the event; report it once.
  #collide = ({ target, body, contact }) => {
    const die = this.bodies.includes(body);
    if (die && body.id < target.id) return;
    const surface = die ? 'die' : this.#walls.includes(body) ? 'wall' : 'floor';
    this.#onImpact?.(Math.abs(contact.getImpactVelocityAlongNormal()), surface);
  };

  #nudge(body) {
    const r = this.#random;
    this.#nudges++;
    body.applyImpulse(new CANNON.Vec3(3 * (r() - 0.5), 7, 3 * (r() - 0.5)), new CANNON.Vec3(r() - 0.5, 0, r() - 0.5));
  }
}
