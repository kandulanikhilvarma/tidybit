import { STARS } from '../game/stars';

export function StarShape({ earned, label }: { earned: boolean; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" data-earned={earned} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <path d="M12 2.8 14.8 8.7 21.2 9.5 16.5 13.9 17.7 20.3 12 17.2 6.3 20.3 7.5 13.9 2.8 9.5 9.2 8.7Z" />
    </svg>
  );
}

/** All the stars of a chore in a row. */
export function Stars({ earned }: { earned: number }) {
  return (
    <span className="earned" role="img" aria-label={`${earned} of 3 stars`}>
      {STARS.map((star, i) => <StarShape key={star} earned={i < earned} />)}
    </span>
  );
}
