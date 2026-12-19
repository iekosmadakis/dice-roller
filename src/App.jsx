import { useRef, useState } from 'react';
import DiceBoundary from './components/DiceBoundary';
import DiceCanvas from './components/DiceCanvas';
import RollControls from './components/RollControls';
import SettingsPanel from './components/SettingsPanel';
import { DICE_COLORS } from './dice/colors';
import { DIE_TYPES, MAX_DICE } from './dice/shapes';
import { useHotkey } from './hooks/useHotkey';
import { useImpactFeedback } from './hooks/useImpactFeedback';
import { useShake } from './hooks/useShake';
import { useStoredState } from './hooks/useStoredState';
import { useTheme } from './hooks/useTheme';
import { formatRoll } from './rolls';
import './App.css';

const MAX_HISTORY = 100;

export default function App() {
  const dice = useRef(null);
  // History records rolls the user starts, not the throw shown on load.
  const userRoll = useRef(false);
  const [diceType, setDiceType] = useStoredState('diceType', 'd6', (type) => DIE_TYPES.includes(type));
  const [diceCount, setDiceCount] = useStoredState('diceCount', 2, (n) => Number.isInteger(n) && n >= 1 && n <= MAX_DICE);
  const [diceColor, setDiceColor] = useStoredState('diceColor', 'white', (color) => Object.hasOwn(DICE_COLORS, color));
  const [theme, setTheme] = useTheme();
  const [sound, setSound] = useStoredState('sound', true);
  const onImpact = useImpactFeedback(sound);
  const [keepHistory, setKeepHistory] = useStoredState('keepHistory', false);
  const [history, setHistory] = useStoredState('history', [], Array.isArray);
  const [panelOpen, setPanelOpen] = useState(false); // closed on every visit, unlike the saved settings
  const [score, setScore] = useState('');

  const roll = () => {
    userRoll.current = true;
    dice.current?.roll();
  };
  const shake = useShake(roll);
  useHotkey('Space', roll);

  // Changing the dice throws them.
  const changeDice = (setter) => (value) => {
    userRoll.current = true;
    setter(value);
  };

  const handleResult = (values) => {
    setScore(formatRoll(values));
    if (keepHistory && userRoll.current) {
      setHistory((entries) =>
        [{ id: (entries[0]?.id ?? 0) + 1, type: diceType, values, time: Date.now() }, ...entries].slice(0, MAX_HISTORY),
      );
    }
    userRoll.current = false;
  };

  const handleKeepHistory = (on) => {
    setKeepHistory(on);
    if (!on) setHistory([]);
  };

  return (
    <div className="app">
      <DiceBoundary>
        <DiceCanvas
          ref={dice}
          type={diceType}
          count={diceCount}
          color={diceColor}
          onRoll={() => setScore('')}
          onResult={handleResult}
          onImpact={onImpact}
        />
      </DiceBoundary>

      <header className="app-header">
        <div className="app-logo">
          <span className="logo-icon" aria-hidden="true">
            🎲
          </span>
          <h1 className="logo-text">
            <span className="brand-name">3D Dice</span> <span className="brand-subtitle">Roller</span>
          </h1>
        </div>
      </header>

      <SettingsPanel
        open={panelOpen}
        onToggle={() => setPanelOpen(!panelOpen)}
        diceCount={diceCount}
        onDiceCountChange={changeDice(setDiceCount)}
        diceType={diceType}
        onDiceTypeChange={changeDice(setDiceType)}
        diceColor={diceColor}
        onDiceColorChange={setDiceColor}
        theme={theme}
        onThemeChange={setTheme}
        sound={sound}
        onSoundChange={setSound}
        keepHistory={keepHistory}
        onKeepHistoryChange={handleKeepHistory}
        history={history}
        onClearHistory={() => setHistory([])}
      />

      <RollControls score={score} onRoll={roll} shake={shake.status} onEnableShake={shake.enable} />
    </div>
  );
}
