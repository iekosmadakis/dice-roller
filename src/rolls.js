export const sum = (values) => values.reduce((total, value) => total + value, 0);

/** "4 + 2 = 6", or "6" for a single die. */
export const formatRoll = (values) => (values.length === 1 ? `${values[0]}` : `${values.join(' + ')} = ${sum(values)}`);
