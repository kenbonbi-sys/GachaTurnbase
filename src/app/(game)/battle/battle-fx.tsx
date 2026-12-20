import type { CSSProperties } from "react";
import { Sprite } from "@/components/sprite";
import type { ArenaSlot } from "@/lib/lobby-assets";
import { type Cue, type Impact, isAmount } from "./battle-display";
import f from "./effects.module.css";

const paths: Record<Impact, string> = {
  slash: "M1 56L39 17 53 8 62 7 48 16 34 33 14 48Z M23 45L58 15 45 32Z",
  spark: "M37 0L17 23 27 23 18 35 31 32 17 64 48 24 35 24 43 14 30 17Z M30 30L11 34 5 27 3 29 10 39 29 35Z M39 25L56 15 61 25 57 22 55 18Z",
  guard: "M32 2L56 12 55 36 50 47 32 60 14 47 9 36 8 12Z M32 9L15 16 16 35 20 43 32 53 44 43 48 35 49 16Z M29 18H35V29H44V35H35V43H29V35H20V29H29Z",
  fire: "M33 61Q1 58 10 26L19 37 17 21 23 25 36 1 43 23 40 30 55 18Q62 54 33 61 M33 56Q18 52 28 32L30 42 38 28Q48 46 33 56",
  heal: "M26 11H38V26H53V38H38V53H26V38H11V26H26Z M10 3H14V9H20V13H14V19H10V13H4V9H10Z M51 41H55V47H61V51H55V57H51V51H45V47H51Z",
  eclipse: "M32 7a25 25 0 1 0 0 50a25 25 0 1 0 0-50M32 12a20 20 0 1 0 0 40a20 20 0 1 0 0-40M1 32Q32 5 63 32Q32 59 1 32M32 25a7 7 0 1 0 0 14a7 7 0 1 0 0-14",
  meteor: "M60 0L48 26 63 13 43 46 28 57 14 54 7 39 16 25 38 10 29 23Z M29 26L14 36 16 46 24 50 37 42 40 32Z",
  orb: "M31 11a21 21 0 1 0 0 42a21 21 0 1 0 0-42M31 17a15 15 0 1 0 0 30a15 15 0 1 0 0-30M1 42L61 16 55 23 3 46ZM18 3L44 59 39 58Z",
  smoke: "M15 13H43V21H53V32H60V46H50V56H13V48H2V30H9V21H15Z",
  shatter: "M3 9L22 22 15 29Z M22 4L38 23 36 9Z M48 3L41 31 61 5Z M43 32L63 28 57 43Z M36 37L47 59 55 48Z M27 39L16 59 33 54Z M18 37L1 32 4 45Z",
};

export function Atmosphere({ arena }: { arena: ArenaSlot }) {
  return <div aria-hidden className={f.weather} data-weather={arena}>
    {Array.from({length: 24}, (_,i) => (
      <i key={i} style={{left: (i * 37 % 100) + "%", top: (i * 17 % 68) + "%",
        animationDuration: (5 + i % 7) + "s", animationDelay: -(i * 1.7) + "s" }} />
    ))}
  </div>;
}

export function ImpactFx({ cue, amounts = true }: { cue: Cue; amounts?: boolean }) {
  const kind = cue.ko ? "shatter" : cue.effect;
  return (
    <span aria-hidden className={f.effect} data-effect={kind}>
      {cue.out && <span className={f.outgoing}><Sprite characterId={cue.out.characterId} height="100%" /></span>}
      {kind && <>
        <svg className={f.flash} viewBox="0 0 64 64" shapeRendering="crispEdges">
          <path fillRule="evenodd" fill="currentColor" stroke="#fff" strokeWidth="1.4" d={paths[kind]} />
        </svg>
        {Array.from({ length: 12 }, (_,i) =>
          <i className={f.spark} key={i} style={{"--angle": 30 * i + "deg", "--reach": (i % 3 + 2) * 1.7 + "em"} as CSSProperties} />)}
      </>}
      <span className={f.amounts}>
        {cue.numbers.filter(n => amounts || !isAmount(n)).map((n,i) => <b key={i} data-kind={n.kind}>{n.text}</b>)}
        {cue.ko && <b data-kind="ko">KO</b>}
      </span>
    </span>
  );
}
