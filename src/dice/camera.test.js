import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCamera, visibleWalls } from './camera';
import { DicePhysics } from './physics';
import { DICE, DIE_TYPES, MAX_DICE } from './shapes';
import { rollUntilDone, seeded } from './test-utils';

describe('visibleWalls', () => {
  const viewports = { phone: [390, 844], 'phone in landscape': [844, 390], tablet: [768, 1024], desktop: [1440, 900] };

  it.each(Object.entries(viewports))('keeps the most dice of each type on screen, below the controls, on a %s', (_, [width, height]) => {
    const camera = createCamera();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const ndc = new THREE.Vector3();

    for (const type of DIE_TYPES) {
      const physics = new DicePhysics({ random: seeded(width + DICE[type].sides) });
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
