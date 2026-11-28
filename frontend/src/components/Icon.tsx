const paths = {
  play: "M8 5.5 19 12 8 18.5Z",
  external: "M6 18 18 6m-9 0h9v9",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  down: "m7 10 5 5 5-5",
  plus: "M12 5v14M5 12h14",
  close: "m7 7 10 10M17 7 7 17",
  profile: "M4 7h5m5 0h6M4 17h9m5 0h2M9 4v6m5 4v6",
  postings: "M4 8h16v12H4zM9 8V5h6v3M4 12q8 5 16 0m-8 0v3",
  matched: "M20 11v1a8 8 0 1 1-4-7m-8 6 4 4 8-9",
  gap: "m3 19 6-8 4 4 8-11m-6 0h6v6",
  demand: "M4 4v16h17M8 15v-4m5 4V6m5 9v-6",
  roadmap: "M6 6v12m0-6h9a3 3 0 0 0 3-3V6M4 3h4v4H4zM4 17h4v4H4zM16 3h4v4h-4z",
  evidence: "M4 5h6l2 2 2-2h6v14h-6l-2 2-2-2H4zM12 7v14",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} fill={name === "play" ? "currentColor" : "none"} />
    </svg>
  );
}
