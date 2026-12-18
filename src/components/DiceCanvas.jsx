import { useEffect, useEffectEvent, useImperativeHandle, useRef } from 'react';
import { DiceWorld } from '../dice/DiceWorld';

export default function DiceCanvas({ ref, diceCount, onRoll, onResult }) {
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const handleRoll = useEffectEvent(() => onRoll());
  const handleResult = useEffectEvent((values) => onResult(values));

  useEffect(() => {
    const world = new DiceWorld(canvasRef.current, {
      onRoll: () => handleRoll(),
      onResult: (values) => handleResult(values),
    });
    worldRef.current = world;
    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    worldRef.current.setDiceCount(diceCount);
    worldRef.current.roll();
  }, [diceCount]);

  useImperativeHandle(ref, () => ({ roll: () => worldRef.current?.roll() }), []);

  return <canvas ref={canvasRef} aria-hidden="true" />;
}
