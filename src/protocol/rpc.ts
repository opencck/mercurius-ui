// JSON-RPC 2.0 over a link of texts: numbered calls with a deadline each, notifications to a handler, requests of the
// server answered "method not found" (the client app takes no requests from the server), every pending call rejected
// when the link is gone.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// ref: references/hermes-agent/apps/shared/src/json-rpc-channel.ts@e96221f:L292-L360 (request), L684-L690
//      (rejectAllPending) — a map of pending calls with a timer each, all rejected when the connection goes; the
//      deadline here is 30 s, not 120 s: a call of this protocol answers at once, a long run streams events instead
import { systemClock, type Clock } from './connection.js';
import { int, isObj, parseObject, str } from './guard.js';

/** codes of the server (AppProtocol) and of JSON-RPC */
export const RPC_INVALID_PARAMS = -32602;
export const RPC_METHOD_NOT_FOUND = -32601;
export const RPC_FORBIDDEN = -32003;
export const RPC_NOT_FOUND = -32004;
export const RPC_LIMIT = -32005;
/** codes of this client: the call did not get an answer */
export const RPC_CLOSED = -1;
export const RPC_TIMEOUT = -2;

export const CALL_TIMEOUT = 30_000;
const MAX_MESSAGE = 1000;

export class RpcError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
    this.name = 'RpcError';
  }

  /** The call may have reached the server or not: the link broke or the answer did not come in time. */
  get unanswered(): boolean {
    return this.code === RPC_CLOSED || this.code === RPC_TIMEOUT;
  }
}

export interface RpcOptions {
  /** sends a text over the link; false — it did not leave */
  send(text: string): boolean;
  /** a notification of the server */
  notify(method: string, params: unknown): void;
  clock?: Clock;
  timeout?: number;
}

type Pending = { resolve(v: unknown): void; reject(e: RpcError): void; cancel(): void };

export class RpcClient {
  private next = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly clock: Clock;
  private readonly timeout: number;

  constructor(private readonly options: RpcOptions) {
    this.clock = options.clock ?? systemClock;
    this.timeout = options.timeout ?? CALL_TIMEOUT;
  }

  get waiting(): number {
    return this.pending.size;
  }

  call(method: string, params?: Record<string, unknown>, timeout = this.timeout): Promise<unknown> {
    const id = ++this.next;
    return new Promise<unknown>((resolve, reject) => {
      const text = JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
      if (!this.options.send(text)) {
        reject(new RpcError(RPC_CLOSED, 'not connected'));
        return;
      }
      const cancel = this.clock.later(timeout, () => {
        if (this.pending.delete(id)) {
          reject(new RpcError(RPC_TIMEOUT, 'no answer in time'));
        }
      });
      this.pending.set(id, { resolve, reject, cancel });
    });
  }

  /** One text of the link; anything that is not JSON-RPC 2.0 is dropped. */
  receive(text: string): void {
    const m = parseObject(text);
    if (m === null || m.jsonrpc !== '2.0') {
      return;
    }
    if (typeof m.method === 'string') {
      if (m.id === undefined) {
        if (m.method.length <= 64) {
          this.options.notify(m.method, m.params);
        }
        return;
      }
      // the closed list of a chat device: nothing the server may run here
      if (typeof m.id === 'string' || typeof m.id === 'number' || m.id === null) {
        this.options.send(JSON.stringify({ jsonrpc: '2.0', id: typeof m.id === 'string' ? m.id.slice(0, 128) : m.id, error: { code: RPC_METHOD_NOT_FOUND, message: 'method not found' } }));
      }
      return;
    }
    const id = int(m.id, 1);
    const call = id === null ? undefined : this.pending.get(id);
    if (id === null || call === undefined) {
      return;
    }
    this.pending.delete(id);
    call.cancel();
    if ('error' in m) {
      const e = m.error;
      const code = isObj(e) ? int(e.code) : null;
      const message = isObj(e) ? str(e.message, MAX_MESSAGE) ?? (typeof e.message === 'string' ? e.message.slice(0, MAX_MESSAGE) : '') : '';
      call.reject(new RpcError(code ?? -32603, message));
      return;
    }
    call.resolve(m.result);
  }

  /** The link is gone: every pending call is rejected, so nobody waits for an answer that will not come. */
  close(): void {
    const calls = [...this.pending.values()];
    this.pending.clear();
    for (const call of calls) {
      call.cancel();
      call.reject(new RpcError(RPC_CLOSED, 'the link is gone'));
    }
  }
}
