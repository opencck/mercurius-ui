// Holding the space bar to dictate, as a machine of states fed with the key events and their times: the first press
// types its space as always, so fast typing is never touched; the repeats of a held key type nothing more; once the key
// is held long enough the space it typed is taken back and the recording starts; letting it go stops it; a recording
// shorter than words is dropped; the window losing the focus — the key-up will never come — cancels it. Pure: the
// caller does the actions.
// spec: brief/client-app.md#голос-в-клиентском-приложении (main repository) — диктовка удержанием пробела
// Образца в hermes нет: там диктовка включается нажатием, без удержания (apps/desktop/src/lib/keybinds/actions.ts@e96221fa:L150).

/** how long the space bar is held before the recording starts */
export const HOLD_MS = 500;
/** a recording shorter than this is a slip of the finger, not words */
export const MIN_RECORD_MS = 500;

export type HoldEvent = { type: 'down' | 'up' | 'blur'; at: number; repeat?: boolean };
export type HoldAction = 'eraseSpace' | 'start' | 'stop' | 'cancel';
export type HoldState =
  | { phase: 'idle' }
  /** the key is down since `since`, its space typed, not long enough yet */
  | { phase: 'pressed'; since: number }
  /** recording since `since` */
  | { phase: 'recording'; since: number };

export const IDLE: HoldState = Object.freeze({ phase: 'idle' });

/** The next state, the actions to do and whether the key event is to be swallowed (no character typed). */
export function holdStep(s: HoldState, e: HoldEvent): { state: HoldState; actions: HoldAction[]; swallow: boolean } {
  switch (e.type) {
    case 'blur':
      return { state: IDLE, actions: s.phase === 'recording' ? ['cancel'] : [], swallow: false };
    case 'up':
      if (s.phase === 'recording') {
        return { state: IDLE, actions: [e.at - s.since < MIN_RECORD_MS ? 'cancel' : 'stop'], swallow: true };
      }
      return { state: IDLE, actions: [], swallow: false };
    case 'down':
      if (s.phase === 'idle') {
        // a repeat with nothing pressed (the window got the focus mid-hold) starts nothing
        return e.repeat === true ? { state: s, actions: [], swallow: true } : { state: { phase: 'pressed', since: e.at }, actions: [], swallow: false };
      }
      if (s.phase === 'pressed' && e.at - s.since >= HOLD_MS) {
        return { state: { phase: 'recording', since: e.at }, actions: ['eraseSpace', 'start'], swallow: true };
      }
      return { state: s, actions: [], swallow: true };
  }
}
