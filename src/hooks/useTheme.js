import { useEffect, useState } from 'react';
import { load, save } from '../storage';

const THEMES = ['system', 'light', 'dark'];
const prefersDark = matchMedia('(prefers-color-scheme: dark)');

/**
 * The theme choice ('system', 'light' or 'dark'), saved and applied to the page.
 * A script in index.html applies the saved choice before the first paint.
 */
export function useTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = load('theme');
    return THEMES.includes(saved) ? saved : 'system';
  });

  useEffect(() => {
    save('theme', theme === 'system' ? undefined : theme);
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && prefersDark.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]').content = dark ? '#1a1a1a' : '#dddddd';
    };
    apply();
    prefersDark.addEventListener('change', apply);
    return () => prefersDark.removeEventListener('change', apply);
  }, [theme]);

  return [theme, setTheme];
}
