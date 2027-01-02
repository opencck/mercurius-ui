// The connection to the agent: one link at a time, dialled again after a break with a pause that doubles from 1 s to
// a minute. A refusal of the device (401, 403) stops it for good. The texts of the link go to the listener as they are:
// what they mean is the caller's (AppClient reads them as JSON-RPC).
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// ref: services/web/src/connection.ts@b98385e (Connection) — moved here from the web app and the desktop client, which held
//      the same copy; the frames of the WebSocket API are no longer parsed here

/** pending — the device is let in but waits for the owner's approval: no calls until the server closes the link */
export type State = 'idle' | 'connecting' | 'online' | 'pending' | 'offline' | 'refused';

/** the status of a device that waits for the owner's approval */
export const PENDING = 'pending';

export interface LinkEvents {
  /** The link is up; status — what the server said of the device (`pending`: waits for approval, no calls yet). */
  open(status?: string): void;
  message(text: string): void;
  /** The link is gone; refused — 401 (the device is revoked) or 403 (refused for good, the device is kept). */
  closed(refused?: number): void;
}

export interface Link {
  /** false — the text did not leave (too big, not ready) */
  send(text: string): boolean;
  close(): void;
}

/** Dials the agent; `key` is the credential of the dial (an `mk_` key; '' for a device). */
export type Dial = (url: string, key: string, events: LinkEvents) => Link;

export interface ConnectionListener {
  state(state: State, detail?: string): void;
  text(text: string): void;
}

export interface Clock {
  /** Calls fn after ms; the result cancels it. */
  later(ms: number, fn: () => void): () => void;
}

export const systemClock: Clock = {
  later(ms, fn) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
};

/** Why the own link of the app went. */
export const LOSS = ['silent', 'network', 'closed'] as const;
export type LossWord = (typeof LOSS)[number];

export const FIRST_PAUSE = 1_000;
export const MAX_PAUSE = 60_000;

export class Connection {
  private link: Link | null = null;
  private generation = 0;
  private online = false;
  /** the link is up for a device that waits for approval */
  private waiting = false;
  private pause = FIRST_PAUSE;
  private cancelRetry: (() => void) | null = null;
  private target: { url: string; key: string; dial: Dial } | null = null;

  /**
   * @param resetOnOpen the pause starts over when a link opens; false — only on confirm(), when the caller found the
   *        link usable (a server that lets the device in but refuses its hello is not dialled every second)
   */
  constructor(
    private readonly dial: Dial,
    private readonly listener: ConnectionListener,
    private readonly clock: Clock = systemClock,
    private readonly resetOnOpen = true,
  ) {}

  /** The link works: the next break waits the first pause again. */
  confirm(): void {
    this.pause = FIRST_PAUSE;
  }

  /** @param dial how to reach the agent for this account; the one given to the constructor by default */
  start(url: string, key: string, dial: Dial = this.dial): void {
    this.stop(false);
    this.target = { url, key, dial };
    this.pause = FIRST_PAUSE;
    this.connect();
  }

  stop(report = true): void {
    this.generation++;
    this.target = null;
    this.online = false;
    this.waiting = false;
    this.cancelRetry?.();
    this.cancelRetry = null;
    const link = this.link;
    this.link = null;
    link?.close();
    if (report) {
      this.listener.state('idle');
    }
  }

  get isOnline(): boolean {
    return this.online;
  }

  /** Sends a text; false when there is no link to the agent right now. */
  send(text: string): boolean {
    if (!this.online || this.link === null) {
      return false;
    }
    return this.link.send(text);
  }

  /** Drops the current link and dials again after the usual pause (a link that stopped answering). */
  restart(): void {
    const link = this.link;
    if (link !== null && this.target !== null) {
      this.closed(this.generation, undefined, 'silent');
      link.close();
    }
  }

  private connect(): void {
    const target = this.target;
    if (target === null) {
      return;
    }
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    this.listener.state('connecting');
    this.link = target.dial(target.url, target.key, {
      open: (status) => {
        if (current() && status === PENDING) {
          // the server closes the link once the device is approved: the next dial does not wait
          this.waiting = true;
          this.listener.state('pending');
          return;
        }
        if (current()) {
          this.online = true;
          if (this.resetOnOpen) {
            this.pause = FIRST_PAUSE;
          }
          this.listener.state('online');
        }
      },
      message: (text) => {
        if (current()) {
          this.listener.text(text);
        }
      },
      closed: (refused) => this.closed(generation, refused),
    });
  }

  /**
   * Why the link went, in a word: the agent did not answer, it could not be reached, or it closed a link that worked.
   *
   * spec: brief/connections.md#причина-потери-связи (main repository)
   */
  private closed(generation: number, refused: number | undefined, why?: LossWord): void {
    if (generation !== this.generation) {
      return;
    }
    this.generation++;
    this.link = null;
    const reason = why ?? (this.online || this.waiting ? 'closed' : 'network');
    this.online = false;
    if (this.waiting) {
      this.waiting = false;
      this.pause = FIRST_PAUSE;
    }
    if (refused === 401 || refused === 403) {
      this.target = null;
      this.listener.state('refused', String(refused));
      return;
    }
    this.listener.state('offline', reason);
    const pause = this.pause;
    this.pause = Math.min(this.pause * 2, MAX_PAUSE);
    this.cancelRetry = this.clock.later(pause, () => {
      this.cancelRetry = null;
      this.connect();
    });
  }
}
