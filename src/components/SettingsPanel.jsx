import { DICE_COLORS } from '../dice/colors';
import { DIE_TYPES, MAX_DICE } from '../dice/shapes';
import { addDie, removeDie } from '../rolls';
import RollHistory from './RollHistory';

// How many dice of each type: one more or fewer at a time, from 1 to MAX_DICE in all.
function DicePicker({ dice, onChange }) {
  return (
    <div className="settings-row" role="group" aria-labelledby="dice-label">
      <span className="settings-label dice-label">
        <span id="dice-label">Dice:</span>
        <span className="dice-total">
          {dice.length} of {MAX_DICE}
        </span>
      </span>
      <div className="dice-picker">
        {DIE_TYPES.map((type) => {
          const count = dice.filter((t) => t === type).length;
          return (
            <div key={type} className="dice-stepper">
              <span className="dice-type">{type}</span>
              <button
                type="button"
                aria-label={`Remove a ${type}`}
                disabled={count === 0 || dice.length === 1}
                onClick={() => onChange(removeDie(dice, type))}
              >
                −
              </button>
              <span className={count ? 'dice-count' : 'dice-count none'}>{count}</span>
              <button type="button" aria-label={`Add a ${type}`} disabled={dice.length === MAX_DICE} onClick={() => onChange(addDie(dice, type))}>
                +
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <span className="switch">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="slider" />
      </span>
    </label>
  );
}

export default function SettingsPanel({
  open,
  onToggle,
  dice,
  onDiceChange,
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

      <section id="settings" className="settings" aria-label="Settings" hidden={!open}>
        <DicePicker dice={dice} onChange={onDiceChange} />
        <div className="settings-row" role="radiogroup" aria-labelledby="color-label">
          <span id="color-label" className="settings-label">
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
        <div className="settings-row">
          <label htmlFor="theme" className="settings-label">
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
