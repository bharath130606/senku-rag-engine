import { useSyncExternalStore } from "react";

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};
export const useHash = () => useSyncExternalStore(subscribe, () => location.hash);
export const workspaceHash = (key: string, topic?: string) =>
  "#/learn/" + encodeURIComponent(key) + (topic ? "/" + encodeURIComponent(topic) : "");

export function readWorkspace(hash: string) {
  const match = /^#\/learn\/([^/]+)(?:\/([^/]+))?$/.exec(hash);
  if (!match) return null;
  try {
    return { key: decodeURIComponent(match[1]), topic: decodeURIComponent(match[2] ?? "") };
  } catch { return null; }
}

export function setWorkspaceHash(hash: string, replace = false) {
  const from = location.hash.startsWith("#/learn/") ? history.state?.from : location.hash || "#home";
  history[replace ? "replaceState" : "pushState"]({ from }, "", hash);
  window.dispatchEvent(new Event("hashchange"));
}
