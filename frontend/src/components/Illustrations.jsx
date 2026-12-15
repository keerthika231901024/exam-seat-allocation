/* Hand-built SVG illustrations – no external images required. */

export function AppLogo({ size = 120, light = false }) {
  const blue = light ? '#ffffff' : '#0b3a8f';
  const blue2 = light ? '#cfe0ff' : '#1d63d8';
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 160 120" aria-label="Application logo" role="img">
      <g fill="#fbbf24">
        <path d="M58 10l2.4 5 5.4.6-4 3.7 1.1 5.3L58 22l-4.8 2.6 1-5.3-4-3.7 5.4-.6z" />
        <path d="M80 2l3 6.2 6.8.8-5 4.6 1.4 6.6L80 17l-6.1 3.2 1.4-6.6-5-4.6 6.8-.8z" />
        <path d="M102 10l2.4 5 5.4.6-4 3.7 1.1 5.3-4.9-2.6-4.8 2.6 1-5.3-4-3.7 5.4-.6z" />
      </g>
      <path d="M80 28 38 45l42 17 42-17z" fill={blue} />
      <path d="M58 54v13c0 6 10 10 22 10s22-4 22-10V54l-22 9z" fill={blue} />
      <path d="M118 47v18" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
      <circle cx="118" cy="68" r="3.5" fill="#fbbf24" />
      <circle cx="66" cy="78" r="6" fill={blue2} />
      <circle cx="80" cy="74" r="7" fill={blue} />
      <circle cx="94" cy="78" r="6" fill={blue2} />
      <path d="M56 98c0-8 5-12 10-12s10 4 10 12zM68 96c0-9 6-14 12-14s12 5 12 14zM84 98c0-8 5-12 10-12s10 4 10 12z" fill={blue} opacity="0.9" />
      <path d="M14 70c18-6 40-4 66 14 26-18 48-20 66-14v34c-18-6-40-4-66 14-26-18-48-20-66-14z" fill="none" stroke={blue} strokeWidth="6" strokeLinejoin="round" />
      <path d="M24 80c16-4 34-2 56 12M136 80c-16-4-34-2-56 12" fill="none" stroke={blue2} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Minimal brand mark: a seating grid with one allocated seat. */
export function BrandMark({ size = 48 }) {
  const seats = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      seats.push(
        <rect key={`${r}-${c}`} x={13 + c * 9} y={13 + r * 9} width="6" height="6" rx="1.5"
          fill={r === 1 && c === 2 ? '#60a5fa' : 'rgba(255,255,255,0.88)'} />
      );
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" role="img" aria-label="Seat Allocation System">
      <rect width="52" height="52" rx="12" fill="#1d4ed8" />
      <rect x="0.5" y="0.5" width="51" height="51" rx="11.5" fill="none" stroke="rgba(255,255,255,0.18)" />
      {seats}
    </svg>
  );
}

export function CapIcon({ size = 26, color = '#fff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 12 4 24l28 12 28-12z" fill={color} />
      <path d="M16 31v10c0 4.5 7 8 16 8s16-3.5 16-8V31l-16 7z" fill={color} opacity=".85" />
      <path d="M56 26v13" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="41" r="3" fill="#fbbf24" />
    </svg>
  );
}

