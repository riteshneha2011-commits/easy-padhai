import { podcastLog } from "@/lib/podcast-preload";

// HTML5 Web Audio API synthesizer for instant zero-latency sound effects
class SoundEngine {
  private ctx: AudioContext | null = null;
  private announcementSeq = 0;
  private announcementTimer: ReturnType<typeof setTimeout> | null = null;
  private startWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  // Strong ref prevents Chrome Android / Safari from garbage-collecting utterances mid-speech
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  cancelAnnouncement() {
    this.announcementSeq += 1;
    if (this.announcementTimer) {
      clearTimeout(this.announcementTimer);
      this.announcementTimer = null;
    }
    if (this.startWatchdogTimer) {
      clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
    this.activeUtterance = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }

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

  playSuccess() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99]; // C5, E5, G5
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
    } catch {}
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
    } catch {}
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
    } catch {}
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
    } catch {}
  }

  playTransitionAnnouncement(text: string, onDone?: () => void, isChapter = false) {
    // Always cancel any prior speech/timer immediately so announcements never queue or overlap
    this.cancelAnnouncement();
    const seq = this.announcementSeq;

    const ctx = this.getContext();
    if (ctx) {
      try {
        const now = ctx.currentTime;
        if (isChapter) {
          // Warm 4-tone triumphant celebration chime (C4 -> E4 -> G4 -> C5)
          const freqs = [261.63, 329.63, 392.0, 523.25];
          freqs.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + i * 0.14);
            gain.gain.setValueAtTime(0.18, now + i * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.14);
            osc.stop(now + i * 0.14 + 0.5);
          });
        } else {
          // Crisp 3-tone melodic "up next" chime (E5 -> G#5 -> B5)
          const freqs = [659.25, 830.61, 987.77];
          freqs.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + i * 0.1);
            gain.gain.setValueAtTime(0.14, now + i * 0.1);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.3);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.1);
            osc.stop(now + i * 0.1 + 0.35);
          });
        }
      } catch {}
    }

    // Voice announcement via SpeechSynthesis — continuity always beats announcement:
    // if speech fails to START within 1.5s, skip it and advance immediately.
    let completed = false;
    let started = false;
    const finish = (reason: string) => {
      if (completed || seq !== this.announcementSeq) return;
      completed = true;
      if (this.announcementTimer) {
        clearTimeout(this.announcementTimer);
        this.announcementTimer = null;
      }
      if (this.startWatchdogTimer) {
        clearTimeout(this.startWatchdogTimer);
        this.startWatchdogTimer = null;
      }
      this.activeUtterance = null;
      podcastLog("announcement:finish", { reason, started, text });
      onDone?.();
    };

    if (typeof window !== "undefined" && "speechSynthesis" in window && text) {
      try {
        podcastLog("announcement:speak", { text, isChapter });
        // iOS Safari can leave speechSynthesis paused after long audio
        if (window.speechSynthesis.paused) {
          try {
            window.speechSynthesis.resume();
          } catch {}
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        utterance.lang = "en-US";
        this.activeUtterance = utterance;

        utterance.onstart = () => {
          if (seq !== this.announcementSeq) return;
          started = true;
          if (this.startWatchdogTimer) {
            clearTimeout(this.startWatchdogTimer);
            this.startWatchdogTimer = null;
          }
          podcastLog("announcement:onstart", { text });
          // Cap speech length once started so a hung engine never freezes Podcast Mode
          const maxMs = Math.max(3000, Math.min(6000, text.length * 80));
          this.announcementTimer = setTimeout(() => finish("max-duration-timeout"), maxMs);
        };
        utterance.onend = () => finish("onend");
        utterance.onerror = (ev) => finish(`onerror:${ev?.error ?? "unknown"}`);

        window.speechSynthesis.speak(utterance);

        // 1.5s start watchdog: if mobile speechSynthesis silently never starts, skip it and play next!
        this.startWatchdogTimer = setTimeout(() => {
          if (!started) {
            try {
              window.speechSynthesis.cancel();
            } catch {}
            finish("start-watchdog-1500ms");
          }
        }, 1500);
      } catch (err) {
        podcastLog("announcement:exception", { error: String(err) });
        this.announcementTimer = setTimeout(() => finish("exception-fallback"), 400);
      }
    } else {
      podcastLog("announcement:unavailable");
      this.announcementTimer = setTimeout(() => finish("no-speech-api"), 500);
    }
  }

  playChapterTransition(chapterTitle?: string, onDone?: () => void) {
    const text = chapterTitle ? `Moving on to next chapter: ${chapterTitle}` : "Moving on to next chapter";
    this.playTransitionAnnouncement(text, onDone, true);
  }
}

export const soundFx = new SoundEngine();

