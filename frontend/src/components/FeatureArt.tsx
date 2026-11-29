import { useId } from "react";

export type Illustration = "analyzer" | "generator" | "tutor" | "roadmaps" | "practice" | "assessments" | "library";

const palettes: Record<Illustration, [string, string, string, string]> = {
  analyzer: ["#C3F3FF", "#66CFFF", "#477BB9", "#1E365A"],
  generator: ["#F1E7FF", "#C4AEFF", "#877BD6", "#3E376F"],
  tutor: ["#DCFFF8", "#9BFFF0", "#57BCB6", "#244D62"],
  roadmaps: ["#FFEAC6", "#FBCB85", "#BB8561", "#584054"],
  practice: ["#BFF3FF", "#66CFFF", "#658DDB", "#243D69"],
  assessments: ["#F5EDFF", "#C4AEFF", "#9182CF", "#473A74"],
  library: ["#DBE6FF", "#85AEFF", "#7888CA", "#30426A"],
};

type Paint = { face: string; side: string; edge: string; line: string; shade: string };

function Columns({ face, side, edge, line, shade }: Paint) {
  return <>
    <path d="m68 152 111 46 112-61-111-43Z" fill={shade} stroke={line} strokeWidth=".9" />
    <path d="m68 152 0 6 111 47v-7Zm111 46 112-61v6l-112 62Z" fill={side} opacity=".8" />
    {[[100, 141, 36], [145, 151, 68], [190, 140, 94], [235, 127, 110]].map(([x,y,h]) =>
      <g key={x} transform={`translate(${x} ${y})`}>
        <path d={`M-15 0V-${h}l17-8 17 7v${h}l-17 9Z`} fill={side} stroke={line} strokeWidth=".7" />
        <path d={`M-15 0V-${h}l17 7V8Z`} fill={face} />
        <path d={`M-15 -${h}l17-8 17 7-17 8Z`} fill={edge} />
        <path d={`M2 8V${7-h}`} stroke={line} strokeWidth="1.2" />
      </g>)}
    <path d="m80 168 98 40 118-63m-202 30 20-8m38 30 20-9" fill="none" stroke={line} strokeOpacity=".5" />
  </>;
}
function Planes({ face, side, edge, line }: Paint) {
  return <>
    {[40,20,0].map((offset, i) => <g key={offset} transform={`translate(0 ${offset})`}>
      <path d="m72 96 94-55 115 41-95 59Z" fill={i === 2 ? face : side} stroke={line} strokeWidth="1.1" />
      <path d="m72 96 114 45v7L72 103Z" fill={side} stroke={line} strokeWidth=".6" />
      <path d="m186 141 95-59v7l-95 59Z" fill={edge} opacity=".82" />
    </g>)}
    <g fill="none" stroke="#423968" strokeWidth="2.4">
      <path d="m105 92 61-34 29 11-60 36Zm44 19 59-35m-45 40 36-21" />
    </g>
    <path d="m174 26 25-15h29m47 96 20-12h26" fill="none" stroke={line} strokeOpacity=".62" />
    <circle cx="231" cy="11" r="2" fill={line} />
  </>;
}
function IntelligenceStar({ face, side, edge, shade }: Paint) {
  return <g>
    <path d="m181 16 17 66 64 22-61 26-20 68-23-68-63-26 65-22Z" fill={face} stroke={edge} strokeWidth="1.4" />
    <path d="m181 16 0 90-21-24Zm0 90 81-2-61 26Zm0 0v92l-23-68Z" fill={side} />
    <path d="m181 106-86-2 65-22Z" fill={edge} />
    <path d="m181 106 17-24 64 22Z" fill={shade} />
    <path d="m181 106 20 24-20 68Z" fill={face} />
    <path d="m181 16 0 90-86-2m86 2 81-2" stroke={edge} strokeOpacity=".7" fill="none" />
    <path d="m252 37 3 9 9 3-9 3-3 10-3-10-9-3 9-3Z" fill={edge} />
  </g>;
}
function Pathfinder({ face, side, edge, line, shade }: Paint) {
  return <>
    <g fill="none" stroke={line}>
      <path d="m38 166 55 19 57-41 32 8 44-35 43 11 61-42" strokeOpacity=".36" strokeDasharray="3 4" />
      <path d="m41 156 52 15 58-44 34 9 43-38 33 9 34-50" strokeWidth="2" />
    </g>
    {[[42,156],[93,171],[151,127],[185,136],[228,98],[261,107]].map(([x,y]) =>
      <g key={x}><path d={`M${x-6} ${y}l6-4 6 4-6 4Z`} fill={face} stroke={line} /><circle cx={x} cy={y} r="13" fill="none" stroke={line} strokeOpacity=".26" /></g>)}
    <g transform="translate(294 52)">
      <path d="m0-30 7 22 22 8-22 7-7 24-8-24-21-7 21-8Z" fill={face} stroke={edge} />
      <path d="M0-30V0l-8-8Zm0 30 7-23-7-7Zm0-30 29 0-22 7Z" fill={side} />
    </g>
    <path d="m54 178 29 9 13-8m148-38 20 6 43-54" stroke={line} opacity=".62" fill="none" />
    <circle cx="151" cy="127" r="2" fill={shade} />
  </>;
}
function Forge({ face, side, edge, line, shade }: Paint) {
  return <>
    <path d="m91 67 72-42 80 33 25 13-1 98-70 43-86-37-20-12Z" fill={side} stroke={line} />
    <path d="m111 76 73-43 84 38-72 44Z" fill={face} />
    <path d="m111 76 85 39v97l-85-37Z" fill={side} />
    <path d="m196 115 72-44-1 98-71 43Z" fill={shade} />
    <path d="m162 26 74 31 0 88-74 42-73-32V68Z" fill={face} stroke={edge} strokeWidth="1.5" />
    <path d="m163 43 57 24v69l-58 33-56-24V76Z" fill={shade} stroke={line} />
    <path d="m144 83-18 23 18 9m35-44 18 9-18 24m-9-29-13 42" transform="translate(0 8)" fill="none" stroke={edge} strokeWidth="5" strokeLinecap="square" />
    <path d="m89 68 17 8m56 93v18m58-51 16 9" stroke={edge} />
  </>;
}
function Document({ face, side, edge, line, shade }: Paint) {
  return <>
    <path d="m117 54 89-31 39 31v119l-112 40-16-8Z" fill={side} stroke={line} />
    <path d="m114 51 90-31 32 26v120l-122 43Z" fill={face} stroke={edge} strokeWidth="1.5" />
    <path d="m204 20 0 38 32-12Z" fill={edge} />
    <path d="m204 58 32-12v10l-32 11Z" fill={shade} opacity=".45" />
    <g transform="matrix(1,-.35,0,1,133,85)" stroke={shade} fill="none" strokeWidth="2">
      <path d="M0-8h46M0-2h31" />
      {[13,40,67].map(y => <g key={y} transform={`translate(0 ${y})`}><rect width="12" height="12" /><path d="M22 3h46m-46 7h32" /></g>)}
    </g>
  </>;
}
function Book({ face, side, edge, line, shade }: Paint) {
  return <>
    <path d="m60 86 65-32 62 25 58-28 58 26-113 107-130-51Z" fill={shade} stroke={line} />
    <path d="m62 80 67-29q27 1 56 24 25-30 58-34l57 26-115 92Z" fill={face} stroke={edge} />
    <path d="m185 75 0 84 115-92-57-26q-37 7-58 34Z" fill={side} />
    <path d="m61 80 124 79 115-92M185 75v82m-84-83 39-13m-24 24 37-11m55 19 39-29m-38 43 46-35" fill="none" stroke={line} />
  </>;
}
const subjects = { analyzer: Columns, generator: Planes, tutor: IntelligenceStar, roadmaps: Pathfinder, practice: Forge, assessments: Document, library: Book };

