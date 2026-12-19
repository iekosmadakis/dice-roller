import { describe, expect, it } from 'vitest';
import { detectShakes } from './useShake';

const READING = 1000 / 60; // milliseconds between motion readings

// A device moved by hand: move() gives readings each changed from the last by the sizes given (m/s²),
// back and forth; hold() keeps it all but still.
function device() {
  const events = [];
  let time = 0;
  let x = 0;
  let direction = 1;
  const shakes = detectShakes({
    onStart: () => events.push({ event: 'start', time }),
    onRattle: (strength) => events.push({ event: 'rattle', time, strength }),
    onThrow: (strength) => events.push({ event: 'throw', time, strength }),
  });
  shakes.read({ x, y: 9.81, z: 0 }, time);
  const move = (...changes) => {
    for (const change of changes) {
      time += READING;
      direction = -direction;
      x += direction * change;
      shakes.read({ x, y: 9.81, z: 0 }, time);
    }
  };
  return {
    shakes,
    move,
    hold: (milliseconds) => move(...Array(Math.round(milliseconds / READING)).fill(0.2)),
    get time() {
      return time;
    },
    named: (name) => events.filter(({ event }) => event === name),
    get events() {
      return events.map(({ event }) => event);
    },
  };
}

describe('detectShakes', () => {
  it('starts at a jolt, knocks the dice, and throws them once the device has been still for 300 ms', () => {
    const phone = device();
    phone.hold(500);
    phone.move(12);
    const jolt = phone.time;
    phone.hold(1000);
    expect(phone.events).toEqual(['start', 'rattle', 'throw']);
    const [thrown] = phone.named('throw');
    expect(thrown.time - jolt).toBeGreaterThanOrEqual(300);
    expect(thrown.time - jolt).toBeLessThan(300 + 2 * READING);
  });

  it('keeps shaking while the device shakes, knocking at most every 80 ms', () => {
    const phone = device();
    for (let i = 0; i < 15; i++) phone.move(16, 4, 1, 4); // a jolt every 67 ms for a second
    expect(phone.events).not.toContain('throw');
    const knocks = phone.named('rattle');
    expect(knocks.length).toBeGreaterThanOrEqual(7);
    knocks.slice(1).forEach((knock, i) => expect(knock.time - knocks[i].time).toBeGreaterThanOrEqual(80));
    phone.hold(500);
    expect(phone.named('start')).toHaveLength(1);
    expect(phone.named('throw')).toHaveLength(1);
  });

  it('throws as hard as the hardest jolt, from 0 to 1', () => {
    const throwAfter = (jolt) => {
      const phone = device();
      for (let i = 0; i < 10; i++) phone.move(jolt, 4);
      phone.hold(500);
      return phone.named('throw')[0].strength;
    };
    const [soft, medium, hard, harder] = [8, 15, 30, 60].map(throwAfter);
    expect(soft).toBeGreaterThan(0);
    expect(soft).toBeLessThan(0.1);
    expect(medium).toBeGreaterThan(soft);
    expect(hard).toBeGreaterThan(medium);
    expect(harder).toBe(1);
  });

  it('knocks harder at a harder jolt', () => {
    const phone = device();
    phone.move(10);
    phone.hold(100);
    phone.move(25);
    const [soft, hard] = phone.named('rattle');
    expect(hard.strength).toBeGreaterThan(soft.strength);
  });

  it('ignores the device moving without a jolt', () => {
    const phone = device();
    phone.move(...Array(120).fill(5));
    phone.hold(500);
    expect(phone.events).toEqual([]);
  });

  it('waits a second after a throw before a shake can start', () => {
    const phone = device();
    phone.move(12);
    phone.hold(320);
    expect(phone.named('throw')).toHaveLength(1);
    phone.move(12); // the hand stopping
    phone.hold(500);
    expect(phone.named('start')).toHaveLength(1);
    phone.hold(500);
    phone.move(12);
    expect(phone.named('start')).toHaveLength(2);
  });

  it('throws when readings stop coming', () => {
    const phone = device();
    phone.move(12);
    expect(phone.shakes.shaking).toBe(true);
    phone.shakes.check(phone.time + 299);
    expect(phone.events).not.toContain('throw');
    phone.shakes.check(phone.time + 300);
    expect(phone.events).toEqual(['start', 'rattle', 'throw']);
    expect(phone.shakes.shaking).toBe(false);
  });
});