/** Full-screen educational campus background used on the login pages. */
export function CampusScene() {
  const windows = [];
  for (let f = 0; f < 4; f += 1)
    for (let i = 0; i < 14; i += 1)
      windows.push(<rect key={`${f}-${i}`} x={330 + i * 52} y={330 + f * 62} width="34" height="36" rx="3" fill="#7d8fa3" opacity=".85" />);
  const trees = [
    [70, 420, 120], [200, 460, 95], [1330, 430, 115], [1470, 400, 140], [1190, 480, 80], [300, 500, 70],
  ];
  return (
    <svg className="campus-scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5aa7e8" />
          <stop offset=".55" stopColor="#b9dcf7" />
          <stop offset="1" stopColor="#e8f4fd" />
        </linearGradient>
        <linearGradient id="path" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d8b9a4" />
          <stop offset="1" stopColor="#b98c73" />
        </linearGradient>
        <linearGradient id="bldg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2e6d6" />
          <stop offset="1" stopColor="#dccab3" />
        </linearGradient>
        <radialGradient id="tree" cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#5fa04a" />
          <stop offset="1" stopColor="#2f6b2a" />
        </radialGradient>
      </defs>
      <rect width="1600" height="1000" fill="url(#sky)" />
      <g fill="#fff" opacity=".8">
        <ellipse cx="260" cy="120" rx="120" ry="30" />
        <ellipse cx="330" cy="100" rx="80" ry="34" />
        <ellipse cx="1250" cy="90" rx="140" ry="32" />
        <ellipse cx="1340" cy="70" rx="90" ry="36" />
        <ellipse cx="820" cy="160" rx="90" ry="18" opacity=".6" />
      </g>
      {/* building */}
      <rect x="300" y="300" width="1000" height="300" fill="url(#bldg)" />
      <rect x="290" y="288" width="1020" height="18" fill="#c9b49b" />
      {[0, 1, 2, 3].map((f) => (
        <rect key={f} x="300" y={372 + f * 62} width="1000" height="8" fill="#cdb79c" />
      ))}
      {windows}
      <rect x="740" y="250" width="120" height="350" fill="#eadbc6" />
      <rect x="730" y="240" width="140" height="16" fill="#c9b49b" />
      <rect x="772" y="520" width="56" height="80" fill="#6b7b8d" />
      {/* lawn & hedges */}
      <rect x="0" y="590" width="1600" height="410" fill="#7fb35a" />
      <path d="M0 600h1600v40H0z" fill="#4f8a3a" />
      <path d="M620 1000 760 600h80l140 400z" fill="url(#path)" />
      <g stroke="#a67b62" strokeWidth="2" opacity=".5">
        {[650, 700, 760, 830, 910].map((y, i) => (
          <line key={y} x1={760 - (y - 600) * 0.35} y1={y} x2={840 + (y - 600) * 0.35} y2={y} strokeWidth={1 + i * 0.4} />
        ))}
      </g>
      {trees.map(([x, y, r]) => (
        <g key={x}>
          <rect x={x - 8} y={y + r * 0.6} width="16" height={r * 0.9} fill="#6b4a32" />
          <circle cx={x} cy={y} r={r} fill="url(#tree)" />
          <circle cx={x - r * 0.5} cy={y + r * 0.3} r={r * 0.6} fill="url(#tree)" />
          <circle cx={x + r * 0.5} cy={y + r * 0.25} r={r * 0.65} fill="url(#tree)" />
        </g>
      ))}
      <g fill="#3f7d34">
        <rect x="380" y="640" width="200" height="40" rx="20" />
        <rect x="1020" y="640" width="200" height="40" rx="20" />
      </g>
    </svg>
  );
}

