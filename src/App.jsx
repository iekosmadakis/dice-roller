import { useRef, useState } from 'react';
import DiceCanvas from './components/DiceCanvas';
import RollControls from './components/RollControls';
import SettingsPanel from './components/SettingsPanel';
import { useHotkey } from './hooks/useHotkey';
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
  const [diceCount, setDiceCount] = useStoredState('diceCount', 2);
  const [theme, setTheme] = useTheme();
  const [keepHistory, setKeepHistory] = useStoredState('keepHistory', false);
  const [history, setHistory] = useStoredState('history', []);
  const [panelOpen, setPanelOpen] = useStoredState('panelOpen', true);
  const [score, setScore] = useState('');

  const roll = () => {
    userRoll.current = true;
    dice.current?.roll();
  };
  const shake = useShake(roll);
  useHotkey('Space', roll);

  const handleDiceCount = (count) => {
    userRoll.current = true;
    setDiceCount(count);
  };

  const handleResult = (values) => {
    setScore(formatRoll(values));
    if (keepHistory && userRoll.current) {
      setHistory((entries) => [{ id: (entries[0]?.id ?? 0) + 1, values, time: Date.now() }, ...entries].slice(0, MAX_HISTORY));
    }
    userRoll.current = false;
  };

  const handleKeepHistory = (on) => {
    setKeepHistory(on);
    if (!on) setHistory([]);
  };

  return (
    <div className="App">
      <div className="dice-roller">
        <DiceCanvas ref={dice} diceCount={diceCount} onRoll={() => setScore('')} onResult={handleResult} />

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
          onDiceCountChange={handleDiceCount}
          theme={theme}
          onThemeChange={setTheme}
          keepHistory={keepHistory}
          onKeepHistoryChange={handleKeepHistory}
          history={history}
          onClearHistory={() => setHistory([])}
        />

        <RollControls score={score} onRoll={roll} shake={shake.status} onEnableShake={shake.enable} />
      </div>
    </div>
  );
}
