export default function RollControls({ score, onRoll }) {
  return (
    <div className="ui-controls">
      <div className="score">
        Score: <span>{score}</span>
      </div>
      <button onClick={onRoll}>Throw the dice</button>
      <div className="shake-hint">
        or
        <br />
        Shake your device to roll
      </div>
    </div>
  );
}
