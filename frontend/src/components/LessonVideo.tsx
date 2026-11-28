import { useEffect, useRef, useState } from "react";
import { useLearning } from "../useLearning";
import { videoIdValid, type VideoSelection } from "../learningStorage";
import { object, text, type Topic } from "../types/syllabus";
import { API_BASE_URL } from "../services/analysisService";
import { parseVideoUrl, playerApi } from "../services/youtube";
import { Icon } from "./Icon";

function Player({ id, title }: { id: string; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const container = host.current!;
    let disposed = false;
    let player: { destroy(): void } | undefined;
    const fail = () => { if (!disposed) setFailed(true); };
    const timeout = setTimeout(fail, 18000);
    playerApi().then(api => {
      if (disposed) return;
      const frame = document.createElement("iframe");
      frame.src = "https://www.youtube.com/embed/" + id + "?enablejsapi=1&origin=" + encodeURIComponent(location.origin);
      frame.title = "YouTube lesson · " + title;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.allow = "encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      container.appendChild(frame);
      player = new api.Player(frame, { events: {
        onReady: () => { clearTimeout(timeout); if (!disposed) setFailed(false); },
        onError: () => { clearTimeout(timeout); fail(); },
      } });
    }).catch(fail);
    return () => { disposed = true; clearTimeout(timeout); player?.destroy(); container.replaceChildren(); };
  }, [id, title, attempt]);
  return <>
    <div className="video-stage" hidden={failed} ref={host} />
    {failed && <div className="video-stage video-message" role="status">
      <strong>This video could not be played here.</strong><span>Open it on YouTube or choose another lesson.</span>
      <button onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry player</button>
    </div>}
  </>;
}

type Candidate = { video_id: string; title: string; channel: string };
function candidate(v: unknown): v is Candidate {
  return object(v) && videoIdValid(v.video_id) && text(v.title, 500) && text(v.channel, 500);
}

export function LessonVideo({ courseId, topic }: { courseId: string; topic: Topic }) {
  const { record, store } = useLearning();
  const key = JSON.stringify([courseId, topic.id]);
  const selected = record.lessonVideos[key];
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Candidate[]>([]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function choose(videoId: string, source: VideoSelection["source"]) {
    if (!videoIdValid(videoId)) return;
    void store.change(r => { r.lessonVideos[key] = { videoId, source, selectedAt: new Date().toISOString() }; });
    setInput(""); setError("");
  }
  async function discover() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setResults([]); setMessage("");
    try {
      const res = await fetch(API_BASE_URL + "/api/v1/learning/videos?q=" + encodeURIComponent(topic.youtube_search_query), { signal: controller.signal });
      const data: unknown = await res.json();
      if (!res.ok || !Array.isArray(data) || data.length > 5 || !data.every(candidate)) throw new Error();
      setResults(data);
      setMessage(data.length ? "Choose a video to load." : "No videos found. Try the direct YouTube search.");
    } catch {
      if (!controller.signal.aborted) setMessage("Discovery is unavailable. Search on YouTube or paste a video URL.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="lesson-card video-card" aria-label="Video lesson">
    {selected ? <Player key={selected.videoId} id={selected.videoId} title={topic.title} />
      : <div className="video-stage video-message"><span className="play-tile" aria-hidden="true"><Icon name="play" /></span>
        <strong>Select a YouTube lesson for this topic.</strong><span>No video selected</span></div>}
    <form className="video-form" onSubmit={e => {
      e.preventDefault();
      const id = parseVideoUrl(input);
      if (id) choose(id, "manual"); else setError("Enter a valid HTTPS YouTube video URL.");
    }}><label htmlFor="video-url">Paste YouTube URL</label>
      <div><input id="video-url" value={input} placeholder="https://www.youtube.com/watch?v=…" aria-invalid={!!error}
        aria-describedby={error ? "video-error" : undefined} onChange={e => { setInput(e.target.value); setError(""); }} />
        <button className="study-button">{selected ? "Change video" : "Load video"}</button></div>
      {error && <p role="alert" id="video-error">{error}</p>}
    </form>
    <div className="video-links"><a href={"https://www.youtube.com/results?search_query=" + encodeURIComponent(topic.youtube_search_query)}
      target="_blank" rel="noopener noreferrer">Find Videos on YouTube <Icon name="external" /></a>
      <button disabled={busy} onClick={() => void discover()}>{busy ? "Searching…" : "Discover videos"}</button>
      {selected && <><a target="_blank" rel="noopener noreferrer" href={"https://www.youtube.com/watch?v=" + selected.videoId}>Watch on YouTube <Icon name="external" /></a>
        <button className="destructive" onClick={() => void store.change(r => { delete r.lessonVideos[key]; })}>Remove video</button></>}</div>
    {message && <p role="status">{message}</p>}
    {results.map(v => <button key={v.video_id} className="candidate" onClick={() => choose(v.video_id, "youtube_api")}><span className="media-thumbnail" aria-hidden="true"><Icon name="play" /></span><span><strong>{v.title}</strong> · {v.channel}</span></button>)}
    <p className="subnote"><Icon name="evidence" /> Learner-selected video. Availability depends on YouTube.</p>
  </section>;
}
