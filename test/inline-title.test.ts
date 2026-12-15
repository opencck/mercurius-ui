import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import InlineTitle from '../src/components/InlineTitle.vue';

afterEach(() => {
  document.body.innerHTML = '';
});

const edit = (value = 'Console 6') => mount(InlineTitle, { props: { value, max: 120 }, attachTo: document.body });

describe('a title edited in place', () => {
  it('takes the focus with the whole title selected', () => {
    const view = edit();
    const input = view.get('input').element as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 9]);
    expect(input.maxLength).toBe(120);
  });

  it('saves a new title on Enter, trimmed', async () => {
    const view = edit();
    await view.get('input').setValue('  Deploy  ');
    await view.get('input').trigger('keydown', { key: 'Enter' });
    expect(view.emitted('save')).toEqual([['Deploy']]);
    expect(view.emitted('cancel')).toBeUndefined();
  });

  it('cancels on Esc, on an empty title and on the same title', async () => {
    const esc = edit();
    await esc.get('input').setValue('Other');
    await esc.get('input').trigger('keydown', { key: 'Escape' });
    expect(esc.emitted('cancel')).toHaveLength(1);
    expect(esc.emitted('save')).toBeUndefined();

    const empty = edit();
    await empty.get('input').setValue('   ');
    await empty.get('input').trigger('keydown', { key: 'Enter' });
    expect(empty.emitted('cancel')).toHaveLength(1);

    const same = edit();
    await same.get('input').trigger('keydown', { key: 'Enter' });
    expect(same.emitted('cancel')).toHaveLength(1);
  });

  it('saves when the focus leaves, once', async () => {
    const view = edit();
    await view.get('input').setValue('Logs');
    await view.get('input').trigger('keydown', { key: 'Enter' });
    await view.get('input').trigger('blur');
    expect(view.emitted('save')).toEqual([['Logs']]);
  });

  it('keeps a click inside from reaching what is under it', async () => {
    const view = edit();
    const outer = { clicked: 0 };
    (view.element as HTMLElement).parentElement!.addEventListener('mousedown', () => outer.clicked++);
    await view.get('input').trigger('mousedown');
    await view.get('input').trigger('dblclick');
    expect(outer.clicked).toBe(0);
  });
});
