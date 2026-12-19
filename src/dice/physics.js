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
// Dice picked up are held this high above the table, each pulled by a spring to its place in the hand.
export const HAND_HEIGHT = 2;
const HAND_PULL = 400; // per unit of distance and of mass: a die catches up with its place in about 0.25 simulated s
const HAND_DAMPING = 40; // just enough that it stops at its place rather than swing past it
const MAX_PULL = 3; // units of distance pulled at most, so a die doesn't leap after a hand that jumps
// Picked up, the dice come to the hand together, so none runs into another: in this many simulated
// seconds, or more for dice further away than this many units a second would bring.
const GATHER_TIME = 0.4;
const GATHER_SPEED = 16;
const MAX_FLICK = 18; // units per simulated second, a little faster than the hardest throw
const LET_GO_SPIN = 6; // radians per simulated second at least that a die let go tumbles: 3 turns a real second

const READINGS = Object.fromEntries(
  Object.values(DICE).map((die) => [
    die.type,
    die.readings.map(({ direction: [x, y, z], value }) => ({ direction: new CANNON.Vec3(x, y, z), value })),
  ]),
);
const worldDirection = new CANNON.Vec3();
const drawnPosition = new CANNON.Vec3();
const drawnQuaternion = new CANNON.Quaternion();
const goal = new CANNON.Vec3();
const pull = new CANNON.Vec3();
const drag = new CANNON.Vec3();
const center = new CANNON.Vec3();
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

