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
      <p className="roll-hint">
        or flick the dice
        {shake === 'on' && ', or shake your device'}
        {shake === 'off' && hasKeyboard && ', or press Space'}
      </p>
      {shake === 'prompt' && (
        <button className="shake-enable" onClick={onEnableShake}>
          Enable shake to roll
        </button>
      )}
    </main>
  );
}
