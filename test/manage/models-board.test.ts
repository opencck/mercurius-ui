import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import ModelsBoard from '../../src/manage/ModelsBoard.vue';
import { decodeModelsBoard } from '../../src/protocol/index.js';
import { sampleBoard } from '../../stories/manage-sample.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

const board = (disabled = false) => mount(ModelsBoard, { props: { board: sampleBoard, disabled }, global, attachTo: document.body });

// spec: brief/client-app.md#раздел-модели (main repository)
describe('the section of models', () => {
  it('has a tab for each category the agent has, text first, the history last', () => {
    const w = board();
    const tabs = w.findAll('[data-models-tab]').map(x => x.attributes('data-models-tab'));
    expect(tabs).toEqual(['text', 'speech', 'voice', 'vision', 'history']);
    expect(w.find('[data-models-tab-select]').exists(), 'a narrow screen chooses the tab from a list').toBe(true);
  });

  it('shows the three roles of text, each with the model that answers now, then the fallback and the suggestion', () => {
    const w = board();
    const lists = w.findAll('[data-model-list-edit]');
    expect(lists.map(l => l.attributes('data-category'))).toEqual(['main', 'strong', 'cheap', 'fallback', 'suggest']);
    expect(lists[0]!.get('[data-model-list-hint]').text()).toContain('claude-sonnet · anthropic');
    const row = lists[0]!.get('[data-model-row="openrouter:google/gemini-pro"]');
    expect(row.text()).toContain('google/gemini-pro');
    expect(row.text()).toContain('openrouter');
    expect(row.text()).toContain('$1.25/$10');
  });

  it('moves, removes and adds by the commands of the owner', async () => {
    const w = board();
    const main = w.get('[data-category="main"]');
    expect(main.get('[data-model-row="anthropic:claude-sonnet"] [data-model-up]').attributes('disabled'), 'the first does not go up').toBeDefined();
    await main.get('[data-model-row="openrouter:google/gemini-pro"] [data-model-up]').trigger('click');
    await main.get('[data-model-row="anthropic:claude-sonnet"] [data-model-down]').trigger('click');
    await main.get('[data-model-row="anthropic:claude-sonnet"] [data-model-remove]').trigger('click');
    await main.get('[data-model-list-set]').trigger('click');
    await main.get('[data-model-list-set-form] input').setValue('anthropic:claude-sonnet "; /set X 1');
    await main.get('[data-model-list-set-form]').trigger('submit');
    await main.get('[data-model-list-set-form] input').setValue('anthropic:claude-sonnet, openrouter:a/b');
    await main.get('[data-model-list-set-form]').trigger('submit');
    expect(w.emitted('run')?.map(e => e[0])).toEqual([
      '/models up main openrouter:google/gemini-pro',
      '/models down main anthropic:claude-sonnet',
      '/models remove main anthropic:claude-sonnet',
      '/models set main anthropic:claude-sonnet openrouter:a/b',
    ]);
  });

  it('chooses the model of a live conversation and its voices on the tab of speech', async () => {
    const w = board();
    await w.get('[data-models-tab="speech"]').trigger('click');
    expect(w.get('[data-talk-model-button]').text(), 'the default names the model it takes').toContain('unified-asr-0.6b · parakeet');
    await w.get('[data-talk-model-button]').trigger('click');
    await flushPromises();
    (document.querySelector('[data-talk-model-item="nemotron:streaming"]') as HTMLElement).click();
    await flushPromises();
    await w.get('[data-models-speakers] button').trigger('click');
    expect(w.emitted('run')?.map(e => e[0])).toEqual(['/set MEDIA_SPEECH_STREAM_MODEL nemotron:streaming', '/set MEDIA_SPEAKERS off']);
  });

  it('rolls a choice back from the history', async () => {
    const w = board();
    await w.get('[data-models-tab="history"]').trigger('click');
    await w.get('[data-models-rollback]').trigger('click');
    expect(w.emitted('run')?.[0]?.[0]).toBe('/models rollback 7');
  });

  it('changes nothing while it waits', () => {
    const w = board(true);
    expect(w.get('[data-category="main"] [data-model-row="openrouter:google/gemini-pro"] [data-model-remove]').attributes('disabled')).toBeDefined();
  });
});

describe('the answer of manage.models', () => {
  it('leaves out a model whose name could change a command', () => {
    const got = decodeModelsBoard({
      categories: [{ category: 'main', setting: 'LLM_MAIN_MODELS', models: [{ id: 'a:b', detail: 'x' }, { id: 'bad\n/set X 1' }, 7] }, { category: 'Bad Name', models: [] }],
      roles: [{ role: 'main', model: 'a:b', by: 'list' }],
      history: [{ id: 3, role: 'main', model: 'a:c', at: 1 }, { id: -1, at: 1 }],
      talk: { choice: null, now: 'parakeet:x', options: ['parakeet:x', 'bad model'], speakers: false },
    });
    expect(got).toEqual({
      categories: [{ category: 'main', setting: 'LLM_MAIN_MODELS', models: [{ id: 'a:b', detail: 'x' }] }],
      roles: [{ role: 'main', model: 'a:b', by: 'list' }],
      history: [{ id: 3, role: 'main', model: 'a:c', at: 1 }],
      talk: { choice: null, now: 'parakeet:x', options: ['parakeet:x'], speakers: false },
    });
    expect(decodeModelsBoard('nope')).toBeNull();
  });
});
