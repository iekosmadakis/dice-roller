import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// The d6: a unit cube with rounded edges and a dimple for each pip. Planes just under the
// surface show through the dimples as the pips. The faces match d6Values in shapes.js.

const SEGMENTS = 40;
const EDGE_RADIUS = 0.07;
const PIP_RADIUS = 0.12;
const PIP_DEPTH = 0.1;
const PIP_OFFSET = 0.23; // from a face's middle to its outer pips
const PIP_PLANE = 0.48; // distance of the pip planes from the middle of the die

const pipWave = (v) => PIP_DEPTH * (Math.cos(Math.PI * Math.max(-1, Math.min(1, v / PIP_RADIUS))) + 1);
const pip = (a, b) => pipWave(a) * pipWave(b);

/** The rounded, dimpled cube. */
export function createD6Geometry() {
  const box = new THREE.BoxGeometry(1, 1, 1, SEGMENTS, SEGMENTS, SEGMENTS);
  const positions = box.attributes.position;
  const inner = 0.5 - EDGE_RADIUS;
  const o = PIP_OFFSET;

  for (let i = 0; i < positions.count; i++) {
    let position = new THREE.Vector3().fromBufferAttribute(positions, i);
    const subCube = new THREE.Vector3(Math.sign(position.x), Math.sign(position.y), Math.sign(position.z)).multiplyScalar(inner);
    const addition = new THREE.Vector3().subVectors(position, subCube);
    const [outX, outY, outZ] = [Math.abs(position.x) > inner, Math.abs(position.y) > inner, Math.abs(position.z) > inner];

    // Round the corners and edges.
    if (outX && outY && outZ) {
      addition.normalize().multiplyScalar(EDGE_RADIUS);
      position = subCube.add(addition);
    } else if (outX && outY) {
      addition.z = 0;
      addition.normalize().multiplyScalar(EDGE_RADIUS);
      position.x = subCube.x + addition.x;
      position.y = subCube.y + addition.y;
    } else if (outX && outZ) {
      addition.y = 0;
      addition.normalize().multiplyScalar(EDGE_RADIUS);
      position.x = subCube.x + addition.x;
      position.z = subCube.z + addition.z;
    } else if (outY && outZ) {
      addition.x = 0;
      addition.normalize().multiplyScalar(EDGE_RADIUS);
      position.y = subCube.y + addition.y;
      position.z = subCube.z + addition.z;
    }

    // Dimple the pips: 1 on +y, 2 on +x, 3 on +z, 4 on -z, 5 on -x, 6 on -y.
    const { x, y, z } = position;
    if (y === 0.5) {
      position.y -= pip(x, z);
    } else if (x === 0.5) {
      position.x -= pip(y + o, z + o) + pip(y - o, z - o);
    } else if (z === 0.5) {
      position.z -= pip(x - o, y + o) + pip(x, y) + pip(x + o, y - o);
    } else if (z === -0.5) {
      position.z += pip(x + o, y + o) + pip(x + o, y - o) + pip(x - o, y + o) + pip(x - o, y - o);
    } else if (x === -0.5) {
      position.x += pip(y + o, z + o) + pip(y + o, z - o) + pip(y, z) + pip(y - o, z + o) + pip(y - o, z - o);
    } else if (y === -0.5) {
      position.y += pip(x + o, z + o) + pip(x + o, z) + pip(x + o, z - o) + pip(x - o, z + o) + pip(x - o, z) + pip(x - o, z - o);
    }

    positions.setXYZ(i, position.x, position.y, position.z);
  }

  box.deleteAttribute('normal');
  box.deleteAttribute('uv');
  const geometry = mergeVertices(box);
  geometry.computeVertexNormals();
  return geometry;
}

/** The planes that show through the dimples as pips. */
export function createPipGeometry() {
  const plane = new THREE.PlaneGeometry(1 - 2 * EDGE_RADIUS, 1 - 2 * EDGE_RADIUS);
  return mergeGeometries([
    plane.clone().translate(0, 0, PIP_PLANE),
    plane.clone().translate(0, 0, -PIP_PLANE),
    plane.clone().rotateX(0.5 * Math.PI).translate(0, -PIP_PLANE, 0),
    plane.clone().rotateX(0.5 * Math.PI).translate(0, PIP_PLANE, 0),
    plane.clone().rotateY(0.5 * Math.PI).translate(-PIP_PLANE, 0, 0),
    plane.clone().rotateY(0.5 * Math.PI).translate(PIP_PLANE, 0, 0),
  ]);
}
