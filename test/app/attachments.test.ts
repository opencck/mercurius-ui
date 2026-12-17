import { describe, expect, it } from 'vitest';
import { useAttachments } from '../../src/app/attachments.js';
import { MAX_UPLOAD } from '../../src/app/session.js';

const file = (name: string, size = 3): File => {
  const f = new File(['x'], name, { type: 'text/plain' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('files attached to a message', () => {
  it('takes files up to the limit of a message', () => {
    const a = useAttachments({ canAttach: () => true, max: () => 2 });
    a.take([file('a'), file('b'), file('c')]);
    expect(a.files.value.map(f => f.name)).toEqual(['a', 'b']);
    expect(a.problem.value).toContain('2');
  });

  it('refuses an empty file (a folder) and one over the bound, and keeps the rest', () => {
    const a = useAttachments({ canAttach: () => true, max: () => 10 });
    a.take([file('folder', 0), file('big', MAX_UPLOAD + 1), file('ok')]);
    expect(a.files.value.map(f => f.name)).toEqual(['ok']);
    expect(a.problem.value).toContain('big');
  });

  it('takes a file up to the bound the agent says', () => {
    const a = useAttachments({ canAttach: () => true, max: () => 10, maxSize: () => 2_000_000_000 });
    a.take([file('film', 1_900_000_000), file('too', 2_000_000_001)]);
    expect(a.files.value.map(f => f.name)).toEqual(['film']);
    expect(a.problem.value).toContain('2000 MB');
  });

  it('takes nothing where the carrier cannot send files', () => {
    const a = useAttachments({ canAttach: () => false, max: () => 10 });
    a.take([file('a')]);
    expect(a.files.value).toEqual([]);
  });

  it('removes one and clears all', () => {
    const a = useAttachments({ canAttach: () => true, max: () => 10 });
    a.take([file('a'), file('b')]);
    a.remove(0);
    expect(a.files.value.map(f => f.name)).toEqual(['b']);
    a.clear();
    expect(a.files.value).toEqual([]);
    expect(a.problem.value).toBe('');
  });
});
