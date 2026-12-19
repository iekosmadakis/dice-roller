import { useEffect, useEffectEvent, useImperativeHandle, useRef } from 'react';
import { DICE_COLORS } from '../dice/colors';
import { DiceWorld } from '../dice/DiceWorld';

export default function DiceCanvas({ ref, dice, color, onRoll, onHold, onResult, onImpact }) {
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const handleRoll = useEffectEvent(() => onRoll());
  const handleHold = useEffectEvent(() => onHold());
  const handleResult = useEffectEvent((values, types) => onResult(values, types));
  const handleImpact = useEffectEvent((speed, surface, delay) => onImpact?.(speed, surface, delay));

  useEffect(() => {
    const world = new DiceWorld(canvasRef.current, {
      onRoll: () => handleRoll(),
      onHold: () => handleHold(),
      onResult: (values, types) => handleResult(values, types),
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

  const diceKey = dice.join(' ');
  useEffect(() => {
    worldRef.current.setDice(diceKey.split(' '));
  }, [diceKey]);

  // The dice are thrown as the page opens.
  useEffect(() => {
    worldRef.current.roll();
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      roll: (strength) => worldRef.current?.roll(strength),
      pickUp: () => worldRef.current?.pickUp(),
    }),
    [],
  );

  return <canvas ref={canvasRef} aria-hidden="true" />;
}
