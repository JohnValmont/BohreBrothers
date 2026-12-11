// Illustrated side-view renders, tinted with the chosen paint colour.
// Used when a model has no photos uploaded yet, so the catalogue never shows broken images.

type Kind = "SCOOTER" | "MOTORCYCLE" | "LOW_SPEED" | "CARGO" | "THREE_WHEELER";

function shade(hex: string, amt: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + amt));
  const b = Math.min(255, Math.max(0, (n & 255) + amt));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

function Wheel({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#1c1f1e" />
      <circle cx={cx} cy={cy} r={r * 0.62} fill="#3a3f3d" />
      <circle cx={cx} cy={cy} r={r * 0.5} fill="#c9cdc9" />
      {[0, 72, 144, 216, 288].map((a) => (
        <rect key={a} x={cx - 2} y={cy - r * 0.48} width="4" height={r * 0.48} rx="2" fill="#8d938f" transform={`rotate(${a} ${cx} ${cy})`} />
      ))}
      <circle cx={cx} cy={cy} r={r * 0.14} fill="#5c625f" />
    </g>
  );
}

export function VehicleArt({ color = "#0b4f3c", kind = "SCOOTER", className, title }: { color?: string; kind?: Kind; className?: string; title?: string }) {
  const dark = shade(color, -45);
  const light = shade(color, 40);
  const id = `g${color.replace("#", "")}${kind}`;
  if (kind === "MOTORCYCLE") {
    return (
      <svg viewBox="0 0 480 300" className={className} role="img" aria-label={title ?? "Electric motorcycle illustration"}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={color} /></linearGradient>
        </defs>
        <ellipse cx="240" cy="272" rx="200" ry="10" fill="#000" opacity=".12" />
        <Wheel cx={110} cy={220} r={52} />
        <Wheel cx={370} cy={220} r={52} />
        <path d="M110 220 L190 160 L300 150 L370 220" stroke="#2b302e" strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M175 120 Q240 92 318 110 L332 150 L200 168 Z" fill={`url(#${id})`} />
        <rect x="196" y="150" width="90" height="46" rx="10" fill="#2b302e" />
        <rect x="206" y="160" width="70" height="26" rx="5" fill="#c4ec4c" opacity=".85" />
        <path d="M120 112 Q150 96 190 104 L200 122 L150 128 Z" fill="#202423" />
        <path d="M318 110 L352 72 L366 76" stroke="#2b302e" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path d="M336 120 L370 220" stroke="#4a504d" strokeWidth="9" strokeLinecap="round" />
        <circle cx="364" cy="104" r="10" fill="#fff7d6" stroke={dark} strokeWidth="4" />
        <path d="M110 220 L72 170 L120 150" stroke="#2b302e" strokeWidth="8" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  const cargo = kind === "CARGO";
  return (
    <svg viewBox="0 0 480 300" className={className} role="img" aria-label={title ?? "Electric scooter illustration"}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={color} /></linearGradient>
      </defs>
      <ellipse cx="240" cy="272" rx="196" ry="10" fill="#000" opacity=".12" />
      <Wheel cx={112} cy={226} r={44} />
      <Wheel cx={366} cy={226} r={44} />
      {/* floorboard + battery */}
      <path d="M168 210 L300 210 Q312 210 316 200 L322 186 L168 186 Z" fill="#2b302e" />
      <rect x="182" y="190" width="104" height="14" rx="4" fill="#c4ec4c" opacity=".8" />
      {/* rear body */}
      <path d="M64 196 Q60 140 120 128 L262 120 Q300 118 318 150 L322 186 L168 186 Q150 186 146 204 L92 210 Q66 210 64 196 Z" fill={`url(#${id})`} />
      <path d="M86 168 Q140 150 250 146" stroke={dark} strokeWidth="3" fill="none" opacity=".5" />
      {/* seat */}
      <path d="M96 128 Q100 108 140 106 L246 104 Q264 104 262 120 L120 128 Z" fill="#1f2322" />
      {cargo && <rect x="62" y="60" width="96" height="62" rx="6" fill={dark} stroke="#1f2322" strokeWidth="3" />}
      {/* front apron + stem */}
      <path d="M318 150 Q334 96 352 70 L374 74 Q356 120 350 196 Q346 214 330 214 L316 214 Z" fill={`url(#${id})`} />
      <path d="M362 72 L392 58" stroke="#2b302e" strokeWidth="8" strokeLinecap="round" />
      <path d="M352 76 L328 68" stroke="#2b302e" strokeWidth="6" strokeLinecap="round" />
      <path d="M352 120 L366 226" stroke="#4a504d" strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="368" cy="92" rx="9" ry="13" fill="#fff7d6" stroke={dark} strokeWidth="3" />
      <path d="M330 180 Q350 176 384 186 L388 196 Q356 192 332 196 Z" fill={dark} />
      <path d="M70 186 L58 184" stroke="#e2702a" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}
