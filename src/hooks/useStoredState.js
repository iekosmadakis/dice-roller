import { useEffect, useState } from 'react';

// Values are stored as JSON. Blocked storage, a full quota and bad data are ignored.
function load(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not saved; the app works without storage.
  }
}

/** useState that is saved in localStorage and restored on the next visit. */
export function useStoredState(key, initial) {
  const [value, setValue] = useState(() => load(key, initial));
  useEffect(() => save(key, value), [key, value]);
  return [value, setValue];
}
