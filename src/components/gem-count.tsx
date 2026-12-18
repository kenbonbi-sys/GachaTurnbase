export function GemIcon({ size = 16 }: { size?: number }) {
  // 8x8 pixel diamond
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
      <path d="M2 1h4v1h1v1h1v1H7v1H6v1H5v1H3V6H2V5H1V4H0V3h1V2h1z" fill="#0b0a14" />
      <path d="M2 2h4v1h1v1H6v1H5v1H3V5H2V4H1V3h1z" fill="#5ee7ff" />
      <path d="M2 2h2v1H2zM1 3h1v1H1z" fill="#ffffff" />
    </svg>
  );
}

export function GemCount({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-2 font-pixel text-xs text-gem">
      <GemIcon />
      {value.toLocaleString("en-US")}
    </span>
  );
}
