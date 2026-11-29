import { useId } from "react";
import { EclipseMark, Wordmark } from "./Brand";

function OrbitalField() {
  const grid = useId();
  return <svg className="orbital-field" viewBox="0 0 720 370" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">
    <defs><pattern id={grid} width="28" height="28" patternUnits="userSpaceOnUse">
      <path d="M0 28V0h28" stroke="#9DAFEB" strokeWidth=".7" opacity=".18" /><circle r="1.3" fill="#B7BFF6" opacity=".44" />
    </pattern></defs>
    <rect width="720" height="370" fill={`url(#${grid})`} />
    <g transform="rotate(-24 396 185)" stroke="#ABB8FF">
      <ellipse cx="396" cy="185" rx="304" ry="105" opacity=".38" />
      <ellipse cx="396" cy="185" rx="328" ry="119" opacity=".4" strokeDasharray="2 7" />
      <ellipse cx="396" cy="185" rx="377" ry="148" opacity=".19" />
      <path d="M17 179A377 148 0 0 1 181 59m336 262a377 148 0 0 0 129-40" opacity=".7" />
    </g>
    <g stroke="#CED3FF" strokeWidth=".9" opacity=".8">
      <path d="M137 103h12m-6-6v12m370 184h10m-5-5v10m78-214h12m-6-6v12" />
      <path d="m121 242 34 0 33-23m375-126 29-25h43" opacity=".48" />
    </g>
    <g fill="#CCD7FF">{[[142,48],[43,202],[232,113],[272,37],[534,167],[611,229],[672,42],[356,287],[95,256],[472,36],[277,315],[652,329]].map(([x,y],i) =>
      <circle key={x} cx={x} cy={y} r={i%3 ? 1.15 : 1.9} opacity={i%3 ? .56 : .86} />)}</g>
  </svg>;
}

export function HomeHero() {
  return <header className="orbit-banner">
    <div className="hero-copy">
      <span className="hero-wordmark" role="img" aria-label="Arizon"><Wordmark /></span>
      <h1 className="display-heading">LEARN BEYOND <em>LIMITS</em></h1>
      <p className="banner-description">Turn market demand into a personal learning path.</p>
    </div>
    <div className="hero-art" aria-hidden="true"><OrbitalField /><EclipseMark signature /></div>
  </header>;
}
