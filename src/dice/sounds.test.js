import { describe, expect, it } from 'vitest';
import { renderImpact, SURFACES } from './sounds';
import { seeded } from './test-utils';

const RATE = 48000;

// A sound's typical frequency (Hz), from how much it changes between samples.
function pitch(samples) {
  let energy = 0;
  let change = 0;
  for (let i = 1; i < samples.length; i++) {
    energy += samples[i] ** 2;
    change += (samples[i] - samples[i - 1]) ** 2;
  }
  return (RATE / (2 * Math.PI)) * Math.acos(1 - change / energy / 2);
}

describe('renderImpact', () => {
  it.each(SURFACES)('makes a hit on the %s that starts at once, stays well below full scale and ends in silence', (surface) => {
    const samples = renderImpact(surface, RATE, seeded(1));
    const levels = samples.map(Math.abs);
    const peak = Math.max(...levels);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThan(0.5);
    expect(levels.indexOf(peak)).toBeLessThan(RATE * 0.005);
    expect(levels.at(-1)).toBe(0);
  });

  it('makes each hit a little different', () => {
    const random = seeded(2);
    expect(renderImpact('floor', RATE, random)).not.toEqual(renderImpact('floor', RATE, random));
  });

  it('makes dice clack higher than the table knocks', () => {
    const random = seeded(3);
    expect(pitch(renderImpact('die', RATE, random))).toBeGreaterThan(1.5 * pitch(renderImpact('floor', RATE, random)));
  });
});
