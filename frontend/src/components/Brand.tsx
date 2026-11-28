/** Arizon's orbital A. The same silhouette is used on the compact rail and favicon. */
export function OrbitMark() {
  return (
    <svg className="orbit-mark" width="43" height="40" viewBox="0 0 98 82" fill="none" aria-hidden="true">
      <path fill="currentColor" d="M48 5 82 76H65L48 34 31 76H16Z" />
      <ellipse cx="49" cy="45" rx="52" ry="15" transform="rotate(-33 49 45)" stroke="currentColor" strokeWidth="4.5" />
      <circle cx="89" cy="19" r="6.5" fill="#C8FA83" />
    </svg>
  );
}

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className={`orbit-brand${inverse ? " orbit-brand--inverse" : ""}`}>
      <OrbitMark />
      <span className="orbit-wordmark">Arizon</span>
    </span>
  );
}
