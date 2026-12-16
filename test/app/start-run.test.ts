import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, ref } from 'vue';
import { useStartRun } from '../../src/app/start-run.js';
import type { Session } from '../../src/app/session.js';
import { createViewer, type StartRun } from '../../src/app/viewer.js';

// spec: brief/client-app.md#панель-просмотра (main repository)
describe('a run a link named', () => {
  it('waits for the agent to answer, opens once and tells the carrier', async () => {
    const agent = ref({ connection: 'connecting', greeted: false });
    const props = reactive<{ start: StartRun | null }>({ start: { run: 7, step: 3 } });
    const viewer = createViewer();
    const started = vi.fn(() => { props.start = null; });
    const scope = effectScope();
    scope.run(() => useStartRun({ session: () => ({ agent }) as unknown as Session, viewer, start: () => props.start, started }));
    expect(viewer.target.value).toBeNull();
    agent.value = { connection: 'online', greeted: false };
    await nextTick();
    expect(viewer.target.value, 'on line, not greeted yet: the link is not spent').toBeNull();
    agent.value = { connection: 'online', greeted: true };
    await nextTick();
    expect(viewer.target.value).toEqual({ kind: 'run', chat: '', run: 7, focus: 3 });
    viewer.close();
    agent.value = { connection: 'offline', greeted: false };
    await nextTick();
    agent.value = { connection: 'online', greeted: true };
    await nextTick();
    expect(viewer.target.value, 'the link is not a way back each time the connection returns').toBeNull();
    expect(started).toHaveBeenCalledTimes(1);
    scope.stop();
  });
});
