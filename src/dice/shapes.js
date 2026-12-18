// The shape of each die, shared by the physics and the 3D models. Dice are centred on the origin.
//   vertices  [x, y, z] points
//   faces     { indices, normal, labels }: vertex indices counter-clockwise seen from outside,
//             the outward unit normal, and the numbers printed on the face
//   readings  { direction, value }: the value rolled when that die-local direction points up
//   radius    centre to farthest vertex
//   height    height when lying on a face

export const DIE_TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
// The most dice in one roll; the play area is tested with this many.
export const MAX_DICE = 6;

const PHI = (1 + Math.sqrt(5)) / 2;
const EPSILON = 1e-6;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a) => scale(a, 1 / Math.hypot(...a));
const centre = (points) => scale(points.reduce(add), 1 / points.length);

// The point and its mirror images in every non-zero coordinate, e.g. (±1, ±1, 0).
function mirrored(x, y, z) {
  const points = [];
  for (const sx of x ? [1, -1] : [1]) for (const sy of y ? [1, -1] : [1]) for (const sz of z ? [1, -1] : [1]) points.push([sx * x, sy * y, sz * z]);
  return points;
}

// A d10: ten kite faces around two poles. The pole height keeps each kite flat.
function trapezohedron(ringHeight) {
  const c = Math.cos(Math.PI / 5);
  const pole = (ringHeight * (1 + c)) / (1 - c);
  const ring = Array.from({ length: 10 }, (_, i) => [Math.cos((i * Math.PI) / 5), i % 2 ? -ringHeight : ringHeight, Math.sin((i * Math.PI) / 5)]);
  return [[0, pole, 0], [0, -pole, 0], ...ring];
}

// Faces of the convex hull of the points, found by testing the plane through every three points.
function hull(vertices) {
  const faces = new Map();
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      for (let k = j + 1; k < vertices.length; k++) {
        const c = cross(sub(vertices[j], vertices[i]), sub(vertices[k], vertices[i]));
        if (Math.hypot(...c) < EPSILON) continue;
        let normal = normalize(c);
        const offsets = vertices.map((v) => dot(normal, sub(v, vertices[i])));
        if (offsets.some((d) => d > EPSILON)) {
          if (offsets.some((d) => d < -EPSILON)) continue; // points on both sides: not a face
          normal = scale(normal, -1);
        }
        const indices = offsets.flatMap((d, index) => (Math.abs(d) < EPSILON ? [index] : []));
        faces.set(indices.join(), { indices, normal });
      }
    }
  }
  return [...faces.values()].map(({ indices, normal }) => {
    const middle = centre(indices.map((i) => vertices[i]));
    const u = normalize(sub(vertices[indices[0]], middle));
    const v = cross(normal, u);
    const angle = (i) => Math.atan2(dot(sub(vertices[i], middle), v), dot(sub(vertices[i], middle), u));
    return { indices: indices.sort((a, b) => angle(a) - angle(b)), normal };
  });
}

// As on real dice, opposite faces add up to sides + 1 and neighbouring faces alternate high and low.
function pairValues(faces) {
  const values = new Map();
  let pair = 1;
  for (const face of faces) {
    if (values.has(face)) continue;
    const value = pair % 2 ? pair : faces.length + 1 - pair;
    values.set(face, value);
    values.set(faces.find((other) => dot(other.normal, face.normal) < -1 + EPSILON), faces.length + 1 - value);
    pair++;
  }
  return values;
}

function createDie(type, points, radius) {
  const farthest = Math.max(...points.map((p) => Math.hypot(...p)));
  const vertices = points.map((p) => scale(p, radius / farthest));
  const faces = hull(vertices);
  const height = Math.max(...faces.map(({ indices, normal }) => Math.max(...vertices.map((v) => dot(normal, sub(vertices[indices[0]], v))))));
  const die = { type, sides: type === 'd4' ? 4 : faces.length, vertices, radius, height };

  if (type === 'd4') {
    // Each corner shows its value on the three faces around it; the corner on top is read.
    die.readings = vertices.map((v, i) => ({ direction: normalize(v), value: i + 1 }));
    die.faces = faces.map(({ indices, normal }) => {
      const middle = centre(indices.map((i) => vertices[i]));
      const labels = indices.map((i) => {
        const toCorner = sub(vertices[i], middle);
        return { value: i + 1, position: add(middle, scale(toCorner, 0.55)), up: normalize(toCorner) };
      });
      return { indices, normal, labels };
    });
    return die;
  }

  const values = type === 'd6' ? d6Values(faces) : pairValues(faces);
  die.readings = faces.map((face) => ({ direction: face.normal, value: values.get(face) }));
  die.faces = faces.map((face) => {
    const corners = face.indices.map((i) => vertices[i]);
    const middle = centre(corners);
    // Numbers stand upright towards the corner farthest from the middle: the pole of a d10 kite.
    const top = corners.reduce((a, b) => (Math.hypot(...sub(b, middle)) > Math.hypot(...sub(a, middle)) + EPSILON ? b : a));
    return { ...face, labels: [{ value: values.get(face), position: middle, up: normalize(sub(top, middle)) }] };
  });
  return die;
}

// The pip layout of the d6 model (geometry.js): 1 on +Y, 2 on +X, 3 on +Z, 4 on -Z, 5 on -X, 6 on -Y.
function d6Values(faces) {
  const layout = [
    [[0, 1, 0], 1],
    [[1, 0, 0], 2],
    [[0, 0, 1], 3],
    [[0, 0, -1], 4],
    [[-1, 0, 0], 5],
    [[0, -1, 0], 6],
  ];
  return new Map(faces.map((face) => [face, layout.find(([normal]) => dot(normal, face.normal) > 1 - EPSILON)[1]]));
}

export const DICE = {
  d4: createDie('d4', [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], 0.9),
  d6: createDie('d6', mirrored(1, 1, 1), Math.sqrt(3) / 2),
  d8: createDie('d8', [...mirrored(1, 0, 0), ...mirrored(0, 1, 0), ...mirrored(0, 0, 1)], 0.8),
  d10: createDie('d10', trapezohedron(0.1), 0.8),
  d12: createDie('d12', [...mirrored(1, 1, 1), ...mirrored(0, 1 / PHI, PHI), ...mirrored(1 / PHI, PHI, 0), ...mirrored(PHI, 0, 1 / PHI)], 0.8),
  d20: createDie('d20', [...mirrored(0, 1, PHI), ...mirrored(1, PHI, 0), ...mirrored(PHI, 0, 1)], 0.8),
};
