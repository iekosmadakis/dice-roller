import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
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

describe('visibleWalls', () => {
  it.each(viewports)('keeps the most dice of each type on screen, below the controls, on a %s', (_, size) => {
    const camera = cameraFor(size);
    const ndc = new THREE.Vector3();

    for (const type of DIE_TYPES) {
      const physics = new DicePhysics({ random: seeded(size[0] + DICE[type].sides) });
      physics.setWalls(visibleWalls(camera, DICE[type].height));
      physics.setDice(type, MAX_DICE);
      const corners = DICE[type].vertices.map(([x, y, z]) => new CANNON.Vec3(x, y, z));
      let maxX = 0;
      let minY = 0;
      let maxY = -1;

      for (let i = 0; i < 30; i++) {
        physics.roll();
        rollUntilDone(physics);
        for (const body of physics.bodies) {
          for (const corner of corners) {
            const { x, y, z } = body.pointToWorldFrame(corner);
            ndc.set(x, y, z).project(camera);
            maxX = Math.max(maxX, Math.abs(ndc.x));
            minY = Math.min(minY, ndc.y);
            maxY = Math.max(maxY, ndc.y);
          }
        }
      }
      expect(maxX, type).toBeLessThan(1);
      expect(minY, type).toBeGreaterThan(-1);
      expect(maxY, type).toBeLessThan(0);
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
