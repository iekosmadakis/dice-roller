import { useRef, useState } from 'react';
import DiceBoundary from './components/DiceBoundary';
import DiceCanvas from './components/DiceCanvas';
import RollControls from './components/RollControls';
import SettingsPanel from './components/SettingsPanel';
import { DICE_COLORS } from './dice/colors';
import { MAX_DICE } from './dice/shapes';
import { useHotkey } from './hooks/useHotkey';
import { rattle, useImpactFeedback } from './hooks/useImpactFeedback';
import { useShake } from './hooks/useShake';
import { load, useStoredState } from './hooks/useStoredState';
import { useTheme } from './hooks/useTheme';
import { formatRoll, isDiceSet } from './rolls';
import './App.css';

const MAX_HISTORY = 100;

// The dice as saved before they could be mixed: one type, and a count.
function savedDice() {
  const count = load('diceCount');
  const dice = Number.isInteger(count) && count >= 1 && count <= MAX_DICE ? Array(count).fill(load('diceType')) : [];
  return isDiceSet(dice) ? dice : ['d6', 'd6'];
}

export default function App() {
  const diceCanvas = useRef(null);
  // History records rolls the user starts, not the throw shown on load.
  const userRoll = useRef(false);
  const [dice, setDice] = useStoredState('dice', savedDice, isDiceSet);
  const [diceColor, setDiceColor] = useStoredState('diceColor', 'white', (color) => Object.hasOwn(DICE_COLORS, color));
  const [theme, setTheme] = useTheme();
  const [sound, setSound] = useStoredState('sound', true);
  const onImpact = useImpactFeedback(sound);
  const [keepHistory, setKeepHistory] = useStoredState('keepHistory', false);
  const [history, setHistory] = useStoredState('history', [], Array.isArray);
  const [panelOpen, setPanelOpen] = useState(false); // closed on every visit, unlike the saved settings
  const [score, setScore] = useState('');

  // strength: from 0 (gentle) to 1 (hard); the button's and Space's throw is the usual one.
  const roll = (strength) => {
    userRoll.current = true;
    diceCanvas.current?.roll(strength);
  };
  // Shaking the device shakes the dice in the hand; they're thrown when it stops, as hard as the shake.
  const shake = useShake({
    onStart: () => {
      setScore('');
      diceCanvas.current?.pickUp();
    },
    onRattle: (strength) => {
      if (sound) rattle(strength, dice.length);
    },
    onThrow: roll,
  });
  useHotkey('Space', () => roll());

  // New dice are put on the table, not thrown, so the score no longer applies.
  const changeDice = (newDice) => {
    setDice(newDice);
    setScore('');
  };

  const handleResult = (values, types) => {
    setScore(formatRoll(types, values));
    if (keepHistory && userRoll.current) {
      setHistory((entries) =>
        [{ id: (entries[0]?.id ?? 0) + 1, dice: types, values, time: Date.now() }, ...entries].slice(0, MAX_HISTORY),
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
          ref={diceCanvas}
          dice={dice}
          color={diceColor}
          onRoll={() => setScore('')}
          onHold={() => {
            userRoll.current = true;
            setScore('');
          }}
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
        dice={dice}
        onDiceChange={changeDice}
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

      <RollControls score={score} onRoll={() => roll()} shake={shake.status} onEnableShake={shake.enable} />
    </div>
  );
}
