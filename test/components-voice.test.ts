import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import ModelPick from '../src/components/ModelPick.vue';
import VoiceSettings from '../src/components/VoiceSettings.vue';
import { conversationOptions, createSettings, memoryStorage } from '../src/settings/index.js';
import { fakeSession } from './chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
describe('a choice of a model in the settings', () => {
  const items = [{ id: 'parakeet:asr', label: 'asr (parakeet)', detail: 'as you speak' }, { id: 'openai:whisper', label: 'whisper (openai)', detail: 'after the recording' }];
  const pick = (value: string) => mount(ModelPick, {
    props: { name: 'dictation-model', label: 'Dictation model', auto: 'Default', items, value, missing: 'gone', placeholder: 'Find' },
    global, attachTo: document.body,
  });

  it('shows the chosen one on its button and lists the agent\'s choice first, with a search', async () => {
    const view = pick('openai:whisper');
    expect(view.get('[data-dictation-model-button]').text()).toContain('whisper (openai)');
    await view.get('[data-dictation-model-button]').trigger('click');
    await flushPromises();
    const lines = [...document.querySelectorAll('[data-dictation-model-item]')].map(e => e.getAttribute('data-dictation-model-item'));
    expect(lines).toEqual(['*', 'parakeet:asr', 'openai:whisper']);
    (document.querySelector('[data-dictation-model-item="*"]') as HTMLElement).click();
    expect(view.emitted('choose')).toEqual([['']]);
  });

  it('keeps a choice gone from the list visible with its mark', () => {
    const view = pick('nemotron:gone');
    expect(view.get('[data-dictation-model-button]').text()).toContain('nemotron:gone');
    expect(view.get('[data-dictation-model-button]').text()).toContain('gone');
  });
});

describe('the voice in the settings', () => {
  it('offers only what the agent has', async () => {
    const settings = createSettings(memoryStorage());
    const none = mount(VoiceSettings, { props: { session: fakeSession({ features: ['conversation'] }), settings }, global });
    await flushPromises();
    expect(none.find('[data-voice-model]').exists()).toBe(false);
    expect(none.find('[data-speakers-setting]').exists()).toBe(false);

    const session = fakeSession({ features: ['conversation', 'conversation.voice', 'conversation.speakers'] });
    session.speechVoices = () => Promise.resolve([{ id: 'openai:gpt-voice', title: 'gpt-voice (openai)' }]);
    const all = mount(VoiceSettings, { props: { session, settings }, global });
    await flushPromises();
    expect(all.find('[data-voice-model]').exists()).toBe(true);
    expect(all.find('[data-speakers-setting]').exists()).toBe(true);
  });

  it('gives a conversation what the device chose: no voices, the voice of the answers', () => {
    const settings = createSettings(memoryStorage());
    expect(conversationOptions(settings)).toEqual({});
    settings.set('speakers', 'off');
    settings.set('voiceModel', 'openai:gpt-voice');
    expect(conversationOptions(settings)).toEqual({ speakers: false, voice: 'openai:gpt-voice' });
    settings.set('voiceModel', 'not a model!');
    expect(conversationOptions(settings).voice, 'a value that is no model is not kept').toBe('openai:gpt-voice');
  });
});

describe('the part of the live conversation', () => {
  it('names the model of the server it is recognised with and carries the switch of the voices, apart from the dictation', async () => {
    const session = fakeSession({ features: ['conversation', 'conversation.speakers', 'dictation.models'] });
    session.dictationModels = () => Promise.resolve({ models: [{ id: 'parakeet:asr', title: 'asr (parakeet)', traits: ['stream'] }], default: 'parakeet:asr' });
    session.conversationModel = () => Promise.resolve('parakeet:unified-asr-0.6b');
    const w = mount(VoiceSettings, { props: { session, settings: createSettings(memoryStorage()) }, global });
    await flushPromises();
    const talk = w.get('[data-talk-settings]');
    expect(talk.get('[data-talk-model]').text()).toContain('unified-asr-0.6b');
    expect(talk.get('[data-talk-model]').text()).toContain('parakeet');
    expect(talk.find('[data-speakers-setting]').exists()).toBe(true);
    expect(talk.find('[data-dictation-model]').exists(), 'the dictation is a part of its own').toBe(false);
  });

  it('is not there without live conversations', async () => {
    const w = mount(VoiceSettings, { props: { session: fakeSession({ features: ['dictation.models'] }), settings: createSettings(memoryStorage()) }, global });
    await flushPromises();
    expect(w.find('[data-talk-settings]').exists()).toBe(false);
  });
});

describe('the provider of a model in the settings', () => {
  it('is told apart from the name', async () => {
    const { modelParts } = await import('../src/app/dictation-models.js');
    expect(modelParts('parakeet:unified-asr-0.6b')).toEqual({ name: 'unified-asr-0.6b', provider: 'parakeet' });
    expect(modelParts('openrouter:acme/voice')).toEqual({ name: 'acme/voice', provider: 'openrouter' });
    expect(modelParts('heygen/heygen-voice-1-turbo:free'), 'a name of OpenRouter without its provider').toEqual({ name: 'heygen/heygen-voice-1-turbo:free', provider: 'openrouter' });
    expect(modelParts('local:en-ru-uk')).toEqual({ name: 'en-ru-uk', provider: 'tinyasr' });
  });

  it('is shown beside the voice of the answers', async () => {
    const session = fakeSession({ features: ['conversation', 'conversation.voice'] });
    session.speechVoices = () => Promise.resolve([{ id: 'heygen/heygen-voice-1-turbo:free', title: 'x' }]);
    const w = mount(VoiceSettings, { props: { session, settings: createSettings(memoryStorage({ 'mercurius.voiceModel': 'heygen/heygen-voice-1-turbo:free' })) }, global });
    await flushPromises();
    expect(w.get('[data-voice-model-button]').text()).toContain('openrouter');
  });
});

describe('the line of the agent\'s choice', () => {
  it('names the model the agent takes now', async () => {
    const session = fakeSession({ features: ['conversation', 'conversation.voice', 'dictation.models'] });
    session.dictationModels = () => Promise.resolve({ models: [{ id: 'parakeet:asr', title: 'asr (parakeet)', traits: ['stream'] }], default: 'parakeet:asr' });
    session.speechVoices = () => Promise.resolve([{ id: 'openai:gpt-voice', title: 'x' }, { id: 'heygen/v:free', title: 'y' }]);
    const w = mount(VoiceSettings, { props: { session, settings: createSettings(memoryStorage()) }, global });
    await flushPromises();
    expect(w.get('[data-dictation-model-button]').text()).toContain('asr · parakeet');
    expect(w.get('[data-voice-model-button]').text()).toContain('gpt-voice · openai');
  });
});
