import * as THREE from 'three';

// Dice with rounded edges and corners, as real ones have: the die's shape shrunk, with a ball of the
// given radius rolled all around it. The faces stay flat and where they were, so the physics shape still
// matches them; edges are parts of cylinders and corners parts of spheres, curving from face to face.

const ARC_STEP = Math.PI / 12; // radians of curve per segment

// Unit vectors along the shortest arc from a to b.
function arc(a, b) {
  const angle = a.angleTo(b);
  const segments = Math.max(1, Math.ceil(angle / ARC_STEP));
  return Array.from({ length: segments + 1 }, (_, j) => {
    const t = j / segments;
    return a.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(b, Math.sin(t * angle)).divideScalar(Math.sin(angle));
  });
}

/**
 * The die (shapes.js) as a BufferGeometry with rounded edges. uvOf(face, point) gives the texture
 * coordinates [u, v] of a point on the flat part of that face (an index into die.faces), or, with
 * face null, of the curved parts.
 */
export function createRoundedGeometry(die, radius, uvOf) {
  const normals = die.faces.map((face) => new THREE.Vector3(...face.normal));
  const corners = die.vertices.map((v) => new THREE.Vector3(...v));
  // Every face of a die is the same distance from its middle, so shrinking is scaling.
  const inradius = normals[0].dot(corners[die.faces[0].indices[0]]);
  const inner = corners.map((corner) => corner.clone().multiplyScalar(1 - radius / inradius));
  const curved = uvOf(null);

  const positions = [];
  const vertexNormals = [];
  const uvs = [];
  const point = (i, normal, uv = curved) => ({ position: inner[i].clone().addScaledVector(normal, radius), normal, uv });
  // three.js draws a triangle's front where its corners run counter-clockwise; here, outwards.
  const triangle = (a, b, c) => {
    const front = new THREE.Vector3().subVectors(b.position, a.position).cross(new THREE.Vector3().subVectors(c.position, a.position));
    if (front.dot(a.normal) + front.dot(b.normal) + front.dot(c.normal) < 0) [b, c] = [c, b];
    for (const { position, normal, uv } of [a, b, c]) {
      positions.push(position.x, position.y, position.z);
      vertexNormals.push(normal.x, normal.y, normal.z);
      uvs.push(...uv);
    }
  };

  // Flat faces, and the edges between them.
  const edges = new Map();
  die.faces.forEach((face, f) => {
    const flat = face.indices.map((i) => point(i, normals[f]));
    flat.forEach((corner) => (corner.uv = uvOf(f, corner.position)));
    for (let k = 1; k < flat.length - 1; k++) triangle(flat[0], flat[k], flat[k + 1]);

    face.indices.forEach((a, k) => {
      const b = face.indices[(k + 1) % face.indices.length];
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (edges.has(key)) edges.get(key).faces.push(f);
      else edges.set(key, { a, b, faces: [f] });
    });
  });
  for (const { a, b, faces } of edges.values()) {
    const steps = arc(normals[faces[0]], normals[faces[1]]);
    for (let j = 0; j < steps.length - 1; j++) {
      triangle(point(a, steps[j]), point(b, steps[j]), point(b, steps[j + 1]));
      triangle(point(a, steps[j]), point(b, steps[j + 1]), point(a, steps[j + 1]));
    }
  }

  // Corners: fans from the middle of the faces around them to the arcs of their edges.
  corners.forEach((_, i) => {
    const around = die.faces.flatMap((face, f) => (face.indices.includes(i) ? [f] : []));
    const middle = around.reduce((sum, f) => sum.add(normals[f]), new THREE.Vector3()).normalize();
    // In order around the middle; faces next to each other share an edge.
    const u = normals[around[0]].clone().projectOnPlane(middle).normalize();
    const w = middle.clone().cross(u);
    const angle = (f) => Math.atan2(normals[f].dot(w), normals[f].dot(u));
    around.sort((f, g) => angle(f) - angle(g));
    around.forEach((f, k) => {
      const steps = arc(normals[f], normals[around[(k + 1) % around.length]]);
      for (let j = 0; j < steps.length - 1; j++) triangle(point(i, middle), point(i, steps[j]), point(i, steps[j + 1]));
    });
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(vertexNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}
