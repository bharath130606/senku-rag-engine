import { videoIdValid } from "../learningStorage";

export function parseVideoUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    let id: string | null = null;
    if (url.hostname === "youtu.be") id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      id = url.pathname === "/watch" ? url.searchParams.get("v")
        : /^\/(?:shorts|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    return videoIdValid(id) ? id : null;
  } catch { return null; }
}

type PlayerApi = { Player: new (frame: HTMLIFrameElement, options: {
  events: { onReady: () => void; onError: () => void }
}) => { destroy(): void } };
declare global {
  interface Window { YT?: PlayerApi; onYouTubeIframeAPIReady?: () => void }
}
let loading: Promise<PlayerApi> | undefined;
export function playerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise<PlayerApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    function finish() {
      clearTimeout(timer);
      script.onerror = null;
      window.onYouTubeIframeAPIReady = previous;
      if (window.YT?.Player) resolve(window.YT);
      else {
        loading = undefined;
        script.remove();
        reject(new Error("Player unavailable"));
      }
    }
    const timer = setTimeout(finish, 12000);
    window.onYouTubeIframeAPIReady = () => { finish(); previous?.(); };
    script.onerror = finish;
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return loading;
}
