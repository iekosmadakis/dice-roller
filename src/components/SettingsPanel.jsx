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
  theme,
  onThemeChange,
  keepHistory,
  onKeepHistoryChange,
  history,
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
          <label htmlFor="dice-number">Number of dice:</label>
          <select id="dice-number" value={diceCount} onChange={(e) => onDiceCountChange(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="selector-row">
          <label htmlFor="theme">Theme:</label>
          <select id="theme" value={theme} onChange={(e) => onThemeChange(e.target.value)}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <Toggle label="Keep History" checked={keepHistory} onChange={onKeepHistoryChange} />
        {keepHistory && (
          <div className="history-container">
            <h3>Roll History</h3>
            {history.length > 0 ? (
              <ul className="history-list">
                {history.map((entry, index) => (
                  <li key={index} className="history-item">
                    <span className="history-result">{entry.result}</span>
                    <span className="history-timestamp">{entry.timestamp}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-history">No rolls yet.</p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
