import { useEffect, useEffectEvent, useImperativeHandle, useRef } from 'react';
import { DICE_COLORS } from '../dice/colors';
import { DiceWorld } from '../dice/DiceWorld';

export default function DiceCanvas({ ref, type, count, color, onRoll, onResult, onImpact }) {
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const handleRoll = useEffectEvent(() => onRoll());
  const handleResult = useEffectEvent((values) => onResult(values));
  const handleImpact = useEffectEvent((speed, surface, delay) => onImpact?.(speed, surface, delay));

  useEffect(() => {
    const world = new DiceWorld(canvasRef.current, {
      onRoll: () => handleRoll(),
      onResult: (values) => handleResult(values),
      onImpact: (speed, surface, delay) => handleImpact(speed, surface, delay),
    });
    worldRef.current = world;
    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    worldRef.current.setColor(DICE_COLORS[color]);
  }, [color]);

  useEffect(() => {
    worldRef.current.setDice(type, count);
    worldRef.current.roll();
  }, [type, count]);

  useImperativeHandle(ref, () => ({ roll: () => worldRef.current?.roll() }), []);

  return <canvas ref={canvasRef} aria-hidden="true" />;
}
