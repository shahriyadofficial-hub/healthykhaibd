/**
 * Zero-asset WebAudio pentatonic marimba sonic logo (`~1.55s`) for HealthyKhai.
 * Triggered strictly from an explicit user gesture ("Let's start") and respects
 * the persisted `hk_sound_muted` preference in `localStorage`.
 */

export const SOUND_MUTED_STORAGE_KEY = "hk_sound_muted";

/**
 * Checks whether the user has muted HealthyKhai UI sound effects.
 */
export function isSoundMuted(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Persists the user's sound mute preference (`true` = muted, `false` = active).
 */
export function setSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (muted) {
      window.localStorage.setItem(SOUND_MUTED_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(SOUND_MUTED_STORAGE_KEY);
    }
    window.dispatchEvent(new Event("hk-sound-changed"));
  } catch {
    // Restricted storage mode is non-fatal.
  }
}

/**
 * Plays a warm 5-note C-major pentatonic marimba/chime arpeggio (`C5–D5–E5–G5–C6`)
 * synthesized cleanly with sine + triangle oscillators, exponential decay, and soft echo.
 */
export function playSonicLogo(): void {
  if (typeof window === "undefined" || isSoundMuted()) {
    return;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    return;
  }

  try {
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    // Warm C5 pentatonic bloom: C5, D5, E5, G5, C6
    const notesHz = [523.25, 587.33, 659.25, 783.99, 1046.5];
    const startOffsets = [0, 0.14, 0.28, 0.43, 0.62];
    const now = ctx.currentTime + 0.02;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.24, now);
    masterGain.connect(ctx.destination);

    // Subtle slap-back delay for warm acoustic resonance
    const delay = ctx.createDelay(0.4);
    delay.delayTime.setValueAtTime(0.18, now);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.22, now);
    delay.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFeedback.connect(masterGain);

    notesHz.forEach((freq, idx) => {
      const t0 = now + (startOffsets[idx] ?? idx * 0.14);
      const duration = idx === notesHz.length - 1 ? 0.9 : 0.48;

      const oscSine = ctx.createOscillator();
      const oscTri = ctx.createOscillator();
      const env = ctx.createGain();

      oscSine.type = "sine";
      oscSine.frequency.setValueAtTime(freq, t0);

      oscTri.type = "triangle";
      oscTri.frequency.setValueAtTime(freq * 2, t0);

      const triMix = ctx.createGain();
      triMix.gain.setValueAtTime(0.16, t0);

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(idx === notesHz.length - 1 ? 0.85 : 0.65, t0 + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

      oscSine.connect(env);
      oscTri.connect(triMix);
      triMix.connect(env);

      env.connect(masterGain);
      env.connect(delay);

      oscSine.start(t0);
      oscTri.start(t0);
      oscSine.stop(t0 + duration + 0.04);
      oscTri.stop(t0 + duration + 0.04);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2000);
  } catch {
    // Audio playback blocked or unsupported; fail silently.
  }
}
