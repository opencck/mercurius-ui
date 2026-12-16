import { describe, expect, it, vi } from 'vitest';
import { hasFiles, useFileDrop } from '../../src/app/drop.js';

type FakeDrag = DragEvent & { prevented: boolean };

/** A drag event as the zone reads it: the types of the transfer, its files, preventDefault. */
function drag(types: string[], files: File[] = []): FakeDrag {
  const e = {
    prevented: false,
    dataTransfer: { types, files, dropEffect: 'none' },
    preventDefault() {
      e.prevented = true;
    },
  };
  return e as unknown as FakeDrag;
}

const file = (name: string): File => new File(['x'], name);

describe('drop zone for files', () => {
  it('tells files from other drags', () => {
    expect(hasFiles(drag(['Files']).dataTransfer)).toBe(true);
    expect(hasFiles(drag(['text/plain']).dataTransfer)).toBe(false);
    expect(hasFiles(null)).toBe(false);
  });

  it('stays lit while the pointer moves over the children of the zone', () => {
    const zone = useFileDrop({ enabled: () => true, onFiles: vi.fn() });
    zone.on.dragenter(drag(['Files']));
    zone.on.dragenter(drag(['Files']));
    zone.on.dragleave(drag(['Files']));
    expect(zone.dragging.value).toBe(true);
    zone.on.dragleave(drag(['Files']));
    expect(zone.dragging.value).toBe(false);
  });

  it('gives the dropped files and copies them', () => {
    const onFiles = vi.fn();
    const zone = useFileDrop({ enabled: () => true, onFiles });
    const over = drag(['Files']);
    zone.on.dragenter(drag(['Files']));
    zone.on.dragover(over);
    expect(over.prevented).toBe(true);
    expect(over.dataTransfer?.dropEffect).toBe('copy');
    const dropped = drag(['Files'], [file('a.txt'), file('b.png')]);
    zone.on.drop(dropped);
    expect(dropped.prevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.txt' }), expect.objectContaining({ name: 'b.png' })]);
    expect(zone.dragging.value).toBe(false);
  });

  it('leaves a drag of a pane or of text alone', () => {
    const onFiles = vi.fn();
    const zone = useFileDrop({ enabled: () => true, onFiles });
    const over = drag(['text/plain']);
    zone.on.dragenter(drag(['text/plain']));
    zone.on.dragover(over);
    zone.on.drop(drag(['text/plain']));
    expect(over.prevented).toBe(false);
    expect(zone.dragging.value).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('drops nothing after Esc, and takes the next drag again', () => {
    const onFiles = vi.fn();
    const zone = useFileDrop({ enabled: () => true, onFiles });
    zone.on.dragenter(drag(['Files']));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(zone.dragging.value).toBe(false);
    zone.on.drop(drag(['Files'], [file('a.txt')]));
    expect(onFiles).not.toHaveBeenCalled();
    zone.on.dragenter(drag(['Files']));
    zone.on.drop(drag(['Files'], [file('b.txt')]));
    expect(onFiles).toHaveBeenCalledTimes(1);
    zone.stop();
  });

  it('does nothing when the zone is off', () => {
    const onFiles = vi.fn();
    const zone = useFileDrop({ enabled: () => false, onFiles });
    const over = drag(['Files']);
    zone.on.dragenter(drag(['Files']));
    zone.on.dragover(over);
    zone.on.drop(drag(['Files'], [file('a.txt')]));
    expect(over.prevented).toBe(false);
    expect(zone.dragging.value).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });

  // spec: brief/client-app.md#перенос-картинки-в-другой-чат (main repository)
  it('takes a picture of another chat under its own name, and not a picture of the same chat', () => {
    document.body.innerHTML = '<div data-chat-pane="ws:c1"><img alt="layout.png"></div>';
    const img = document.querySelector('img')!;
    const onFiles = vi.fn();
    const [own, other] = ['ws:c1', 'ws:c2'].map(c => useFileDrop({ enabled: () => true, chat: () => c, onFiles }));
    img.dispatchEvent(new Event('dragstart', { bubbles: true }));
    const over = drag(['text/uri-list', 'Files']);
    own!.on.dragenter(drag(['Files']));
    own!.on.dragover(over);
    own!.on.drop(drag(['Files'], [file('1f3b.png')]));
    expect([own!.dragging.value, over.prevented, onFiles.mock.calls.length]).toEqual([false, false, 0]);

    other!.on.dragenter(drag(['Files']));
    expect(other!.dragging.value).toBe(true);
    other!.on.drop(drag(['Files'], [file('1f3b.png')]));
    expect(onFiles.mock.calls[0]![0]).toMatchObject([{ name: 'layout.png' }]);

    // the picture left the page before the drag ended: no dragend comes, the next drag is of the system
    window.dispatchEvent(new Event('pointermove'));
    own!.on.drop(drag(['Files'], [file('a.txt')]));
    expect(onFiles.mock.calls[1]![0]).toMatchObject([{ name: 'a.txt' }]);
    document.body.innerHTML = '';
  });
});
