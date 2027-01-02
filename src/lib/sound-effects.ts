import { podcastLog } from "@/lib/podcast-preload";

/**
 * Formats a concise 2–4 second spoken announcement for Podcast Mode.
 * Example: "L10: Rolling Without Slipping" -> "Lecture 10: Rolling Without Slipping"
 * Only includes chapter name when advancing to a new chapter (`isChapter = true`).
 */
export function formatShortAnnouncement(rawTitle: string, isChapter = false): string {
  const clean = (rawTitle || "").trim().replace(/\s+/g, " ");
  if (!clean) return isChapter ? "Next chapter" : "Next lecture";
  if (isChapter) {
    const short = clean.length > 50 ? `${clean.slice(0, 47).trim()}...` : clean;
    return `Next chapter: ${short}`;
  }
  const normalized = clean
    .replace(/^chapter:\s*/i, "")
    .replace(/^L(\d+)\s*[:\-–]\s*/i, "Lecture $1: ");
  const short = normalized.length > 56 ? `${normalized.slice(0, 53).trim()}...` : normalized;
  return /^lecture\s+\d+/i.test(short) ? short : `Next: ${short}`;
}

// HTML5 Web Audio API synthesizer + resilient mobile SpeechSynthesis engine
class SoundEngine {
  private ctx: AudioContext | null = null;
  private announcementSeq = 0;
  private speakDelayTimer: ReturnType<typeof setTimeout> | null = null;
  private announcementTimer: ReturnType<typeof setTimeout> | null = null;
  private startWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeInterval: ReturnType<typeof setInterval> | null = null;
  // Strong ref prevents Chrome Android / Safari from garbage-collecting utterances mid-speech
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private voicesBound = false;
  private cachedVoice: SpeechSynthesisVoice | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private ensureVoicesLoaded() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const selectVoice = () => {
      try {
        const voices = window.speechSynthesis.getVoices();
        if (!voices || voices.length === 0) {
          this.cachedVoice = null;
          return;
        }
        this.cachedVoice =
          voices.find((v) => /^en-IN$/i.test(v.lang)) ||
          voices.find((v) => /^hi-IN$/i.test(v.lang)) ||
          voices.find((v) => /^en-(GB|US)$/i.test(v.lang)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith("en")) ||
          voices[0] ||
          null;
        if (this.cachedVoice) {
          podcastLog("tts:voice", {
            name: this.cachedVoice.name,
            lang: this.cachedVoice.lang,
            count: voices.length,
          });
        }
      } catch {
        // ignore
      }
    };

