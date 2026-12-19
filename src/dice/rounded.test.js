import { describe, expect, it } from 'vitest';
import { createRoundedGeometry } from './rounded';
import { DICE, DIE_TYPES } from './shapes';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const distance = (a, b) => Math.hypot(...sub(a, b));

// The d6 has its own model, with dimpled pips.
describe.each(DIE_TYPES.filter((type) => type !== 'd6'))('rounded %s', (type) => {
  const die = DICE[type];
  const inradius = dot(die.faces[0].normal, die.vertices[die.faces[0].indices[0]]);
  // Texture coordinates that name the face a point is on, or -1 on the curves.
  const geometry = createRoundedGeometry(die, 0.12 * inradius, (face) => [face ?? -1, 0]);
  const at = (name, i) => {
    const attribute = geometry.getAttribute(name);
    return [attribute.getX(i), attribute.getY(i), attribute.getZ(i)];
  };
  const faceOf = (i) => geometry.getAttribute('uv').getX(i);
  const triangles = Array.from({ length: geometry.getAttribute('position').count / 3 }, (_, t) => [3 * t, 3 * t + 1, 3 * t + 2]);

  it('is a closed surface, every triangle facing outwards', () => {
    const points = [];
    const pointAt = (i) => {
      const p = at('position', i);
      const k = points.findIndex((q) => distance(p, q) < 1e-6);
      return k >= 0 ? k : points.push(p) - 1;
    };
    const edges = new Map();
    for (const triangle of triangles) {
      const [a, b, c] = triangle.map((i) => at('position', i));
      expect(dot(cross(sub(b, a), sub(c, a)), a)).toBeGreaterThan(0);
      const ids = triangle.map(pointAt);
      ids.forEach((from, k) => {
        const edge = `${from} ${ids[(k + 1) % 3]}`;
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      });
    }
    // Every edge has one triangle on either side, running along it the other way.
    for (const [edge, count] of edges) {
      const [from, to] = edge.split(' ');
      expect(count).toBe(1);
      expect(edges.get(`${to} ${from}`)).toBe(1);
    }
  });

  it('has flat faces where the physics has them, curving inside them', () => {
    const flatFaces = new Set();
    for (const triangle of triangles) {
      const face = faceOf(triangle[0]);
      expect(triangle.map(faceOf)).toEqual([face, face, face]);
      if (face >= 0) flatFaces.add(face);
      for (const i of triangle) {
        const p = at('position', i);
        for (const { normal } of die.faces) expect(dot(normal, p)).toBeLessThan(inradius + 1e-6);
        if (face >= 0) {
          expect(dot(die.faces[face].normal, p)).toBeCloseTo(inradius, 6);
          expect(at('normal', i)).toEqual(die.faces[face].normal.map((v) => expect.closeTo(v, 6)));
        }
      }
    }
    expect(flatFaces.size).toBe(die.faces.length);
  });

  it('rounds the corners off', () => {
    const corner = Math.max(...die.vertices.map((v) => Math.hypot(...v)));
    const farthest = Math.max(...triangles.flat().map((i) => Math.hypot(...at('position', i))));
    expect(farthest).toBeLessThan(corner - 0.01);
  });
});
