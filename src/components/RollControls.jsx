const hasKeyboard = matchMedia('(hover: hover) and (pointer: fine)').matches;

export default function RollControls({ score, onRoll, shake, onEnableShake }) {
  return (
    <main className="ui-controls">
      <div className="score">
        Score: <span>{score}</span>
      </div>
      <p className="visually-hidden" role="status">
        {score && `Rolled ${score}`}
      </p>
      <button onClick={onRoll}>Throw the dice</button>
      {shake === 'on' && <p className="roll-hint">or shake your device</p>}
      {shake === 'prompt' && (
        <button className="shake-enable" onClick={onEnableShake}>
          Enable shake to roll
        </button>
      )}
      {shake === 'off' && hasKeyboard && <p className="roll-hint">or press Space</p>}
    </main>
  );
}