    selectVoice();
    if (!this.voicesBound) {
      this.voicesBound = true;
      try {
        window.speechSynthesis.addEventListener("voiceschanged", selectVoice);
      } catch {
        // older browsers
      }
    }
  }

  /**
   * Warm voices & resume paused TTS engine inside a user gesture without enqueueing
   * a silent volume=0 utterance (silent utterances can stall Android Chrome's TTS queue).
   */
  primeSpeech() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      podcastLog("tts:prime", { api: false });
      return;
    }
    this.ensureVoicesLoaded();
    try {
      const voices = window.speechSynthesis.getVoices();
      const wasPaused = window.speechSynthesis.paused;
      if (wasPaused) {
        window.speechSynthesis.resume();
      }
      podcastLog("tts:prime", {
        voices: voices.length,
        paused: wasPaused,
        voice: this.cachedVoice?.name || "none",
      });
    } catch (err) {
      podcastLog("tts:prime-err", { err: String(err) });
    }
  }

  cancelAnnouncement(reason = "unspecified") {
    const hadActive = Boolean(
      this.activeUtterance ||
        this.speakDelayTimer ||
        this.startWatchdogTimer ||
        this.announcementTimer,
    );
    this.announcementSeq += 1;
    if (this.speakDelayTimer) {
      clearTimeout(this.speakDelayTimer);
      this.speakDelayTimer = null;
    }
    if (this.announcementTimer) {
      clearTimeout(this.announcementTimer);
      this.announcementTimer = null;
    }
    if (this.startWatchdogTimer) {
      clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
    if (this.resumeInterval) {
      clearInterval(this.resumeInterval);
      this.resumeInterval = null;
    }
    this.activeUtterance = null;
    if (hadActive) {
      podcastLog("tts:cancel", { reason, seq: this.announcementSeq });
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    }
  }

  playSuccess() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99];
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        gain.gain.setValueAtTime(0.12, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.32);
      });
    } catch {
      // ignore
    }
  }

  playError() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // ignore
    }
  }

  playCelebration() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.1);
        gain.gain.setValueAtTime(0.15, now + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.1);
        osc.stop(now + i * 0.1 + 0.45);
      });
    } catch {
      // ignore
    }
  }

  playClick() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // ignore
    }
  }

  playTransitionAnnouncement(rawTitle: string, onDone?: () => void, isChapter = false) {
    this.cancelAnnouncement("before-new-speak");
    const seq = this.announcementSeq;
    const text = formatShortAnnouncement(rawTitle, isChapter);
    const speakRequestedAt = Date.now();

    this.ensureVoicesLoaded();

    const ctx = this.getContext();
    if (ctx) {
      try {
        const now = ctx.currentTime;
        const freqs = isChapter
          ? [261.63, 329.63, 392.0, 523.25]
          : [659.25, 830.61, 987.77];
        freqs.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + i * (isChapter ? 0.14 : 0.1));
          gain.gain.setValueAtTime(isChapter ? 0.18 : 0.14, now + i * (isChapter ? 0.14 : 0.1));
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * (isChapter ? 0.14 : 0.1) + (isChapter ? 0.45 : 0.3));
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * (isChapter ? 0.14 : 0.1));
          osc.stop(now + i * (isChapter ? 0.14 : 0.1) + (isChapter ? 0.5 : 0.35));
        });
      } catch {
        // ignore chime errors
      }
    }

    let completed = false;
    let started = false;
    const finish = (reason: string) => {
      if (completed || seq !== this.announcementSeq) return;
      completed = true;
      if (this.speakDelayTimer) {
        clearTimeout(this.speakDelayTimer);
        this.speakDelayTimer = null;
      }
      if (this.announcementTimer) {
        clearTimeout(this.announcementTimer);
        this.announcementTimer = null;
      }
      if (this.startWatchdogTimer) {
        clearTimeout(this.startWatchdogTimer);
        this.startWatchdogTimer = null;
      }
      if (this.resumeInterval) {
        clearInterval(this.resumeInterval);
        this.resumeInterval = null;
      }
      this.activeUtterance = null;
      podcastLog("announcement:finish", {
        reason,
        started,
        elapsedMs: Date.now() - speakRequestedAt,
        text,
      });
      onDone?.();
    };

    if (typeof window !== "undefined" && "speechSynthesis" in window && text) {
      try {
        const voicesNow = window.speechSynthesis.getVoices();
        podcastLog("tts:speak", {
          seq,
          text,
          voices: voicesNow.length,
          voice: this.cachedVoice?.name || "default",
          paused: window.speechSynthesis.paused,
        });

        if (window.speechSynthesis.paused) {
          try {
            window.speechSynthesis.resume();
          } catch {
            // ignore
          }
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        if (this.cachedVoice) {
          utterance.voice = this.cachedVoice;
          utterance.lang = this.cachedVoice.lang;
        } else {
          utterance.lang = "en-IN";
        }
        this.activeUtterance = utterance;

        utterance.onstart = () => {
          if (seq !== this.announcementSeq) return;
          started = true;
          if (this.startWatchdogTimer) {
            clearTimeout(this.startWatchdogTimer);
            this.startWatchdogTimer = null;
          }
          const startLatencyMs = Date.now() - speakRequestedAt;
          podcastLog("announcement:onstart", { startLatencyMs, text });

          // Chrome Android pause guard during speech
          this.resumeInterval = setInterval(() => {
            try {
              if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
              }
            } catch {
              // ignore
            }
          }, 5000);

          // Cap max duration once started so a hung engine never freezes Podcast Mode
          const maxMs = Math.max(3000, Math.min(6000, text.length * 85));
          this.announcementTimer = setTimeout(() => finish("max-duration-timeout"), maxMs);
        };
        utterance.onend = () => finish("onend");
        utterance.onerror = (ev) => finish(`onerror:${ev?.error ?? "unknown"}`);

        // Real 150ms delay after cancel() prevents Android Chrome from silently dropping speak()
        const startSpeak = () => {
          if (seq !== this.announcementSeq) return;
          this.speakDelayTimer = null;
          try {
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
            window.speechSynthesis.speak(utterance);
          } catch (err) {
            podcastLog("announcement:speak-err", { error: String(err) });
            finish("speak-exception");
            return;
          }

          // 3.5s start watchdog: gives cold-start mobile TTS room to speak, skips only truly dead engines
          this.startWatchdogTimer = setTimeout(() => {
            if (!started) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // ignore
              }
              finish("start-watchdog-3500ms");
            }
          }, 3500);
        };

        this.speakDelayTimer = setTimeout(startSpeak, 150);
      } catch (err) {
        podcastLog("announcement:exception", { error: String(err) });
        this.announcementTimer = setTimeout(() => finish("exception-fallback"), 400);
      }
    } else {
      podcastLog("announcement:unavailable");
      this.announcementTimer = setTimeout(() => finish("no-speech-api"), 400);
    }
  }

  playChapterTransition(chapterTitle?: string, onDone?: () => void) {
    this.playTransitionAnnouncement(chapterTitle || "", onDone, true);
  }
}

export const soundFx = new SoundEngine();
