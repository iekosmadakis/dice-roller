import { formatDice, formatRoll, formatValues, sum } from '../rolls';

// Time for today's rolls, date for older ones.
function formatTime(time, today) {
  const date = new Date(time);
  return date.toDateString() === today
    ? date.toLocaleTimeString(undefined, { hour12: false })
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function RollHistory({ entries, onClear }) {
  const totals = entries.map((entry) => sum(entry.values));
  const today = new Date().toDateString();

  return (
    <div className="history-container">
      <div className="history-header">
        <h2>Roll History</h2>
        {entries.length > 0 && (
          <button className="history-clear" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      {entries.length > 0 ? (
        <>
          <p className="history-stats">
            {entries.length} {entries.length === 1 ? 'roll' : 'rolls'} · average {(sum(totals) / totals.length).toFixed(1)}{' '}
            · highest {Math.max(...totals)}
          </p>
          <ul className="history-list">
            {entries.map((entry) => {
              // Rolls saved before dice could be mixed have one type for all.
              const dice = entry.dice ?? entry.values.map(() => entry.type);
              return (
                <li key={entry.id} className="history-item">
                  <span className="history-result">
                    {new Set(dice).size > 1 ? (
                      formatRoll(dice, entry.values)
                    ) : (
                      <>
                        <span className="history-dice">{formatDice(dice)}</span> {formatValues(entry.values)}
                      </>
                    )}
                  </span>
                  <time className="history-timestamp" dateTime={new Date(entry.time).toISOString()}>
                    {formatTime(entry.time, today)}
                  </time>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="empty-history">No rolls yet.</p>
      )}
    </div>
  );
}
