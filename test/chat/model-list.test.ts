import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { describe, expect, it } from 'vitest';
import ModelList from '../../src/chat/ModelList.vue';
import { matchesParts } from '../../src/chat/model-filter.js';

const global = { plugins: [ui] };
const items = [
  { model: 'gemini:gemini-3.5-flash-lite', roles: ['cheap', 'main'] },
  { model: 'gemini:gemini-3.8-flash', roles: ['cheap'] },
  { model: 'nvidia:nemotron-super', roles: ['main'] },
];
const list = (more: Record<string, unknown> = {}) => mount(ModelList, {
  props: { items, choice: null, efforts: ['low', 'high'], effort: null, autoModel: 'nvidia:nemotron-super', autoEffort: 'low', ...more },
  global,
});

// spec: brief/models.md#модель-чата (main repository)
describe('the filter of the model list', () => {
  it('wants every part of the query somewhere in the text, in any order and case', () => {
    expect(matchesParts('', 'gemini:gemini-3.8-flash')).toBe(true);
    expect(matchesParts('  flash 3.8 ', 'gemini:gemini-3.8-flash')).toBe(true);
    expect(matchesParts('FLASH gem', 'gemini:gemini-3.8-flash')).toBe(true);
    expect(matchesParts('flash lite', 'gemini:gemini-3.8-flash')).toBe(false);
  });
});

describe('the list of models and efforts of a chat', () => {
  it('shows "Auto" as a mark with the model of the role, the models with their roles and the efforts in one row', () => {
    const view = list();
    const auto = view.get('[data-model-auto]');
    expect(auto.text()).toBe('nvidia:nemotron-super');
    expect(auto.attributes('aria-checked')).toBe('true');
    expect(view.findAll('[data-model-item]').map(i => i.text())).toEqual([
      'gemini:gemini-3.5-flash-litecheap, main', 'gemini:gemini-3.8-flashcheap', 'nvidia:nemotron-supermain',
    ]);
    expect(view.get('[data-effort-auto]').text()).toBe('low');
    expect(view.get('[data-effort-auto]').attributes('aria-checked')).toBe('true');
    expect(view.findAll('[data-effort-item]').map(i => i.text())).toEqual(['low', 'high']);
  });

  it('marks what is chosen and tells a pick', async () => {
    const view = list({ choice: 'gemini:gemini-3.8-flash', effort: 'high' });
    expect(view.get('[data-model-auto]').attributes('aria-checked')).toBe('false');
    expect(view.findAll('[data-model-item]').map(i => i.attributes('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(view.findAll('[data-effort-item]').map(i => i.attributes('aria-checked'))).toEqual(['false', 'true']);

    await view.findAll('[data-model-item]')[2]!.trigger('click');
    await view.get('[data-model-auto]').trigger('click');
    expect(view.emitted('model')).toEqual([['nvidia:nemotron-super'], [null]]);
    await view.findAll('[data-effort-item]')[0]!.trigger('click');
    await view.get('[data-effort-auto]').trigger('click');
    expect(view.emitted('effort')).toEqual([['low'], [null]]);
  });

  it('narrows the models by the parts typed, by name and by role, and picks with the keys', async () => {
    const view = list();
    const search = view.get('[data-model-search]');
    await search.setValue('flash gem');
    expect(view.find('[data-model-auto]').exists(), 'a query leaves the models alone').toBe(false);
    expect(view.findAll('[data-model-item]').map(i => i.attributes('data-model-item'))).toEqual(['gemini:gemini-3.5-flash-lite', 'gemini:gemini-3.8-flash']);
    await search.trigger('keydown', { key: 'ArrowDown' });
    await search.trigger('keydown', { key: 'Enter' });
    expect(view.emitted('model')).toEqual([['gemini:gemini-3.8-flash']]);

    await search.setValue('main nvidia');
    expect(view.findAll('[data-model-item]').map(i => i.attributes('data-model-item'))).toEqual(['nvidia:nemotron-super']);
    await search.trigger('keydown', { key: 'Enter' });
    expect(view.emitted('model')![1]).toEqual(['nvidia:nemotron-super']);

    await search.setValue('nothing-like-it');
    expect(view.findAll('[data-model-item]')).toHaveLength(0);
    expect(view.get('[data-model-none]').text()).toBe('Nothing found');
    await search.trigger('keydown', { key: 'Enter' });
    expect(view.emitted('model')).toHaveLength(2);
  });

  // spec: brief/models.md#модель-чата-по-категориям (main repository)
  it('shows the other categories in a row: their models, their auto, no effort, a mark where one is chosen', async () => {
    const categories = [{ category: 'speech', items: ['parakeet:asr', 'nemotron:asr'], choice: 'nemotron:asr' }, { category: 'image', items: ['a:paint'], choice: null }];
    const view = list({ categories });
    expect(view.findAll('[data-model-category]').map(c => c.attributes('data-model-category'))).toEqual(['text', 'speech', 'image']);
    expect(view.get('[data-model-category="text"]').attributes('aria-selected')).toBe('true');
    expect(view.get('[data-model-category="speech"]').find('[aria-label]').exists(), 'a mark: chosen in this chat').toBe(true);

    await view.get('[data-model-category="speech"]').trigger('click');
    expect(view.findAll('[data-model-item]').map(i => i.attributes('data-model-item'))).toEqual(['parakeet:asr', 'nemotron:asr']);
    expect(view.findAll('[data-model-item]').map(i => i.attributes('aria-checked'))).toEqual(['false', 'true']);
    expect(view.find('[data-effort-auto]').exists(), 'the effort is of the text').toBe(false);
    await view.findAll('[data-model-item]')[0]!.trigger('click');
    await view.get('[data-model-auto]').trigger('click');
    expect(view.emitted('category')).toEqual([['speech', 'parakeet:asr'], ['speech', null]]);
    expect(view.emitted('model'), 'the text model is not touched').toBeUndefined();

    await view.setProps({ categories: [categories[1]!] });
    expect(view.get('[data-model-category="text"]').attributes('aria-selected'), 'a category gone — back to text').toBe('true');
  });

  it('has no row of categories when the server offers none', () => {
    expect(list().find('[data-model-categories]').exists()).toBe(false);
  });

  it('shows the models alone when the server offers no effort', () => {
    const view = list({ efforts: [] });
    expect(view.find('[data-effort-auto]').exists()).toBe(false);
    expect(view.findAll('[data-model-item]')).toHaveLength(3);
  });
});
