export function StarShape({ earned, label }: { earned: boolean; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" data-earned={earned} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <path d="M12 2.8 14.8 8.7 21.2 9.5 16.5 13.9 17.7 20.3 12 17.2 6.3 20.3 7.5 13.9 2.8 9.5 9.2 8.7Z" />
    </svg>
  );
}
