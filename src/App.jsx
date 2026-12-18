import { useEffect, useRef, useState } from 'react';
import DiceCanvas from './components/DiceCanvas';
import RollControls from './components/RollControls';
import SettingsPanel from './components/SettingsPanel';
import { useShake } from './hooks/useShake';
import './App.css';

const formatScore = (values) => `${values.join(' + ')} = ${values.reduce((sum, v) => sum + v, 0)}`;

export default function App() {
  const dice = useRef(null);
  const [diceCount, setDiceCount] = useState(2);
  const [darkTheme, setDarkTheme] = useState(() => localStorage.getItem('theme') === 'dark');
  const [keepHistory, setKeepHistory] = useState(false);
  const [history, setHistory] = useState([]);
  const [score, setScore] = useState('');
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    const theme = darkTheme ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [darkTheme]);

  const roll = () => dice.current?.roll();
  const shake = useShake(roll);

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

        <div className="app-header">
          <div className="app-logo">
            <div className="logo-icon">🎲</div>
            <div className="logo-text">
              <span className="brand-name">3D Dice</span>
              <span className="brand-subtitle">Roller</span>
            </div>
          </div>
        </div>

        <SettingsPanel
          open={panelOpen}
          onToggle={() => setPanelOpen(!panelOpen)}
          diceCount={diceCount}
          onDiceCountChange={setDiceCount}
          darkTheme={darkTheme}
          onDarkThemeChange={setDarkTheme}
          keepHistory={keepHistory}
          onKeepHistoryChange={handleKeepHistory}
          history={history}
        />

        <RollControls score={score} onRoll={roll} shake={shake.status} onEnableShake={shake.enable} />
      </div>
    </div>
  );
}