export function FeatureArt({ kind }: { kind: Illustration }) {
  const id = useId();
  const [light, line, mid, dark] = palettes[kind];
  const Subject = subjects[kind];
  return <svg className={`feature-art art-${kind}`} viewBox="0 0 360 226" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id+"face"} x1=".2" y1="0" x2=".65" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor={light} /><stop offset=".48" stopColor={line} /><stop offset="1" stopColor={mid} />
      </linearGradient>
      <linearGradient id={id+"side"} x2="1" y2=".75">
        <stop stopColor={mid} /><stop offset=".65" stopColor={dark} /><stop offset="1" stopColor={mid} />
      </linearGradient>
      <radialGradient id={id+"halo"}><stop stopColor={line} stopOpacity=".18" /><stop offset="1" stopColor={line} stopOpacity="0" /></radialGradient>
    </defs>
    <ellipse cx="181" cy="117" rx="168" ry="102" fill={`url(#${id}halo)`} />
    <g stroke={line} transform="rotate(-18 180 122)">
      <ellipse cx="180" cy="122" rx="151" ry="61" strokeOpacity=".30" />
      <ellipse cx="180" cy="122" rx="166" ry="71" strokeOpacity=".24" strokeDasharray="2 7" />
    </g>
    <g stroke={line} opacity=".48" strokeWidth=".8"><path d="M19 65h10m-5-5v10m298 103h10m-5-5v10M52 20h12m-6-6v12" /></g>
    <Subject face={`url(#${id}face)`} side={`url(#${id}side)`} edge={light} line={line} shade={dark} />
    <path d="M36.4 168.7a151 61 -18 0 0 287.2-93.4" stroke={line} strokeOpacity=".61" />
    <circle cx="324" cy="74" r="3.3" fill="#9BFFF0" />
  </svg>;
}
