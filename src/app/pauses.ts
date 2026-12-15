// The pauses of a dictation: the loudness of the microphone, read every few tens of milliseconds, cuts the recording
// into pieces at the pauses of speech, so each piece is recognised while the person still speaks and its text comes
// into the input at once. A piece is at least MIN_SEGMENT_MS long: a dictation asks the server for no more than a few
// recognitions a minute (each spends the models of speech of the owner of the agent). The level of speech follows the
// noise of the room: the first reading is the room (the recording starts before the person speaks), a quieter one
// lowers it at once, a louder one that is not speech raises it slowly — a hum that stays is not speech.
// spec: brief/client-app.md#диктовка-удержанием-пробела (main repository)

/** silence this long after speech ends a piece; the cut goes in its middle (pieces.ts), so a short one is safe */
// ref: references/hermes-agent/tools/transcription_local.py@e96221fa:L233 (_VAD_MIN_SILENCE_MS_DEFAULT) — 500 ms of
//      silence is a pause between phrases
export const PAUSE_MS = 500;
/** the shortest piece: at most 60000 / MIN_SEGMENT_MS recognitions a minute */
export const MIN_SEGMENT_MS = 3000;
/** voice in a piece before it counts as speech */
export const MIN_SPEECH_MS = 400;
/** the quietest level that is ever speech (RMS of samples in −1…1) */
const MIN_LEVEL = 0.015;
/** speech is this many times louder than the noise of the room */
const OVER_NOISE = 2.5;
/** how fast the noise of the room follows a louder level that is not speech */
const NOISE_RISE = 0.01;

export type PauseState = { floor: number | null; began: number; last: number; speech: number; silence: number };

export const pausesFrom = (at: number): PauseState => ({ floor: null, began: at, last: at, speech: 0, silence: 0 });

/** Whether the piece so far has speech in it: a piece without it is not worth recognising. */
export const spoke = (s: PauseState): boolean => s.speech >= MIN_SPEECH_MS;

/** One reading of the level at `at`; `cut` — a piece ends in the pause of `pause` ms that ends at `at`. */
export function pauseStep(s: PauseState, at: number, level: number): { state: PauseState; cut: boolean; pause: number } {
  const dt = Math.max(0, at - s.last);
  const room = s.floor ?? level;
  const loud = level > Math.max(MIN_LEVEL, room * OVER_NOISE);
  const floor = level < room ? level : loud ? room : room + (level - room) * NOISE_RISE;
  const speech = loud ? s.speech + dt : s.speech;
  const silence = loud ? 0 : s.silence + dt;
  if (at - s.began >= MIN_SEGMENT_MS && speech >= MIN_SPEECH_MS && silence >= PAUSE_MS) {
    return { state: { floor, began: at, last: at, speech: 0, silence: 0 }, cut: true, pause: silence };
  }
  return { state: { floor, began: s.began, last: at, speech, silence }, cut: false, pause: 0 };
}
