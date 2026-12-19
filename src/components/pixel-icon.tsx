// Tiny pixel-art icons drawn from text grids: one character = one pixel, "." = empty.

const PALETTE: Record<string, string> = {
  k: "#0b0a14", // outline
  w: "#ece8ff",
  g: "#9b93c9", // grey
  y: "#ffc94d", // gold
  o: "#f08a3c", // orange
  r: "#e0344b", // red
  b: "#5ee7ff", // cyan
  u: "#3b82f6", // blue
  p: "#b388ff", // purple
  n: "#4ade80", // green
  m: "#8a5a3c", // brown
};

const ICONS = {
  star: [
    ".....kk.....",
    "....kyyk....",
    "....kyyk....",
    "kkkkkyyykkkk",
    "kyyyyyywyyyk",
    ".kyyyyyyyyk.",
    "..kyyyyyyk..",
    "..kyyyyyyk..",
    ".kyyyykyyyk.",
    ".kyyk..kyyk.",
    "kyyk....kyyk",
    "kkk......kkk",
  ],
  cards: [
    "...kkkkkkkk.",
    "...kppppppk.",
    ".kkkkkkkkppk",
    ".kbbbbbbkppk",
    ".kbwwwwbkppk",
    ".kbwyywbkppk",
    ".kbwyywbkppk",
    ".kbwwwwbkppk",
    ".kbbbbbbkkkk",
    ".kbbbbbbk...",
    ".kkkkkkkk...",
    "............",
  ],
  sword: [
    ".........kkk",
    "........kwwk",
    ".......kwwk.",
    "......kwwk..",
    ".....kwwk...",
    ".kk.kwwk....",
    ".kykkwk.....",
    "..kyyk......",
    "..kmkyk.....",
    ".kmk.kyk....",
    "kmk...kk....",
    "kk..........",
  ],
  gift: [
    "..kk....kk..",
    ".krrk..krrk.",
    "..krrkkrrk..",
    "kkkkkkkkkkkk",
    "kyyyyrryyyyk",
    "kkkkkkkkkkkk",
    ".kyyyrryyyk.",
    ".kyyyrryyyk.",
    ".kyyyrryyyk.",
    ".kyyyrryyyk.",
    ".kkkkkkkkkk.",
    "............",
  ],
  bag: [
    "....kkkk....",
    "...kk..kk...",
    "...k....k...",
    ".kkkkkkkkkk.",
    ".knnnnnnnnk.",
    "knnnnyynnnnk",
    "knnnyykynnnk",
    "knnnnyynnnnk",
    "knnnkyyynnnk",
    "knnnnyynnnnk",
    ".kkkkkkkkkk.",
    "............",
  ],
  mail: [
    "............",
    "............",
    "kkkkkkkkkkkk",
    "kwwwwwwwwwwk",
    "kkwwwwwwwwkk",
    "kgkkwwwwkkgk",
    "kggwkkkkwggk",
    "kgggwwwwgggk",
    "kggggggggggk",
    "kkkkkkkkkkkk",
    "............",
    "............",
  ],
  calendar: [
    "..kk....kk..",
    "kkkkkkkkkkkk",
    "krrrrrrrrrrk",
    "krrrrrrrrrrk",
    "kkkkkkkkkkkk",
    "kwwwwwwwwwwk",
    "kwwwkkkwwwwk",
    "kwwwwwkwwwwk",
    "kwwwwkwwwwwk",
    "kwwwwkwwwwwk",
    "kkkkkkkkkkkk",
    "............",
  ],
  gear: [
    ".....kk.....",
    "..kk.kgk.kk.",
    "..kgkkggkgk.",
    "...kggggk...",
    "kkkggkkggkkk",
    "kgggk..kgggk",
    "kgggk..kgggk",
    "kkkggkkggkkk",
    "...kggggk...",
    "..kgkggkkgk.",
    "..kk.kgk.kk.",
    ".....kk.....",
  ],
  scroll: [
    ".kkkkkkkkkk.",
    "kwkwwwwwwwkk",
    "kwkwwwwwwwk.",
    ".kkwkkkkwwk.",
    "..kwwwwwwwk.",
    "..kwkkkkkwk.",
    "..kwwwwwwwk.",
    "..kwkkkwwwk.",
    "..kwwwwwwwk.",
    ".kkkkkkkkkkk",
    "kwkwwwwwwwwk",
    ".kkkkkkkkkk.",
  ],
  speaker: [
    "............",
    "......kk....",
    ".....kwk..k.",
    "....kwwk...k",
    "kkkkwwwk.k.k",
    "kwwwwwwk.k.k",
    "kwwwwwwk.k.k",
    "kkkkwwwk.k.k",
    "....kwwk...k",
    ".....kwk..k.",
    "......kk....",
    "............",
  ],
} as const;

export type IconName = keyof typeof ICONS;

export function PixelIcon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  const rows = ICONS[name];
  const rects: React.ReactNode[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = PALETTE[row[x]];
      if (color) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={color} />);
    }
  });
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden
      className={className}
    >
      {rects}
    </svg>
  );
}
