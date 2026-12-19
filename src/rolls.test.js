import { describe, expect, it } from 'vitest';
import { addDie, formatDice, formatRoll, isDiceSet, removeDie } from './rolls';

describe('formatRoll', () => {
  it('shows the values and their total', () => {
    expect(formatRoll(['d6', 'd6', 'd6'], [4, 2, 6])).toBe('4 + 2 + 6 = 12');
  });

  it('shows a single die as its value', () => {
    expect(formatRoll(['d20'], [5])).toBe('5');
  });

  it('shows mixed dice by type, smallest first, then the total, with lines breaking only between them', () => {
    const roll = formatRoll(['d20', 'd6', 'd6'], [14, 4, 2]);
    expect(roll.replaceAll('\u00a0', ' ')).toBe('4 + 2 = 6 (2d6) · 14 (1d20) · total 20');
    expect(roll.split(' ')).toEqual(['4\u00a0+\u00a02\u00a0=\u00a06\u00a0(2d6)', '·', '14\u00a0(1d20)', '·', 'total\u00a020']);
  });
});

describe('formatDice', () => {
  it('counts the dice of each type', () => {
    expect(formatDice(['d6', 'd20', 'd6'])).toBe('2d6 + 1d20');
  });
});

describe('dice sets', () => {
  it('keeps the dice in order as they are added', () => {
    expect(addDie(addDie(['d6'], 'd20'), 'd4')).toEqual(['d4', 'd6', 'd20']);
  });

  it('removes one die of a type', () => {
    expect(removeDie(['d6', 'd6', 'd20'], 'd6')).toEqual(['d6', 'd20']);
  });

  it('holds 1 to 6 known dice', () => {
    expect(isDiceSet(['d6', 'd20'])).toBe(true);
    expect(isDiceSet([])).toBe(false);
    expect(isDiceSet(Array(7).fill('d6'))).toBe(false);
    expect(isDiceSet(['d7'])).toBe(false);
    expect(isDiceSet('d6')).toBe(false);
  });
});
