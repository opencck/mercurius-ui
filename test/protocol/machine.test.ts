import { describe, expect, it } from 'vitest';
import { decodeMachineCode } from '../../src/protocol/api.js';

describe('a code to connect this computer', () => {
  it('takes only a whole answer with the pinned key of the agent', () => {
    const ok = { code: 'c0de', server: 'https://a.example', serverKey: 'SHA256:' + 'a'.repeat(64), expires: '2026-12-11T12:00:00Z' };
    expect(decodeMachineCode(ok)).toEqual(ok);
    expect(decodeMachineCode({ ...ok, serverKey: 'SHA256:xyz' })).toBeNull();
    expect(decodeMachineCode({ ...ok, server: 'javascript:alert(1)' })).toBeNull();
    expect(decodeMachineCode({ ...ok, code: '' })).toBeNull();
    expect(decodeMachineCode(null)).toBeNull();
  });
});
