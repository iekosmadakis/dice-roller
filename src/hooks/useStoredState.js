import { useEffect, useState } from 'react';

// Values are saved as JSON. Blocked storage and a full quota are ignored.
function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not saved; the app works without storage.
  }
}

/**
 * useState that is saved in localStorage and restored on the next visit.
 * A missing value, or one that fails isValid, starts as initial.
 */
export function useStoredState(key, initial, isValid = () => true) {
  const [value, setValue] = useState(() => {
    const stored = load(key);
    return stored !== null && isValid(stored) ? stored : initial;
  });
  useEffect(() => save(key, value), [key, value]);
  return [value, setValue];
}
