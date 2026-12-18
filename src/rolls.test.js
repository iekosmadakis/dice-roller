import { describe, expect, it } from 'vitest';
import { formatRoll } from './rolls';

describe('formatRoll', () => {
  it('shows the values and their total', () => {
    expect(formatRoll([4, 2, 6])).toBe('4 + 2 + 6 = 12');
  });

  it('shows a single die as its value', () => {
    expect(formatRoll([5])).toBe('5');
  });
});