/** Stack of books with graduation cap and diploma (login page decoration). */
export function BooksStack({ width = 340 }) {
  const books = [
    { y: 140, color: '#1f4fb3', label: 'EXAMINATION' },
    { y: 194, color: '#b3262e', label: 'KNOWLEDGE' },
    { y: 248, color: '#1d7a46', label: 'SUCCESS' },
  ];
  return (
    <svg width={width} viewBox="0 0 360 330" aria-hidden="true" className="books-stack">
      {books.map((b, i) => (
        <g key={b.label} transform={`translate(${i * 6} 0)`}>
          <rect x="8" y={b.y} width="300" height="52" rx="6" fill={b.color} />
          <rect x="8" y={b.y + 40} width="300" height="12" rx="3" fill="#000" opacity=".18" />
          <rect x="290" y={b.y + 4} width="14" height="44" fill="#f3e7c8" />
          <g stroke="#fbbf24" strokeWidth="2" opacity=".85">
            <line x1="262" y1={b.y + 12} x2="262" y2={b.y + 36} />
            <line x1="268" y1={b.y + 12} x2="268" y2={b.y + 36} />
            <line x1="274" y1={b.y + 12} x2="274" y2={b.y + 36} />
          </g>
          <text x="30" y={b.y + 33} fill="#fff" fontSize="22" fontWeight="700" fontFamily="Poppins, sans-serif" letterSpacing="1.5">
            {b.label}
          </text>
        </g>
      ))}
      {/* cap */}
      <path d="M150 40 20 92l130 46 130-46z" fill="#111827" />
      <path d="M80 110v26c0 14 32 22 70 22s70-8 70-22v-26l-70 25z" fill="#1f2937" />
      <path d="M150 92c30 6 60 14 82 26v62" stroke="#fbbf24" strokeWidth="4" fill="none" />
      <path d="M224 178l8 46 8-46z" fill="#f59e0b" />
      {/* diploma */}
      <g transform="translate(150 286) rotate(-14)">
        <rect x="0" y="0" width="170" height="34" rx="17" fill="#fdfdfd" stroke="#e5e7eb" />
        <ellipse cx="170" cy="17" rx="10" ry="17" fill="#f3f4f6" />
        <rect x="70" y="-2" width="16" height="38" fill="#dc2626" />
        <path d="M78 34l-14 24 14-8 14 8z" fill="#b91c1c" />
      </g>
    </svg>
  );
}

/** Green board with classroom seats – "Right Seat for a Brighter Future". */
export function SeatBoard() {
  const chairs = [];
  for (let r = 0; r < 2; r += 1)
    for (let c = 0; c < 5 - r; c += 1)
      chairs.push(
        <g key={`${r}-${c}`} transform={`translate(${28 + c * 34 + r * 17} ${78 + r * 30})`} stroke="#fff" strokeWidth="2.6" fill="none">
          <path d="M2 0h24v16H2z" />
          <path d="M0 16h28M4 16v12M24 16v12" />
        </g>,
      );
  return (
    <div className="seat-board" aria-hidden="true">
      <svg viewBox="0 0 230 150" width="100%">
        <rect x="40" y="12" width="150" height="44" rx="3" fill="none" stroke="#fff" strokeWidth="3" />
        {chairs}
      </svg>
      <p>
        Right Seat
        <br />
        for a Brighter
        <br />
        Future
      </p>
    </div>
  );
}

/** Banner graphic: an abstract exam-hall seating grid with a few allocated seats. */
export function WelcomeIllustration() {
  const cols = 12;
  const rows = 5;
  const lit = new Set(['0-9', '1-4', '1-10', '2-7', '3-2', '3-11', '4-6', '2-1']);
  const seats = [];
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const on = lit.has(`${r}-${c}`);
      seats.push(
        <rect
          key={`${r}-${c}`}
          x={c * 30 + (c >= 6 ? 14 : 0)}
          y={r * 30}
          width="20"
          height="20"
          rx="5"
          fill={on ? '#60a5fa' : '#ffffff'}
          opacity={on ? 0.95 : 0.06 + (c / cols) * 0.16}
        />,
      );
    }
  return (
    <svg className="welcome-illustration" viewBox="0 0 380 140" preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      {seats}
    </svg>
  );
}

/** Small empty-state graphic: a seat grid inside a soft tile. */
export function EmptyClassroom({ size = 140 }) {
  const s = size * 0.5;
  return (
    <svg width={s} height={s} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#eff4ff" />
      <rect x="18" y="14" width="28" height="4" rx="2" fill="#1d4ed8" opacity=".55" />
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <rect key={`${r}${c}`} x={18 + c * 10} y={24 + r * 9} width="7" height="6" rx="1.5" fill="#1d4ed8" opacity={r === 1 && c === 1 ? 0.9 : 0.22} />
        )),
      )}
    </svg>
  );
}
