export function TutorPreview({ topic }: { topic?: string }) {
  return <section className="lesson-card tutor-preview">
    <div className="tutor-line"><span className="spark" aria-hidden="true">✦</span>
      {topic ? <h2>Arizon AI Tutor</h2> : <h1>Arizon AI Tutor</h1>}<span className="phase-label">Coming Soon</span></div>
    <p>Local Ollama · Qwen 2.5 7B</p>
    <p>{topic ? "Topic context · " + topic : "A local tutor for your course and active lesson is planned for Phase 3B."}</p>
  </section>;
}
