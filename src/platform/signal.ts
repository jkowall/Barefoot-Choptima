/**
 * The signal when a timer reaches its minimum: a short tone and a vibration where the device
 * allows. Both are local: no file is fetched, so nothing leaves the device. Browsers start audio
 * only after a user gesture, so `primeSignal` is called from the tap that starts a timer.
 */
let audio: AudioContext | undefined;

function audioContext(): AudioContext | undefined {
  if (audio !== undefined) return audio;
  const Context = globalThis.AudioContext as typeof AudioContext | undefined;
  if (Context === undefined) return undefined;
  try {
    audio = new Context();
  } catch {
    return undefined;
  }
  return audio;
}

/** Called from a tap, so a later tone is allowed to play. */
export function primeSignal(): void {
  const context = audioContext();
  if (context !== undefined && context.state === "suspended") void context.resume().catch(() => undefined);
}

function tone(context: AudioContext, startOffset: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  const start = context.currentTime + startOffset;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.3);
}

/** Two short tones and a vibration. Silently does nothing where the device offers neither. */
export function signalMinimumReached(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Vibration is optional.
  }
  const context = audio;
  if (context === undefined || context.state !== "running") return;
  try {
    tone(context, 0);
    tone(context, 0.35);
  } catch {
    // Sound is optional.
  }
}
