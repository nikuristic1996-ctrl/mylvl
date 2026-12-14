/** CP – Coach Peki brand mark (cat head on a mint badge), taken from the Stitch reference header. */
export function CpLogo({ size = 32 }: { size?: number }) {
  return (
    <span className="cp-logo" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
        <path d="M5 9L7 4L10.5 7H13.5L17 4L19 9C20 10.8 20 14.5 18 17C16.3 19 14 20 12 20C10 20 7.7 19 6 17C4 14.5 4 10.8 5 9Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="9.5" cy="12.5" r="1.2" fill="currentColor" />
        <circle cx="14.5" cy="12.5" r="1.2" fill="currentColor" />
        <path d="M10.5 15.5C11.2 16.2 12.8 16.2 13.5 15.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Paw icon for the central CP navigation entry. */
export function PawIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <ellipse cx="6" cy="10" rx="2.2" ry="2.8" />
      <ellipse cx="10" cy="6" rx="2.2" ry="2.9" />
      <ellipse cx="14.5" cy="6" rx="2.2" ry="2.9" />
      <ellipse cx="18.4" cy="10" rx="2.2" ry="2.8" />
      <path d="M12.2 11.2c-2.9 0-6.2 3.6-6.2 6.2 0 1.8 1.4 2.8 3 2.8 1.3 0 2.1-.6 3.2-.6s1.9.6 3.2.6c1.6 0 3-1 3-2.8 0-2.6-3.3-6.2-6.2-6.2Z" />
    </svg>
  );
}
