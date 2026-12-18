export default function RollControls({ score, onRoll, shake, onEnableShake }) {
  return (
    <div className="ui-controls">
      <div className="score">
        Score: <span>{score}</span>
      </div>
      <button onClick={onRoll}>Throw the dice</button>
      {shake === 'on' && <div className="shake-hint">or shake your device</div>}
      {shake === 'prompt' && (
        <button className="shake-enable" onClick={onEnableShake}>
          Enable shake to roll
        </button>
      )}
    </div>
  );
}
