import type { ReactNode } from "react";

// Abstract diagrams distinguish recommendations without assigning a subject to a skill.
function LayerStudy() {
  return (
    <>
      <path className="diagram-fill" d="m75 75 64-29 65 29-64 30z" />
      <path className="diagram-fill" d="m75 63 64-29 65 29-64 30z" />
      <path className="diagram-fill" d="m75 51 64-29 65 29-64 30z" />
      <path d="m93 51 46-21 47 21-46 22z" />
      <path className="diagram-wash" d="m110 51 29-13 29 13-29 14z" />
      <path d="m113 46 30 14m-17-20 31 14m-36 3 29-14m-17 19 30-14" />
      <path d="m143 21 18-9h23m21 64 17-8h13m-163-9-16 8H38" />
      <circle cx="188" cy="12" r="3" /><circle cx="238" cy="68" r="3" />
    </>
  );
}

function GlobeStudy() {
  return (
    <>
      <g transform="rotate(-17 144 59)">
        <circle className="diagram-fill" cx="144" cy="59" r="40" />
        <ellipse cx="144" cy="59" rx="14" ry="40" />
        <ellipse cx="144" cy="59" rx="30" ry="40" />
        <ellipse cx="144" cy="59" rx="40" ry="12" />
        <ellipse cx="144" cy="59" rx="40" ry="28" />
        <path d="M104 59h80m-40-40v80" />
      </g>
      <path d="M183 38c22-5 37-5 39 0 3 8-29 27-71 43s-79 25-82 16c-2-5 10-15 31-26" />
      <circle className="diagram-wash" cx="207" cy="52" r="5" />
      <path d="M198 25h14m-7-7v14m-138 43h8m-4-4v8" />
    </>
  );
}

function FoldStudy() {
  return (
    <g transform="translate(8 7)">
      <path className="diagram-fill" d="m60 77 44-52 32 27 38-46 39 33-65 59-30-29-22 20z" />
      {[0, 1, 2, 3, 4].map((row) => (
        <path key={row} d={`m${66 + row * 6} ${79 + row * 2} 42-48 28 27 39-45`} />
      ))}
      <path d="m104 25 44 73m-12-46 38-46m-56 63 18-17m38-46 6 60" />
      <path d="m170 90 19-8h27m-126-57-9-9H61" />
      <circle cx="57" cy="16" r="3" /><circle cx="219" cy="82" r="3" />
    </g>
  );
}

export function CourseArtwork({ variant }: { variant: number }) {
  const diagrams = [<LayerStudy />, <GlobeStudy />, <FoldStudy />];
  return (
    <svg className="course-artwork" viewBox="24 0 225 116" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {diagrams[variant % diagrams.length]}
      </g>
    </svg>
  );
}

export function KnowledgeCover({ identity, children }: { identity: string; children?: ReactNode }) {
  let hash = 0;
  for (const char of identity) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return <div className={`course-cover course-theme-${hash % 4}`}>
    <CourseArtwork variant={Math.floor(hash / 4) % 3} />
    {children}
  </div>;
}
