import * as CANNON from 'cannon-es';

export const FLOOR_Y = -7;
export const STEP = 1 / 60;
const MAX_SUBSTEPS = 10;
const MAX_ROLL_TIME = 8; // seconds before a roll is read as it lies
const MAX_NUDGES = 5;
export const TILT_LIMIT = 0.2; // radians (~11°); a die tilted more is leaning on something

// Die-local face normals and their values; matches the pip layout in geometry.js.
export const D6_FACES = [
  [0, 1, 0, 1],
  [1, 0, 0, 2],
  [0, 0, 1, 3],
  [0, 0, -1, 4],
  [-1, 0, 0, 5],
  [0, -1, 0, 6],
].map(([x, y, z, value]) => ({ normal: new CANNON.Vec3(x, y, z), value }));

const worldNormal = new CANNON.Vec3();

/** The face pointing most upward and its tilt (radians) away from straight up. */
export function readFace(quaternion, faces = D6_FACES) {
  let best = faces[0];
  let bestY = -Infinity;
  for (const face of faces) {
    quaternion.vmult(face.normal, worldNormal);
    if (worldNormal.y > bestY) {
      bestY = worldNormal.y;
      best = face;
    }
  }
  return { value: best.value, tilt: Math.acos(Math.min(1, bestY)) };
}

/**
 * Physics for a set of dice. A roll ends exactly once, with onResult(values),
 * when every die has come to rest lying flat. Dice that come to rest leaning on
 * another die are nudged; a roll that takes too long is read as it lies.
 */
export class DicePhysics {
  world = new CANNON.World({ allowSleep: true, gravity: new CANNON.Vec3(0, -50, 0) });
  bodies = [];
  #random;
  #onResult;
  #rolling = false;
  #rollTime = 0;
  #nudges = 0;
  #accumulator = 0;
  #walls = [];

  constructor({ random = Math.random, onResult } = {}) {
    this.#random = random;
    this.#onResult = onResult;
    this.world.defaultContactMaterial.restitution = 0.3;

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
        this.#walls[i] = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
        this.world.addBody(this.#walls[i]);
      }
      this.#walls[i].position.set(x, 0, z);
      this.#walls[i].quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3(nx, 0, nz));
    });
  }

  setDiceCount(count) {
    while (this.bodies.length > count) this.world.removeBody(this.bodies.pop());
    while (this.bodies.length < count) {
      const body = new CANNON.Body({ mass: 1, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)), sleepTimeLimit: 0.1 });
      this.world.addBody(body);
      this.bodies.push(body);
    }
  }

  roll() {
    const r = this.#random;
    this.bodies.forEach((body, i) => {
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.position.set(3, i * 1.5 + 2, 0);
      body.quaternion.setFromEuler(2 * Math.PI * r(), 0, 2 * Math.PI * r());
      const force = 3 + 5 * r();
      body.applyImpulse(new CANNON.Vec3(-force, force, 0), new CANNON.Vec3(0, 0, 0.2));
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

    const faces = this.bodies.map((body) => readFace(body.quaternion));
    if (!timedOut && this.#nudges < MAX_NUDGES) {
      const leaning = this.bodies.filter((_, i) => faces[i].tilt > TILT_LIMIT);
      if (leaning.length) {
        leaning.forEach((body) => this.#nudge(body));
        return;
      }
    }

    this.#rolling = false;
    this.#onResult?.(faces.map((face) => face.value));
  }

  #nudge(body) {
    const r = this.#random;
    this.#nudges++;
    body.applyImpulse(new CANNON.Vec3(3 * (r() - 0.5), 7, 3 * (r() - 0.5)), new CANNON.Vec3(r() - 0.5, 0, r() - 0.5));
  }
}
