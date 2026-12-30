// The last write of a layout of each session, whichever view made it: the view that opens next waits for it before it
// reads, or it would show the layout as it was.
// spec: brief/client-app.md#раскладка-панелей (main repository)
import type { Session } from '../app/session.js';

export const lastWrites = new WeakMap<Session, Promise<number | null>>();
