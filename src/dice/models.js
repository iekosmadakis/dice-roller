import * as THREE from 'three';
import { createBoxGeometry, createInnerGeometry } from './geometry';
import { DICE } from './shapes';

const CELL = 128; // texture pixels per face
const FONT = '"Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/**
 * The 3D model of a die: { object, setColor({ body, ink }), dispose() }. Clones of object
 * share its geometry and materials, so setColor recolours every die at once.
 */
export function createDieModel(type, color, anisotropy) {
  const model = type === 'd6' ? createPipDie() : createNumberedDie(DICE[type], anisotropy);
  model.setColor(color);
  return model;
}

// The d6: a rounded cube whose dimples reveal inner faces in the ink colour.
function createPipDie() {
  const body = new THREE.MeshStandardMaterial();
  const ink = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const outer = new THREE.Mesh(createBoxGeometry(), body);
  outer.castShadow = true;
  const inner = new THREE.Mesh(createInnerGeometry(), ink);
  return {
    object: new THREE.Group().add(inner, outer),
    setColor(color) {
      body.color.set(color.body);
      ink.color.set(color.ink);
    },
    dispose() {
      [outer.geometry, inner.geometry, body, ink].forEach((resource) => resource.dispose());
    },
  };
}

// Other dice: flat faces, each mapped to its own cell of a texture with its numbers drawn in.
function createNumberedDie(die, anisotropy) {
  const columns = Math.ceil(Math.sqrt(die.faces.length));
  const canvas = document.createElement('canvas');
  canvas.width = columns * CELL;
  canvas.height = Math.ceil(die.faces.length / columns) * CELL;

  const faces = die.faces.map((face, i) => layOut(die, face, (i % columns) + 0.5, Math.floor(i / columns) + 0.5));
  // The faces are all the same shape, so one scale fits each into its cell.
  const scale = (0.48 * CELL) / Math.max(...faces.flatMap((face) => face.corners.map((corner) => corner.length())));

  const positions = [];
  const normals = [];
  const uvs = [];
  for (const face of faces) {
    for (let k = 1; k < face.corners.length - 1; k++) {
      for (const j of [0, k, k + 1]) {
        positions.push(...face.vertices[j].toArray());
        normals.push(...face.normal.toArray());
        const { x, y } = toCanvas(face, face.corners[j], scale);
        uvs.push(x / canvas.width, 1 - y / canvas.height);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const material = new THREE.MeshStandardMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;

  return {
    object: mesh,
    setColor(color) {
      drawNumbers(canvas, faces, scale, die.sides, color);
      texture.needsUpdate = true;
    },
    dispose() {
      [geometry, material, texture].forEach((resource) => resource.dispose());
    },
  };
}

// The face laid flat around its middle, with y along its first label's upright, and its labels.
function layOut(die, face, column, row) {
  const vertices = face.indices.map((i) => new THREE.Vector3(...die.vertices[i]));
  const middle = vertices.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(vertices.length);
  const normal = new THREE.Vector3(...face.normal);
  const yAxis = new THREE.Vector3(...face.labels[0].up);
  const xAxis = yAxis.clone().cross(normal);
  const flat = (v) => new THREE.Vector2(v.dot(xAxis), v.dot(yAxis));
  return {
    vertices,
    normal,
    corners: vertices.map((v) => flat(v.clone().sub(middle))),
    labels: face.labels.map(({ value, position, up }) => ({
      text: String(value),
      at: flat(new THREE.Vector3(...position).sub(middle)),
      up: flat(new THREE.Vector3(...up)),
    })),
    cell: new THREE.Vector2(column * CELL, row * CELL),
  };
}

// Canvas pixels of a point on a laid-out face (canvas y points down).
function toCanvas(face, point, scale) {
  return new THREE.Vector2(face.cell.x + point.x * scale, face.cell.y - point.y * scale);
}

function drawNumbers(canvas, faces, scale, sides, { body, ink }) {
  const context = canvas.getContext('2d');
  context.fillStyle = body;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = ink;
  context.textAlign = 'center';
  context.font = `bold ${fontSize(context, faces, scale)}px ${FONT}`;

  for (const face of faces) {
    for (const { text, at, up } of face.labels) {
      const { x, y } = toCanvas(face, at, scale);
      const metrics = context.measureText(text);
      const height = metrics.actualBoundingBoxAscent;
      context.save();
      context.translate(x, y);
      context.rotate(Math.atan2(up.x, up.y));
      context.fillText(text, 0, height / 2);
      // Tell 6 from 9 on dice that have both.
      if (sides >= 9 && (text === '6' || text === '9')) {
        context.fillRect(-metrics.width / 2, height * 0.7, metrics.width, height * 0.12);
      }
      context.restore();
    }
  }
}

// The largest size at which every label fits inside its face, with a margin.
function fontSize(context, faces, scale) {
  const room = Math.min(...faces.flatMap((face) => face.labels.map(({ at }) => distanceToEdges(face.corners, at))));
  context.font = `bold 100px ${FONT}`;
  const widest = Math.max(...faces.flatMap((face) => face.labels.map(({ text }) => context.measureText(text).width)));
  const height = context.measureText('8').actualBoundingBoxAscent * 1.3; // with the underline
  return Math.floor((100 * 0.85 * room * scale) / Math.hypot(widest / 2, height / 2));
}

function distanceToEdges(corners, point) {
  return Math.min(
    ...corners.map((a, i) => {
      const edge = corners[(i + 1) % corners.length].clone().sub(a);
      return Math.abs(edge.cross(point.clone().sub(a))) / edge.length();
    }),
  );
}
