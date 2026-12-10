// The socket the protocol needs, in its own terms: the browser `WebSocket`, Node's global `WebSocket` and the `ws`
// library of the Electron main process all fit it through a small opener. No DOM types: the main process compiles
// this module without them.
// spec: brief/client-app.md#носители-и-возможности (main repository) — the transport is the carrier's

export interface SocketHandlers {
  /** The socket is open; `protocol` — the subprotocol the server chose ('' when none). */
  open(protocol: string): void;
  text(data: string): void;
  /** A binary message: a chat device opens no streams, so the caller treats it as a broken protocol. */
  binary(): void;
  closed(): void;
}

export interface TextSocket {
  send(text: string): void;
  close(): void;
}

/** Opens a socket to `url` asking for `subprotocol`; the events come to `handlers`, never before it returns. */
export type OpenSocket = (url: string, subprotocol: string, handlers: SocketHandlers) => TextSocket;

/** What the opener uses of a WebSocket: the standard surface shared by browsers and Node 22. */
export interface WebSocketLike {
  readonly protocol: string;
  binaryType: string;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'message' | 'close' | 'error', listener: (event: { data?: unknown }) => void): void;
}

export type WebSocketConstructor = new (url: string, protocols: string | string[]) => WebSocketLike;

/** An opener over a standard WebSocket constructor: `WebSocket` of the page, or Node's global one. */
export function webSocketOpener(Socket: WebSocketConstructor): OpenSocket {
  return (url, subprotocol, handlers) => {
    const socket = new Socket(url, subprotocol);
    socket.binaryType = 'arraybuffer';
    let closed = false;
    const close = (): void => {
      if (!closed) {
        closed = true;
        handlers.closed();
      }
    };
    socket.addEventListener('open', () => handlers.open(socket.protocol));
    socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') {
        handlers.text(event.data);
      } else {
        handlers.binary();
      }
    });
    socket.addEventListener('close', close);
    socket.addEventListener('error', close);
    return {
      send: (text) => socket.send(text),
      close: () => socket.close(),
    };
  };
}
