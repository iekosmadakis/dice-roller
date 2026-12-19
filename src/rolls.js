import { DIE_TYPES, MAX_DICE } from './dice/shapes';

// A set of dice is a list of die types, smallest first: ['d6', 'd6', 'd20'].

const byType = (a, b) => DIE_TYPES.indexOf(a) - DIE_TYPES.indexOf(b);

/** True for 1 to MAX_DICE known die types. */
export const isDiceSet = (dice) =>
  Array.isArray(dice) && dice.length >= 1 && dice.length <= MAX_DICE && dice.every((type) => DIE_TYPES.includes(type));

export const addDie = (dice, type) => [...dice, type].sort(byType);

export const removeDie = (dice, type) => dice.filter((_, i) => i !== dice.lastIndexOf(type));

export const sum = (values) => values.reduce((total, value) => total + value, 0);

/** "4 + 2 = 6", or "6" for a single die. */
export const formatValues = (values) => (values.length === 1 ? `${values[0]}` : `${values.join(' + ')} = ${sum(values)}`);

/** A roll's values by type of die, smallest first: [{ type, values }]. */
export const groupRoll = (dice, values) =>
  DIE_TYPES.map((type) => ({ type, values: values.filter((_, i) => dice[i] === type) })).filter((group) => group.values.length);

/** "2d6 + 1d20" */
export const formatDice = (dice) => groupRoll(dice, dice).map(({ type, values }) => `${values.length}${type}`).join(' + ');

/**
 * "4 + 2 = 6" for dice of one type; mixed dice by type, then in all: "4 + 2 = 6 (2d6) · 14 (1d20) · total 20".
 * Lines break only between the parts.
 */
export function formatRoll(dice, values) {
  const groups = groupRoll(dice, values);
  if (groups.length === 1) return formatValues(values);
  const parts = groups.map(({ type, values }) => `${formatValues(values)} (${values.length}${type})`);
  return [...parts, `total ${sum(values)}`].map((part) => part.replaceAll(' ', '\u00a0')).join(' · ');
}
