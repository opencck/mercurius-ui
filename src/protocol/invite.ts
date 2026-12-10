// The invite line of the server (`mdc1.`), the spelling of the server address that both sides sign, and the checks
// of the instance key and the one-time code.
// spec: brief/client-app.md#вход-в-клиентское-приложение (main repository)
// ref: clients/desktop/electron/device.ts@145757f (parseInvite, audience) — the same rules without node:crypto and
//      Buffer, so the browser and the Electron main process share them; the vectors are shared (test/testdata/handshake.json)
import { isObj } from './guard.js';

export type Invite = { server: string; serverKey: string; code: string };

/** The longest invite line read: the address, the key and the code fit far below it. */
const MAX_LINE = 2000;

export const validServerKey = (key: string): boolean => /^SHA256:[0-9a-f]{64}$/.test(key);
export const validCode = (code: string): boolean => /^[A-Z2-7]{32}$/.test(code);

/** The address of the server in one spelling: ws/http → http, wss/https → https, host in lower case, port if not default. */
export function audience(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return '';
  }
  const scheme = url.protocol === 'ws:' || url.protocol === 'http:' ? 'http' : 'https';
  const port = url.port;
  const keep = port !== '' && !(scheme === 'http' && port === '80') && !(scheme === 'https' && port === '443');
  return `${scheme}://${url.hostname.toLowerCase()}${keep ? ':' + port : ''}`;
}

/** The line `bin/desktop-code.php` and `devices.invite` give: `mdc1.` and base64url of {server, key, code}; null — anything else. */
export function parseInvite(line: string): Invite | null {
  const t = line.trim();
  if (!t.startsWith('mdc1.') || t.length > MAX_LINE) {
    return null;
  }
  try {
    const binary = atob(t.slice(5).replace(/-/g, '+').replace(/_/g, '/'));
    const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
    if (!isObj(v)) {
      return null;
    }
    const { server, key, code } = v;
    return typeof server === 'string' && typeof key === 'string' && typeof code === 'string' && validServerKey(key) && validCode(code)
      && /^(https?|wss?):\/\//i.test(server) && audience(server) !== ''
      ? { server, serverKey: key, code }
      : null;
  } catch {
    return null;
  }
}
