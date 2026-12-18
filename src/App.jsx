import { useRef, useState } from 'react';
import DiceCanvas from './components/DiceCanvas';
import RollControls from './components/RollControls';
import SettingsPanel from './components/SettingsPanel';
import { useHotkey } from './hooks/useHotkey';
import { useShake } from './hooks/useShake';
import { useTheme } from './hooks/useTheme';
import './App.css';

const formatScore = (values) => `${values.join(' + ')} = ${values.reduce((sum, v) => sum + v, 0)}`;

export default function App() {
  const dice = useRef(null);
  const [diceCount, setDiceCount] = useState(2);
  const [theme, setTheme] = useTheme();
  const [keepHistory, setKeepHistory] = useState(false);
  const [history, setHistory] = useState([]);
  const [score, setScore] = useState('');
  const [panelOpen, setPanelOpen] = useState(true);

  const roll = () => dice.current?.roll();
  const shake = useShake(roll);
  useHotkey('Space', roll);

  const handleResult = (values) => {
    const result = formatScore(values);
    setScore(result);
    if (keepHistory) {
      const timestamp = new Date().toLocaleTimeString(undefined, { hour12: false });
      setHistory((entries) => [...entries, { result, timestamp }]);
    }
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
          onDiceCountChange={setDiceCount}
          theme={theme}
          onThemeChange={setTheme}
          keepHistory={keepHistory}
          onKeepHistoryChange={handleKeepHistory}
          history={history}
        />

        <RollControls score={score} onRoll={roll} shake={shake.status} onEnableShake={shake.enable} />
      </div>
    </div>
  );
}
