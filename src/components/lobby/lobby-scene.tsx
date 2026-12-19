// Pixel-art backdrop for the home lobby: a shinobi village at dusk.
// Drawn on a 320x180 grid and scaled up with crisp edges, so it stays sharp at any size.

const W = 320;

const SKY: { y: number; color: string }[] = [
  { y: 0, color: "#140f33" },
  { y: 26, color: "#1f1748" },
  { y: 48, color: "#2d1f5e" },
  { y: 66, color: "#45297a" },
  { y: 80, color: "#6a3488" },
  { y: 92, color: "#9a4386" },
  { y: 102, color: "#cc5a78" },
  { y: 110, color: "#f08a5d" },
];

// Deterministic "random" so the server and client draw the same scene.
function rand(seed: number) {
  const x = Math.sin(seed * 999.13) * 43758.5453;
  return x - Math.floor(x);
}

const STARS = Array.from({ length: 46 }, (_, i) => ({
  x: Math.floor(rand(i + 1) * W),
  y: Math.floor(rand(i + 101) * 62),
  big: rand(i + 201) > 0.85,
  twinkle: rand(i + 301) > 0.7,
  delay: (rand(i + 401) * 2).toFixed(2),
}));

// Far mountain ridge, as a stepped skyline (x, height) pairs.
const RIDGE = [
  [0, 70], [18, 64], [30, 58], [44, 66], [60, 52], [74, 46], [86, 54], [100, 62], [116, 56],
  [130, 48], [142, 40], [152, 44], [164, 52], [180, 60], [196, 54], [210, 46], [222, 50],
  [236, 58], [252, 52], [268, 44], [282, 50], [298, 58], [320, 54],
];
const ridgePath =
  `M0 120 ` + RIDGE.map(([x, h]) => `L${x} ${120 - h} L${x + 8} ${120 - h}`).join(" ") + ` L${W} 120 Z`;

interface House {
  x: number;
  w: number;
  h: number;
  floors: number;
}
const HOUSES: House[] = [
  { x: 4, w: 30, h: 22, floors: 1 },
  { x: 38, w: 22, h: 34, floors: 2 },
  { x: 64, w: 34, h: 18, floors: 1 },
  { x: 104, w: 20, h: 40, floors: 3 },
  { x: 196, w: 22, h: 30, floors: 2 },
  { x: 222, w: 34, h: 20, floors: 1 },
  { x: 260, w: 20, h: 44, floors: 3 },
  { x: 284, w: 32, h: 24, floors: 1 },
];
const GROUND = 152;

function HouseShape({ x, w, h, floors }: House) {
  const top = GROUND - h;
  const windows: React.ReactNode[] = [];
  const floorH = Math.floor(h / floors);
  for (let f = 0; f < floors; f++) {
    for (let wx = x + 4; wx + 3 <= x + w - 3; wx += 7) {
      const lit = rand(x * 7 + f * 13 + wx) > 0.35;
      windows.push(
        <rect
          key={`${f}-${wx}`}
          x={wx}
          y={top + 6 + f * floorH}
          width={3}
          height={3}
          fill={lit ? "#ffc94d" : "#2a1f4a"}
        />,
      );
    }
  }
  return (
    <g>
      <rect x={x} y={top} width={w} height={h} fill="#1c1436" />
      {Array.from({ length: floors }, (_, f) => (
        <polygon
          key={f}
          points={`${x - 4},${top + f * floorH + 2} ${x + 3},${top + f * floorH - 4} ${x + w - 3},${top + f * floorH - 4} ${x + w + 4},${top + f * floorH + 2}`}
          fill="#2a1d4d"
        />
      ))}
      {windows}
    </g>
  );
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g fill="#f3b2c7" opacity={0.55} transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={6} y={0} width={10} height={3} />
      <rect x={2} y={3} width={22} height={3} />
      <rect x={0} y={6} width={30} height={3} />
      <rect x={4} y={9} width={20} height={2} fill="#c98aa6" />
    </g>
  );
}

