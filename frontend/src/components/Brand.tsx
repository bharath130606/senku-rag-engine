/** Arizon's orbital A. The same silhouette is used on the compact rail and favicon. */
export function OrbitMark() {
  return (
    <svg className="orbit-mark" width="43" height="40" viewBox="0 0 54 48" fill="none" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M28.3 3.7 46 42h-9.2l-3.7-8.8H18L13.8 42H5.3L24.5 3.7h3.8Zm-3.1 12.6-4.6 10.1h9.7l-4.5-10.1h-.6Z" />
      <ellipse cx="26.8" cy="25.1" rx="27.2" ry="7.2" transform="rotate(-31 26.8 25.1)" stroke="currentColor" strokeWidth="2.6" />
      <circle cx="48.4" cy="10.3" r="4.5" fill="var(--lime)" />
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
