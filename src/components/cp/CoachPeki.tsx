/**
 * Coach Peki, a brown tabby cat (provisional vector illustration, Phase 8.2). The final character design,
 * outfits, emotions and animations follow in a later phase; this drawing only needs to be recognisable
 * and run without external images. The idle animation respects prefers-reduced-motion (see cp.css).
 */
export function CoachPeki({ size = 120, label, bubble }: { size?: number; label?: string; bubble?: string }) {
  return (
    <figure className="cp-peki" style={{ width: size }}>
      {bubble && <figcaption className="cp-peki-bubble">{bubble}</figcaption>}
      <svg className="cp-peki-art" width={size} height={size} viewBox="0 0 120 120" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <ellipse cx="60" cy="112" rx="30" ry="5" fill="#0b0f1b" opacity=".7" />
        {/* tail */}
        <path d="M86 96c14-2 22-14 16-26-3-6-9-6-9 0 0 5 5 7 2 14-2 5-7 7-11 7" fill="#b9733f" stroke="#5a3418" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M100 78l4 2M98 86l5 0" stroke="#5a3418" strokeWidth="2.5" strokeLinecap="round" />
        {/* body */}
        <path d="M38 76c0-12 10-20 22-20s22 8 22 20v18c0 8-6 14-14 14H52c-8 0-14-6-14-14V76Z" fill="#c98448" stroke="#5a3418" strokeWidth="2.5" />
        <path d="M50 70c0 14 4 30 10 30s10-16 10-30c-3-2-6-3-10-3s-7 1-10 3Z" fill="#f3dcc1" />
        <path d="M40 82l7 1M39 90l7 0M80 82l-7 1M81 90l-7 0" stroke="#5a3418" strokeWidth="2.5" strokeLinecap="round" />
        {/* sweatband shirt */}
        <path d="M40 74c6 4 13 6 20 6s14-2 20-6" stroke="#4ee5b2" strokeWidth="5" strokeLinecap="round" fill="none" />
        {/* paws */}
        <ellipse cx="50" cy="106" rx="8" ry="5" fill="#f3dcc1" stroke="#5a3418" strokeWidth="2.5" />
        <ellipse cx="70" cy="106" rx="8" ry="5" fill="#f3dcc1" stroke="#5a3418" strokeWidth="2.5" />
        <path d="M84 70c8-6 12-14 10-22" stroke="#5a3418" strokeWidth="9" strokeLinecap="round" fill="none" />
        <path d="M84 70c8-6 12-14 10-22" stroke="#c98448" strokeWidth="5" strokeLinecap="round" fill="none" />
        <circle cx="94" cy="45" r="5.5" fill="#f3dcc1" stroke="#5a3418" strokeWidth="2.5" />
        {/* head */}
        <path d="M30 32l6-20 16 12h16l16-12 6 20c4 8 4 18-2 26-6 7-15 11-26 11s-20-4-26-11c-6-8-6-18-6-26Z" fill="#c98448" stroke="#5a3418" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M37 16l4 12M83 16l-4 12" stroke="#f0a9a0" strokeWidth="3" strokeLinecap="round" />
        <path d="M54 26l2 8M60 24v9M66 26l-2 8" stroke="#5a3418" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M32 30c10-2 46-2 56 0" stroke="#4ee5b2" strokeWidth="5" strokeLinecap="round" />
        <path d="M44 50c4 10 28 10 32 0-4-6-28-6-32 0Z" fill="#f3dcc1" />
        <ellipse cx="47" cy="42" rx="4" ry="5" fill="#1f2a1c" />
        <ellipse cx="73" cy="42" rx="4" ry="5" fill="#1f2a1c" />
        <circle cx="48.4" cy="40.4" r="1.4" fill="#fff" />
        <circle cx="74.4" cy="40.4" r="1.4" fill="#fff" />
        <path d="M57 49h6l-3 3Z" fill="#e0776b" />
        <path d="M60 52c-1 3-4 4-6 3M60 52c1 3 4 4 6 3" stroke="#5a3418" strokeWidth="2" strokeLinecap="round" fill="none" />
        <path d="M30 48l-9-2M30 53l-9 2M90 48l9-2M90 53l9 2" stroke="#5a3418" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </figure>
  );
}
