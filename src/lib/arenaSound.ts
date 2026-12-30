/** Clash Royale interface sounds, played through Web Audio so taps respond without delay. */
export type ArenaSound =
  | "press" | "tab" | "tick" | "card" | "open" | "close" | "swipe" | "coins" | "ready" | "denied" | "crown";

const FILES: Record<ArenaSound, string> = {
  press: "press.wav",
  tab: "tab.wav",
  tick: "tick.wav",
  card: "card.wav",
  open: "open.wav",
  close: "close.wav",
  swipe: "swipe.wav",
  coins: "coins.mp3",
  ready: "ready.mp3",
  denied: "denied.mp3",
  crown: "crown.mp3",
};

const MASTER_GAIN = 0.5;
const REPEAT_GUARD_MS = 45;
const RATE = 32000;

const buffers = new Map<ArenaSound, AudioBuffer>();
let context: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let primed = false;
/** Nothing sounds before the first tap or key; cues queued on a waiting device would all go off at once. */
let unlocked = false;
let lastPlayedAt = 0;

export function setArenaSoundEnabled(next: boolean) {
  enabled = next;
  if (next) primeArenaSounds();
}

/** Downloads and decodes every clip once. Decoding offline needs no user gesture. */
export function primeArenaSounds() {
  if (primed || !enabled || typeof OfflineAudioContext === "undefined") return;
  primed = true;
  const decoder = new OfflineAudioContext(1, 1, RATE);
  for (const [name, file] of Object.entries(FILES) as [ArenaSound, string][]) {
    void fetch("/sfx/" + file)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(file))))
      .then((data) => decoder.decodeAudioData(data))
      .then((buffer) => buffers.set(name, buffer))
      .catch(() => {
        // A missing clip only means that one action stays silent.
      });
  }
  // Opening the sound device blocks the page for over 100 ms, so it happens now and not on the first tap.
  openContext();
}

function openContext() {
  if (context || typeof AudioContext === "undefined") return;
  context = new AudioContext({ latencyHint: "interactive" });
  master = context.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(context.destination);
}

/** Browsers allow audio only after a gesture, so call this from pointer, key and click handlers. */
export function unlockArenaAudio() {
  if (!enabled) return;
  unlocked = true;
  openContext();
  if (context && context.state !== "running") void context.resume().catch(() => {});
}

export function playArenaSound(name: ArenaSound, volume = 1) {
  if (!enabled || !unlocked || !context || !master) return;
  const buffer = buffers.get(name);
  const now = performance.now();
  // A label click also fires a click on its input; play that pair once.
  if (!buffer || now - lastPlayedAt < REPEAT_GUARD_MS) return;
  lastPlayedAt = now;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 0.97 + Math.random() * 0.06;
  gain.gain.value = volume;
  source.connect(gain).connect(master);
  source.start();
}

type SoundTarget = Pick<Element, "closest">;
export type ArenaCue = { sound: ArenaSound; volume: number; interactive: boolean };

const CONTROL = "button, a[href], summary, label, select, input, textarea, [role='button'], [role='tab'], [role='option'], [role='switch']";
const CARD = ".ri-card, .ri-deck-tile, .ri-fan-arc-card, .ri-cmd-card-chip, .ri-rt-catalog-card";

/** Picks the cue for a click from what the element does. Read before the click changes its state. */
export function arenaCueFor(target: SoundTarget): ArenaCue {
  const cue = (sound: ArenaSound, volume = 1): ArenaCue => ({ sound, volume, interactive: true });

  const control = target.closest(CONTROL);
  if (!control) {
    return target.closest(CARD) ? cue("card") : { sound: "tick", volume: 0.3, interactive: false };
  }
  const chosen = control.getAttribute("data-sfx");
  if (chosen && Object.hasOwn(FILES, chosen)) return cue(chosen as ArenaSound);

  if (control.matches("summary")) {
    return cue(control.closest("details")?.hasAttribute("open") ? "close" : "open");
  }
  const expanded = control.getAttribute("aria-expanded");
  if (expanded) return cue(expanded === "true" ? "close" : "open");
  if (/^(close|dismiss|cancel)/i.test(control.getAttribute("aria-label") ?? "")) return cue("close");
  if (control.closest("nav") || control.matches("[role='tab']")) return cue("tab");
  if (control.matches("[role='switch'], [role='option'], [aria-pressed], label, input, textarea, select")) return cue("tick");
  if (control.closest(CARD)) return cue("card");
  return cue("press");
}
