// The commit a file of now is to be compared with: asked for in the history, taken by the tab of the file. It is no part
// of a layout.
// spec: brief/client-app.md#панель-истории (main repository)
import { shallowReactive } from 'vue';
import { isHash } from '../protocol/git.js';

/** `from` — the name the file had in that commit, a path of the repository */
export type Compared = { hash: string; from: string };
const asked = new WeakMap<object, Map<string, Compared>>();

const mapOf = (session: object): Map<string, Compared> => {
  const at = asked.get(session) ?? shallowReactive(new Map<string, Compared>());
  asked.set(session, at);
  return at;
};
export function compareWith(session: object, source: string, path: string, to: Compared): void {
  if (isHash(to.hash)) {
    mapOf(session).set(source + '\n' + path, to);
  }
}
/** What the tab of a file was asked for, once: the asking is over when it is taken. */
export function takeCompared(session: object, source: string, path: string): Compared | null {
  const [at, key] = [mapOf(session), source + '\n' + path];
  const got = at.get(key) ?? null;
  if (got !== null) {
    at.delete(key);
  }
  return got;
}
