// The protocol core of the client app: no Vue and no DOM types, so the page and the Electron main process share it.
// spec: brief/client-app.md#носители-и-возможности (main repository)
export * from './api.js';
export * from './client.js';
export * from './connection.js';
export * from './events.js';
export { bool, int, isObj, optStr, parseObject, str, utf8Length, type Obj } from './guard.js';
export * from './handshake.js';
export * from './invite.js';
export * from './rpc.js';
export * from './socket.js';
export * from './manage.js';
export * from './windows.js';
export * from './jobs.js';
export * from './daemons.js';
export * from './subagents.js';
export * from './explorer.js';
export * from './git.js';
export * from './machines.js';
export * from './browser.js';
