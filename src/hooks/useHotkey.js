import { useEffect, useEffectEvent } from 'react';

/** Calls onPress when a key (a KeyboardEvent.code) is pressed while no control has focus. */
export function useHotkey(code, onPress) {
  const handlePress = useEffectEvent(onPress);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.code !== code || event.repeat || event.target !== document.body) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      handlePress();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [code]);
}
