import { useEffect, useRef } from 'react';

const EYES = [80, 420] as const;

/** Drawn from scratch as heavy strokes. The two dots on the i's are Bit's eyes. */
export function Wordmark() {
  const eyes = useRef<SVGGElement>(null);

  useEffect(() => {
    const look = (event: PointerEvent) => {
      const x = (event.clientX / window.innerWidth - 0.5) * 12;
      const y = (event.clientY / window.innerHeight - 0.5) * 8;
      eyes.current?.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    };
    window.addEventListener('pointermove', look);
    return () => window.removeEventListener('pointermove', look);
  }, []);

  return (
    <svg className="wordmark" viewBox="0 0 520 188" role="img" aria-label="tidybit">
      <g fill="none" stroke="currentColor" strokeWidth={30}>
        <path d="M29 18V95q0 30 30 30h5M0 65h64" />
        <path d="M95 50v90" />
        <path d="M195 0v140M195 95a30 30 0 1 1-60 0a30 30 0 1 1 60 0" />
        <path d="M235 50v45a30 30 0 0 0 60 0V50M295 90v53q0 30-30 30h-30" />
        <path d="M335 0v140M335 95a30 30 0 1 0 60 0a30 30 0 1 0-60 0" />
        <path d="M435 50v90" />
        <path d="M485 18V95q0 30 30 30h5M456 65h64" />
      </g>
      <g ref={eyes} fill="currentColor">
        {EYES.map((x) => (
          <rect key={x} className="eye" x={x} y={6} width={30} height={30} rx={3} />
        ))}
      </g>
    </svg>
  );
}
