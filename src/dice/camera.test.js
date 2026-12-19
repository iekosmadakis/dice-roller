import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addDie } from '../rolls';
import { createCamera, visibleWalls, wallBounds } from './camera';
import { DicePhysics } from './physics';
import { DICE, DIE_TYPES, MAX_DICE } from './shapes';
import { rollUntilDone, seeded } from './test-utils';

const viewports = Object.entries({ phone: [390, 844], 'phone in landscape': [844, 390], tablet: [768, 1024], desktop: [1440, 900] });

function cameraFor([width, height]) {
  const camera = createCamera();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  return camera;
}

// Where the corners of the dice are on screen, in normalised device coordinates, added to seen.
function onScreen(physics, camera, seen = { maxX: 0, minY: 0, maxY: -1 }) {
  const ndc = new THREE.Vector3();
  physics.bodies.forEach((body, i) => {
    for (const [x, y, z] of DICE[physics.types[i]].vertices) {
      const corner = body.pointToWorldFrame(new CANNON.Vec3(x, y, z));
      ndc.set(corner.x, corner.y, corner.z).project(camera);
      seen.maxX = Math.max(seen.maxX, Math.abs(ndc.x));
      seen.minY = Math.min(seen.minY, ndc.y);
      seen.maxY = Math.max(seen.maxY, ndc.y);
    }
  });
  return seen;
}

// Inside the screen, and below its middle, where the controls are.
function expectInView({ maxX, minY, maxY }, dice) {
  expect(maxX, dice).toBeLessThan(1);
  expect(minY, dice).toBeGreaterThan(-1);
  expect(maxY, dice).toBeLessThan(0);
}

describe('visibleWalls', () => {
  it.each(viewports)('keeps the most dice of each type on screen, below the controls, however hard thrown, on a %s', (_, size) => {
    const camera = cameraFor(size);
    for (const type of DIE_TYPES) {
      const physics = new DicePhysics({ random: seeded(size[0] + DICE[type].sides) });
      physics.setWalls(visibleWalls(camera, DICE[type].height));
      physics.setDice(Array(MAX_DICE).fill(type));
      const seen = { maxX: 0, minY: 0, maxY: -1 };
      for (let i = 0; i < 30; i++) {
        physics.roll((i % 3) / 2); // gentle, usual and hard throws
        rollUntilDone(physics);
        onScreen(physics, camera, seen);
      }
      expectInView(seen, type);
    }
  });

  it.each(viewports)('keeps dice added one at a time on screen, below the controls, on a %s', (_, size) => {
    const camera = cameraFor(size);
    const physics = new DicePhysics({ random: seeded(size[1]) });
    let dice = [];
    for (const type of ['d20', 'd4', 'd12', 'd6', 'd10', 'd8']) {
      dice = addDie(dice, type); // in order, as the app keeps them
      physics.setWalls(visibleWalls(camera, Math.max(...dice.map((t) => DICE[t].height))));
      physics.setDice(dice);
      for (let s = 0; s < 600 && !physics.idle; s++) physics.step();
      expect(physics.idle).toBe(true);
      expectInView(onScreen(physics, camera), dice.join(' '));
    }
  });
});

describe('wallBounds', () => {
  it.each(viewports)('is the smallest rectangle around the floor inside the walls on a %s', (_, size) => {
    const walls = visibleWalls(cameraFor(size), DICE.d20.height);
    const bounds = wallBounds(walls);
    const inside = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let x = -40; x <= 40; x += 0.05) {
      for (let z = -40; z <= 40; z += 0.05) {
        if (walls.some((wall) => (x - wall.x) * wall.nx + (z - wall.z) * wall.nz < 0)) continue;
        inside.minX = Math.min(inside.minX, x);
        inside.maxX = Math.max(inside.maxX, x);
        inside.minZ = Math.min(inside.minZ, z);
        inside.maxZ = Math.max(inside.maxZ, z);
      }
    }
    // Within the spacing of the points tried.
    for (const [edge, at] of Object.entries(bounds)) expect(Math.abs(inside[edge] - at), edge).toBeLessThan(0.15);
  });
});
