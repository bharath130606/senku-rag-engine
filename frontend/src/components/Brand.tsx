import { useId } from "react";

const letter = "M80 194 L151 15 H189 L260 194 H219 L170 70 L121 194 Z";
const rear = "M45 110 A125 38 0 0 1 295 110";
const front = "M295 110 A125 38 0 0 1 45 110";
const tilt = "rotate(-28 170 110)";

export function EclipseMark({ signature = false, compact = false }: { signature?: boolean; compact?: boolean }) {
  const id = useId();
  const fill = (part: string) => `url(#${id}-${part})`;
  return <svg className={signature ? "eclipse-signature" : "orbit-mark"} viewBox={compact ? "42 0 256 212" : "0 0 340 270"}
    fill="none" aria-hidden="true" focusable="false">
    <defs>
      <mask id={id + "-clear"} x="0" y="0" width="340" height="270" maskUnits="userSpaceOnUse">
        <rect width="340" height="270" fill="white" />
        <path d={front} transform={tilt} stroke="black" strokeWidth="11" />
      </mask>
      {signature && <>
        <linearGradient id={id + "-left"} x1="90" y1="188" x2="165" y2="13" gradientUnits="userSpaceOnUse">
          <stop stopColor="#627DCB" /><stop offset=".57" stopColor="#C9D8FF" /><stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient id={id + "-right"} x1="170" y1="22" x2="237" y2="194" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0E7FF" /><stop offset=".58" stopColor="#B8A8F3" /><stop offset="1" stopColor="#B17AD4" />
        </linearGradient>
        <linearGradient id={id + "-orbit"} x1="45" y1="110" x2="295" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="#859CFF" /><stop offset=".52" stopColor="#B794FF" /><stop offset="1" stopColor="#E9BCFF" />
        </linearGradient>
      </>}
    </defs>
    <g mask={fill("clear")}>
      <path d={rear} transform={tilt} stroke={signature ? fill("orbit") : "#A48BEF"} strokeWidth="4" />
      {signature ? <>
        <path d={letter} fill="#F0EBFF" />
        <path d="M80 194 L151 15 H189 L170 70 L121 194 Z" fill={fill("left")} />
        <path d="M151 15 H189 L260 194 H219 L170 70 Z" fill={fill("right")} />
        <path d="M151 15H189L170 70Z" fill="#F5F1FF" />
        <path d="M80 194 151 15 170 70Z" fill="#FFFFFF" opacity=".18" />
        <path d="M189 15 260 194 243 168Z" fill="#765BA1" opacity=".38" />
        <path d="M121 194 170 70 80 194M189 15 170 70 260 194" stroke="#fff" strokeOpacity=".58" strokeWidth=".85" />
      </> : <path d={letter} fill="#F0EBFF" />}
    </g>
    <g transform={tilt}>
      <path d={front} stroke={signature ? fill("orbit") : "#BC9FFF"} strokeWidth="4.5" />
      <circle cx="287.462" cy="97.003" r="8" fill="#9BFFF0" />
    </g>
  </svg>;
}

/** Outlined lockup keeps the wordmark's proportions independent of font loading. */
export function Wordmark() {
  return <svg className="orbit-wordmark" viewBox="0 0 199 26" fill="currentColor" aria-hidden="true" focusable="false">
    <path fillRule="evenodd" d="M0 25 10 1h8l10 24h-8l-1.6-4.7H9.5L8 25Zm11.6-10.4h5L14 7.7ZM36 25V1h14q9 0 9 8.4 0 5.7-5.3 7.6L60 25h-9l-5.2-7.6H43V25Zm7-13h6q3 0 3-2.8T49 6.4h-6Z M68 1h7.5v24H68Z M85 1h24v5l-14 13h14v6H85v-5l13.8-13H85Z M132 0q13.8 0 13.8 13T132 26q-13.8 0-13.8-13T132 0Zm0 6.2q-6 0-6 6.8t6 6.8 6-6.8-6-6.8Z M157 25V1h7.5l12 13.8V1h7.2v24H177L164.3 10.7V25Z" />
  </svg>;
}

export function Brand() {
  return <span className="orbit-brand"><EclipseMark compact /><Wordmark /></span>;
}
