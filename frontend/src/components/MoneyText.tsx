import { animate, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { formatINR } from '../lib/format';
import type { Paise, RoundingMode } from '../lib/types';

interface MoneyTextProps {
  paise: Paise;
  mode?: RoundingMode;
  className?: string;
  /** "countUp": from 0 on first show (600ms). "follow": tween from the previous value when it changes. */
  animateFrom?: 'none' | 'countUp' | 'follow';
}

/** A ₹ amount, always in JetBrains Mono with tabular numbers. */
export function MoneyText({ paise, mode = 'paise', className = '', animateFrom = 'none' }: MoneyTextProps) {
  const reduce = useReducedMotion();
  const animated = animateFrom !== 'none' && !reduce;
  const [shown, setShown] = useState(animated && animateFrom === 'countUp' ? 0 : paise);
  const prev = useRef(shown);

  useEffect(() => {
    if (!animated) {
      setShown(paise);
      return;
    }
    const controls = animate(prev.current, paise, {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
      onComplete: () => setShown(paise),
    });
    prev.current = paise;
    return () => controls.stop();
  }, [paise, animated]);

  return (
    <span className={`num ${className}`}>
      <span aria-hidden={animated}>{formatINR(shown, mode)}</span>
      {animated && <span className="sr-only">{formatINR(paise, mode)}</span>}
    </span>
  );
}
