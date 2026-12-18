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
  darkTheme,
  onDarkThemeChange,
  keepHistory,
  onKeepHistoryChange,
  history,
}) {
  return (
    <>
      <button className="panel-toggle" onClick={onToggle} title={open ? 'Hide Settings' : 'Show Settings'}>
        <div className={`hamburger ${open ? 'active' : ''}`}>
          <span />
          <span />
          <span />
        </div>
      </button>

      {open && (
        <div className="dice-selector">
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
          <Toggle label="Dark Theme" checked={darkTheme} onChange={onDarkThemeChange} />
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
        </div>
      )}
    </>
  );
}
