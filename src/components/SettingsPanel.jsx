import { DICE_COLORS } from '../dice/colors';
import { DIE_TYPES, MAX_DICE } from '../dice/shapes';
import RollHistory from './RollHistory';

const COUNTS = Array.from({ length: MAX_DICE }, (_, i) => i + 1);

function Toggle({ label, checked, onChange }) {
  return (
    <div className="theme-control">
      <label className="theme-toggle">
        <span>{label}</span>
        <span className="switch">
          <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
          <span className="slider" />
        </span>
      </label>
    </div>
  );
}

export default function SettingsPanel({
  open,
  onToggle,
  diceCount,
  onDiceCountChange,
  diceType,
  onDiceTypeChange,
  diceColor,
  onDiceColorChange,
  theme,
  onThemeChange,
  sound,
  onSoundChange,
  keepHistory,
  onKeepHistoryChange,
  history,
  onClearHistory,
}) {
  return (
    <>
      <button className="panel-toggle" onClick={onToggle} aria-label="Settings" aria-expanded={open} aria-controls="settings">
        <span className={`hamburger ${open ? 'active' : ''}`} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </button>

      <section id="settings" className="dice-selector" aria-label="Settings" hidden={!open}>
        <div className="selector-row">
          <span className="selector-label">Dice:</span>
          <select aria-label="Number of dice" value={diceCount} onChange={(e) => onDiceCountChange(Number(e.target.value))}>
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select aria-label="Type of dice" value={diceType} onChange={(e) => onDiceTypeChange(e.target.value)}>
            {DIE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
        <div className="selector-row" role="radiogroup" aria-labelledby="color-label">
          <span id="color-label" className="selector-label">
            Color:
          </span>
          <span className="swatches">
            {Object.entries(DICE_COLORS).map(([name, { label, body }]) => (
              <label key={name} className="swatch" title={label}>
                <input type="radio" name="dice-color" aria-label={label} checked={diceColor === name} onChange={() => onDiceColorChange(name)} />
                <span style={{ background: body }} />
              </label>
            ))}
          </span>
        </div>
        <div className="selector-row">
          <label htmlFor="theme" className="selector-label">
            Theme:
          </label>
          <select id="theme" value={theme} onChange={(e) => onThemeChange(e.target.value)}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <Toggle label={'vibrate' in navigator ? 'Sound & vibration' : 'Sound'} checked={sound} onChange={onSoundChange} />
        <Toggle label="Keep History" checked={keepHistory} onChange={onKeepHistoryChange} />
        {keepHistory && <RollHistory entries={history} onClear={onClearHistory} />}
      </section>
    </>
  );
}