export function LobbyScene() {
  return (
    // Fixed, so on phones the lobby content scrolls over a backdrop that stays put.
    <div aria-hidden className="fixed inset-0 overflow-hidden">
      <svg
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMax slice"
        shapeRendering="crispEdges"
        className="h-full w-full"
      >
        <defs>
          {SKY.slice(1).map((band, i) => (
            <pattern key={i} id={`dither-${i}`} width={2} height={2} patternUnits="userSpaceOnUse">
              <rect x={0} y={0} width={1} height={1} fill={band.color} />
              <rect x={1} y={1} width={1} height={1} fill={band.color} />
            </pattern>
          ))}
        </defs>

        {/* Sky bands with a dithered seam between each pair */}
        {SKY.map((band, i) => (
          <rect key={band.y} x={0} y={band.y} width={W} height={(SKY[i + 1]?.y ?? 180) - band.y} fill={band.color} />
        ))}
        {SKY.slice(1).map((band, i) => (
          <rect key={band.y} x={0} y={band.y - 2} width={W} height={2} fill={`url(#dither-${i})`} />
        ))}

        {/* Stars */}
        {STARS.map((s, i) => (
          <rect
            key={i}
            x={s.x}
            y={s.y}
            width={s.big ? 2 : 1}
            height={s.big ? 2 : 1}
            fill="#ece8ff"
            className={s.twinkle ? "anim-twinkle" : undefined}
            style={s.twinkle ? { animationDelay: `${s.delay}s` } : undefined}
          />
        ))}

        {/* Moon */}
        <circle cx={212} cy={40} r={13} fill="#ffe7b0" />
        <circle cx={212} cy={40} r={17} fill="#ffe7b0" opacity={0.12} />
        <rect x={206} y={35} width={4} height={3} fill="#f2cf8a" />
        <rect x={216} y={44} width={5} height={3} fill="#f2cf8a" />

        {/* Drifting clouds */}
        <g className="anim-cloud-slow">
          <Cloud x={30} y={40} s={1} />
          <Cloud x={190} y={58} s={0.8} />
        </g>
        <g className="anim-cloud-fast">
          <Cloud x={110} y={24} s={0.7} />
          <Cloud x={290} y={70} s={1.1} />
        </g>

        {/* Mountains */}
        <path d={ridgePath} fill="#3a2263" />
        <path
          d={`M0 128 L0 104 L20 98 L40 104 L64 92 L90 100 L120 94 L140 102 L170 96 L200 104 L230 92 L260 98 L290 90 L320 100 L320 128 Z`}
          fill="#2b1a4e"
        />

        {/* Village */}
        {HOUSES.map((h) => (
          <HouseShape key={h.x} {...h} />
        ))}

        {/* Gate behind the hero */}
        <g fill="#7a1f33">
          <rect x={136} y={98} width={48} height={5} />
          <rect x={132} y={94} width={56} height={4} fill="#9b2a40" />
          <rect x={142} y={103} width={4} height={49} />
          <rect x={174} y={103} width={4} height={49} />
          <rect x={140} y={110} width={40} height={3} />
        </g>

        {/* Ground */}
        <rect x={0} y={GROUND} width={W} height={180 - GROUND} fill="#1a2a2a" />
        <rect x={0} y={GROUND} width={W} height={2} fill="#2f4a3a" />
        <rect x={0} y={GROUND + 10} width={W} height={180 - GROUND - 10} fill="#141f22" />
        <polygon points={`140,${GROUND} 180,${GROUND} 220,180 100,180`} fill="#3a3046" />
        <polygon points={`146,${GROUND} 174,${GROUND} 200,180 120,180`} fill="#463a55" />

        {/* Lanterns */}
        {[20, 92, 228, 300].map((x) => (
          <g key={x}>
            <rect x={x} y={GROUND - 14} width={1} height={14} fill="#0b0a14" />
            <rect x={x - 2} y={GROUND - 19} width={5} height={6} fill="#e0344b" />
            <rect x={x - 1} y={GROUND - 18} width={3} height={4} fill="#ff8a5c" />
          </g>
        ))}
      </svg>

      {/* Darken top and bottom so the HUD stays readable */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#0b0a14cc_0%,transparent_22%,transparent_70%,#0b0a14dd_100%)]" />
    </div>
  );
}
