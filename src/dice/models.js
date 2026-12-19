import * as THREE from 'three';
import { createD6Geometry, createPipGeometry } from './d6';
import { createRoundedGeometry } from './rounded';
import { DICE } from './shapes';

const CELL = 128; // texture pixels per face
const FONT = '"Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const ROUNDING = 0.12; // radius of the rounded edges, as a share of the distance from a die's middle to a face

// Polished plastic: a glossy clear coat over a softer sheen.
const plastic = (options) => new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12, ...options });

/**
 * The 3D model of a die: { object, setColor({ body, ink }), dispose() }. Clones of object
 * share its geometry and materials, so setColor recolours every die at once.
 */
export function createDieModel(type, color, anisotropy) {
  const model = type === 'd6' ? createPipDie() : createNumberedDie(DICE[type], anisotropy);
  model.setColor(color);
  return model;
}

// The d6, with pips in the ink colour.
function createPipDie() {
  const body = plastic();
  const ink = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  const outer = new THREE.Mesh(createD6Geometry(), body);
  outer.castShadow = true;
  const inner = new THREE.Mesh(createPipGeometry(), ink);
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

// Other dice: rounded, with each face's flat part mapped to its own cell of a texture with its
// numbers drawn in. The curved edges and corners map to a last, blank cell.
function createNumberedDie(die, anisotropy) {
  const cells = die.faces.length + 1;
  const columns = Math.ceil(Math.sqrt(cells));
  const canvas = document.createElement('canvas');
  canvas.width = columns * CELL;
  canvas.height = Math.ceil(cells / columns) * CELL;
  const uvAt = (x, y) => [x / canvas.width, 1 - y / canvas.height];

  const [first] = die.faces;
  const inradius = new THREE.Vector3(...first.normal).dot(new THREE.Vector3(...die.vertices[first.indices[0]]));
  const radius = ROUNDING * inradius;
  const faces = die.faces.map((face, i) => layOut(die, face, radius, (i % columns) + 0.5, Math.floor(i / columns) + 0.5));
  // The faces are all the same shape, so one scale fits each into its cell.
  const scale = (0.48 * CELL) / Math.max(...faces.flatMap((face) => face.corners.map((corner) => corner.length())));
  const blank = uvAt((((cells - 1) % columns) + 0.5) * CELL, (Math.floor((cells - 1) / columns) + 0.5) * CELL);
  const geometry = createRoundedGeometry(die, radius, (f, point) => {
    if (f === null) return blank;
    const { x, y } = toCanvas(faces[f], faces[f].flatten(point), scale);
    return uvAt(x, y);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const material = plastic({ map: texture });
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
// flatCorners are those of its flat part, inside the rounded edges.
function layOut(die, face, radius, column, row) {
  const vertices = face.indices.map((i) => new THREE.Vector3(...die.vertices[i]));
  const middle = vertices.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(vertices.length);
  const normal = new THREE.Vector3(...face.normal);
  const yAxis = new THREE.Vector3(...face.labels[0].up);
  const xAxis = yAxis.clone().cross(normal);
  const flat = (v) => new THREE.Vector2(v.dot(xAxis), v.dot(yAxis));
  const shrink = 1 - radius / normal.dot(vertices[0]);
  return {
    flatten: (point) => flat(point.clone().sub(middle)),
    corners: vertices.map((v) => flat(v.clone().sub(middle))),
    flatCorners: vertices.map((v) => flat(v.clone().multiplyScalar(shrink).addScaledVector(normal, radius).sub(middle))),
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

// The largest size at which every label fits inside the flat part of its face, with a margin.
function fontSize(context, faces, scale) {
  const room = Math.min(...faces.flatMap((face) => face.labels.map(({ at }) => distanceToEdges(face.flatCorners, at))));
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