// Places for count dice, spacing apart, around the middle of a hand: a ring, or for six or more,
// a ring around one in the middle. Each is an offset [x, z].
function handPlaces(count, spacing) {
  const around = count < 6 ? count : count - 1;
  const ring = around > 1 ? spacing / (2 * Math.sin(Math.PI / around)) : 0;
  const radius = around < count ? Math.max(ring, spacing) : ring;
  const places = Array.from({ length: around }, (_, i) => {
    const angle = (2 * Math.PI * i) / around;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  return around < count ? [[0, 0], ...places] : places;
}

// The places, in the order of the bodies, that bring the dice into a hand at (x, z) with the least
// travel squared. Moving there together, no two dice then cut across each other's way.
function nearestPlaces(bodies, places, x, z) {
  let best = { cost: Infinity, order: [] };
  const order = [];
  const visit = (cost) => {
    if (cost >= best.cost) return;
    if (order.length === bodies.length) {
      best = { cost, order: [...order] };
      return;
    }
    const { position } = bodies[order.length];
    places.forEach(([dx, dz], j) => {
      if (order.includes(j)) return;
      order.push(j);
      visit(cost + (x + dx - position.x) ** 2 + (z + dz - position.z) ** 2);
      order.pop();
    });
  };
  visit(0);
  return best.order.map((j) => places[j]);
}

/**
 * Physics for a set of dice, of any types, thrown by roll() or from a hand: hold(), moveHand(), release().
 * A roll ends exactly once, with onResult(values, types), when every die has come to rest lying flat.
 * Dice that come to rest leaning on another die are nudged; a roll that takes too long is read as it
 * lies. onImpact(speed, surface, delay) reports each hit of a die on the 'floor', a 'wall' or another
 * 'die': its closing speed, and when it came in the frame being simulated, in real seconds after the
 * frame's start.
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
  #handWalls = []; // as setWalls gave them
  #hand = null; // holding the dice: its middle { x, z }, each die's place, how far they reach, how far gathered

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

  get holding() {
    return this.#hand !== null;
  }

  /** True once a roll has ended and every die is at rest. */
  get idle() {
    return !this.#hand && !this.#rolling && this.bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING);
  }

  /**
   * Vertical walls, each a point (x, z) and a unit normal (nx, nz) pointing into the play area, and
   * walls, if others, that keep the hand holding the dice in view.
   */
  setWalls(walls, handWalls = walls) {
    this.#handWalls = handWalls.map(({ x, z, nx, nz }) => ({ x, z, nx, nz }));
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
    this.#hand = null;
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

  /** Throws the dice from the side of the table: strength from 0 (gentle) to 1 (hard), 0.5 being the usual throw. */
  roll(strength = 0.5) {
    const r = this.#random;
    this.#toThrow();
    this.bodies.forEach((body) => {
      turnRandomly(body.quaternion, r);
      const force = (3 + 5 * r()) * (0.6 + 0.8 * strength);
      body.applyImpulse(new CANNON.Vec3(-force, force, 3 * (r() - 0.5)), new CANNON.Vec3(0, 0, 0.2));
    });
    this.#keepPoses(); // the dice jump to the throw, rather than being drawn on their way to it
    this.#startRoll();
  }

  /** Takes the dice off the table, out of the way, still until thrown. A roll under way ends without a result. */
  pickUp() {
    this.#toThrow();
    this.bodies.forEach((body) => body.sleep());
    this.#rolling = false;
    this.#hand = null;
  }

  /**
   * Picks the dice up into a hand over (x, z): they rise from where they lie to their places in it,
   * where they tumble. A roll under way ends without a result. moveHand() moves the hand; release() lets go.
   */
  hold(x, z) {
    const radius = Math.max(...this.types.map((type) => DICE[type].radius));
    const places = handPlaces(this.bodies.length, 2 * radius + 0.1);
    // A little room besides, so a die turning in the hand doesn't brush a wall.
    const reach = Math.max(...places.map(([dx, dz]) => Math.hypot(dx, dz))) + radius + 0.1;
    const hand = { x, z, places, reach, from: this.bodies.map(({ position }) => position.clone()), gathered: 0 };
    this.#hand = hand;
    this.moveHand(x, z);
    hand.places = nearestPlaces(this.bodies, places, hand.x, hand.z);
    const farthest = Math.max(
      ...hand.from.map((from, i) => Math.hypot(hand.x + hand.places[i][0] - from.x, FLOOR_Y + HAND_HEIGHT - from.y, hand.z + hand.places[i][1] - from.z)),
    );
    hand.gatherTime = Math.max(GATHER_TIME, farthest / GATHER_SPEED);
    this.#rolling = false;
  }

  /** Moves the hand holding the dice over (x, z), as far as it fits inside the walls. */
  moveHand(x, z) {
    if (!this.#hand) return;
    // Pushed in from each wall it's too close to; twice, for the corners.
    for (let pass = 0; pass < 2; pass++) {
      for (const wall of this.#handWalls) {
        const short = this.#hand.reach - ((x - wall.x) * wall.nx + (z - wall.z) * wall.nz);
        if (short > 0) {
          x += short * wall.nx;
          z += short * wall.nz;
        }
      }
    }
    this.#hand.x = x;
    this.#hand.z = z;
  }

  /**
   * Lets go of the dice held: flicked along the table at (vx, vz) units per simulated second, or
   * dropped. Each is turned at random as it leaves the hand, so the face it showed there can't be
   * aimed, and tumbles end over end.
   */
  release(vx, vz) {
    if (!this.#hand) return;
    const r = this.#random;
    const flick = Math.hypot(vx, vz);
    const speed = Math.min(flick, MAX_FLICK);
    const [dx, dz] = flick ? [vx / flick, vz / flick] : [0, 0];
    this.bodies.forEach((body) => {
      turnRandomly(body.quaternion, r);
      const scatter = 0.9 + 0.2 * r();
      body.velocity.set(dx * speed * scatter, (0.2 + 0.2 * r()) * speed, dz * speed * scatter);
      const spin = LET_GO_SPIN * (1 + r()) + speed / 2;
      const axis = 2 * Math.PI * r(); // along the table
      body.angularVelocity.set(spin * Math.cos(axis), 0, spin * Math.sin(axis));
    });
    this.#keepPoses(); // the dice are drawn turned at once, not turning on their way to it
    this.#startRoll();
  }

  #startRoll() {
    this.#rolling = true;
    this.#rollTime = 0;
    this.#nudges = 0;
    this.#hand = null;
  }

  // The dice to where they're thrown from, above the side of the table: two columns, so they land apart.
  #toThrow() {
    const spacing = 2 * Math.max(...this.types.map((type) => DICE[type].radius)) + 0.1;
    this.bodies.forEach((body, i) => {
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.position.set(3, Math.floor(i / 2) * spacing + 2, ((i % 2) - 0.5) * spacing);
    });
  }

  // Springs pull each die to its place in the hand, against gravity: at first from where it was
  // picked up, along the way there, keeping pace with the others.
  #pull() {
    const hand = this.#hand;
    const r = this.#random;
    const arriving = hand.gathered < 1;
    hand.gathered = Math.min(1, hand.gathered + STEP / hand.gatherTime);
    const along = hand.gathered ** 2 * (3 - 2 * hand.gathered); // setting off and arriving gently
    this.bodies.forEach((body, i) => {
      const [dx, dz] = hand.places[i];
      goal.set(hand.x + dx, FLOOR_Y + HAND_HEIGHT, hand.z + dz);
      hand.from[i].lerp(goal, along, goal);
      // Once in the hand, clear of the table and each other, the dice tumble in it.
      if (arriving && hand.gathered === 1) body.angularVelocity.set(6 * (r() - 0.5), 6 * (r() - 0.5), 6 * (r() - 0.5));
      goal.vsub(body.position, pull);
      const distance = pull.length();
      if (distance > MAX_PULL) pull.scale(MAX_PULL / distance, pull);
      pull.scale(HAND_PULL * body.mass, pull);
      pull.vsub(body.velocity.scale(HAND_DAMPING * body.mass, drag), pull);
      pull.y -= this.world.gravity.y * body.mass;
      body.applyForce(pull, center);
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
    if (this.#hand) this.#pull();
    this.world.step(STEP);
    if (this.#hand) return;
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
