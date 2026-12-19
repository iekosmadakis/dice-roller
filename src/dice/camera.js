import * as THREE from 'three';
import { FLOOR_Y } from './physics';

const INSET = 0.3; // gap between the walls and the edges of the screen
const FAR_NDC_Y = -0.2; // dice stay in the lower part of the screen, clear of the controls

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  camera.position.set(0, 14, 21);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

/** Where the ray through a screen point (normalised device coordinates) reaches a given height. */
export function pointAt(camera, ndcX, ndcY, height) {
  const direction = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
  return camera.position.clone().addScaledVector(direction, (height - camera.position.y) / direction.y);
}

/**
 * Invisible walls that keep dice reaching up to the given height above the table fully in view, for
 * the camera's current aspect. Each wall is a point (x, z) and a unit normal (nx, nz) pointing into
 * the play area.
 */
export function visibleWalls(camera, dieHeight) {
  const top = FLOOR_Y + dieHeight;
  // A side of the screen meets the top of a die along a straight line.
  const side = (ndcX) => {
    const a = pointAt(camera, ndcX, -1, top);
    const b = pointAt(camera, ndcX, 0, top);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = (-ndcX * (a.z - b.z)) / length;
    const nz = (-ndcX * (b.x - a.x)) / length;
    return { x: a.x + nx * INSET, z: a.z + nz * INSET, nx, nz };
  };

  return [
    { x: 0, z: pointAt(camera, 0, -1, FLOOR_Y).z - INSET, nx: 0, nz: -1 },
    { x: 0, z: pointAt(camera, 0, FAR_NDC_Y, top).z + INSET, nx: 0, nz: 1 },
    side(-1),
    side(1),
  ];
}

/** The rectangle around the floor inside walls from visibleWalls: { minX, maxX, minZ, maxZ }. */
export function wallBounds(walls) {
  const [near, far, ...sides] = walls;
  // Where each side wall meets the near and far walls.
  const xs = sides.flatMap(({ x, z, nx, nz }) => [near.z, far.z].map((at) => x - (nz * (at - z)) / nx));
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: far.z, maxZ: near.z };
}
