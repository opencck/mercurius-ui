// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createImages, isImage, isImageType } from '../../src/app/images.js';

const tick = () => new Promise(r => setTimeout(r, 0));

describe('pictures of a chat', () => {
  it('shows only picture types', () => {
    expect(isImageType('image/png')).toBe(true);
    expect(isImageType('image/svg+xml')).toBe(false);
    expect(isImageType('text/html')).toBe(false);
  });

  it('asks one ticket per file, gives a blob address, and revokes them on clear', async () => {
    const tickets: string[] = [];
    const revoked: string[] = [];
    let n = 0;
    const images = createImages(
      (chat, file) => {
        tickets.push(chat + '/' + file);
        return Promise.resolve('/api/app/files/t' + file);
      },
      (path) => Promise.resolve(path.endsWith('bad') ? null : new Blob(['x'], { type: 'image/png' })),
      { make: () => 'blob:u' + ++n, revoke: (u) => revoked.push(u) },
    );

    expect(images.url('c', '1')).toBeNull();
    expect(images.url('c', '1')).toBeNull();
    await tick();
    expect(images.url('c', '1')).toBe('blob:u1');
    expect(images.resolver('c')('attachment:1')).toBe('blob:u1');
    expect(images.resolver('c')('https://evil.example/a.png')).toBeNull();
    images.url('c', 'bad');
    await tick();
    expect(images.url('c', 'bad')).toBeNull();
    expect(tickets).toEqual(['c/1', 'c/bad']);

    images.clear();
    expect(revoked).toEqual(['blob:u1']);
  });

  it('tells a picture by its type, or by its name without one', () => {
    expect(isImage('a.bin', 'image/png')).toBe(true);
    expect(isImage('a.svg', 'image/svg+xml')).toBe(false);
    expect(isImage('photo.JPG', null)).toBe(true);
    expect(isImage('notes.txt', null)).toBe(false);
  });

  it('keeps a picture used again over one not used since', async () => {
    let made = 0;
    const revoked: string[] = [];
    const images = createImages((_c, f) => Promise.resolve('/t/' + f), () => Promise.resolve(new Blob(['x'], { type: 'image/png' })), {
      make: () => 'blob:' + String(made++),
      revoke: (u: string) => { revoked.push(u); },
    });
    images.url('c', 'first');
    await tick();
    for (let i = 0; i < 63; i++) {
      images.url('c', 'f' + String(i));
    }
    await tick();
    expect(images.url('c', 'first')).toBe('blob:0');
    images.url('c', 'one-more');
    await tick();
    expect(revoked).not.toContain('blob:0');
    expect(images.url('c', 'first')).toBe('blob:0');
  });
});
