export const PODCAST_STORAGE_KEY = "easypadhai_podcast_mode";
export const PODCAST_DISMISSED_KEY = "easypadhai_podcast_prompt_dismissed";
export const PODCAST_ANNOUNCE_KEY = "easypadhai_podcast_announce";

export function getPodcastMode(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(PODCAST_STORAGE_KEY) === "true";
}

export function setPodcastModeStorage(enabled: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PODCAST_STORAGE_KEY, enabled ? "true" : "false");
}

/** Announce next lecture title before auto-next playback. Defaults to ON (true). */
export function getAnnounceNext(): boolean {
  if (typeof window === "undefined") return true;
  const raw = localStorage.getItem(PODCAST_ANNOUNCE_KEY);
  if (raw === null) return true;
  return raw !== "false";
}

export function setAnnounceNextStorage(enabled: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PODCAST_ANNOUNCE_KEY, enabled ? "true" : "false");
}

export function isPodcastPromptDismissed(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(PODCAST_DISMISSED_KEY) === "true";
}

export function setPodcastPromptDismissed(dismissed: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PODCAST_DISMISSED_KEY, dismissed ? "true" : "false");
}
