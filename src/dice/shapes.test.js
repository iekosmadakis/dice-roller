import { describe, expect, it } from 'vitest';
import { DICE, DIE_TYPES } from './shapes';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const distance = (a, b) => Math.hypot(...sub(a, b));

describe.each(DIE_TYPES)('%s', (type) => {
  const die = DICE[type];

  it('is a convex solid with flat faces', () => {
    for (const { indices, normal } of die.faces) {
      const offset = dot(normal, die.vertices[indices[0]]);
      expect(offset).toBeGreaterThan(0);
      for (const i of indices) expect(dot(normal, die.vertices[i])).toBeCloseTo(offset, 9);
      for (const vertex of die.vertices) expect(dot(normal, vertex)).toBeLessThan(offset + 1e-9);
    }
  });

  it('lists face corners counter-clockwise seen from outside', () => {
    for (const { indices, normal } of die.faces) {
      indices.forEach((_, k) => {
        const [a, b, c] = [0, 1, 2].map((j) => die.vertices[indices[(k + j) % indices.length]]);
        expect(dot(cross(sub(b, a), sub(c, b)), normal)).toBeGreaterThan(0);
      });
    }
  });

  it('rolls every value from 1 to its number of sides', () => {
    const values = die.readings.map((reading) => reading.value).sort((a, b) => a - b);
    expect(values).toEqual(Array.from({ length: die.sides }, (_, i) => i + 1));
  });
});

describe.each(DIE_TYPES.filter((type) => type !== 'd4'))('%s faces', (type) => {
  const die = DICE[type];

  it('show the value rolled when they face up', () => {
    for (const face of die.faces) {
      const reading = die.readings.find((r) => dot(r.direction, face.normal) > 1 - 1e-9);
      expect(face.labels.map((label) => label.value)).toEqual([reading.value]);
    }
  });

  it('add up to sides + 1 with the opposite face', () => {
    for (const face of die.faces) {
      const opposite = die.faces.find((other) => dot(other.normal, face.normal) < -1 + 1e-9);
      expect(face.labels[0].value + opposite.labels[0].value).toBe(die.sides + 1);
    }
  });
});

describe('d4', () => {
  it('shows each corner value next to that corner on the three faces around it', () => {
    const { faces, readings, vertices } = DICE.d4;
    for (const { indices, labels } of faces) {
      expect(labels).toHaveLength(3);
      for (const label of labels) {
        const nearest = indices.reduce((a, b) => (distance(vertices[b], label.position) < distance(vertices[a], label.position) ? b : a));
        expect(label.value).toBe(readings[nearest].value);
      }
    }
  });
});
