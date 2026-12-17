import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import UploadProgress from '../../src/chat/UploadProgress.vue';

describe('the progress of an upload', () => {
  it('names the file and the part sent, never the whole before the agent took it, and stops', async () => {
    const view = mount(UploadProgress, { props: { uploading: { name: 'film.mp4', sent: 500, total: 1000 } } });
    expect(view.text()).toContain('film.mp4: 50%');
    await view.setProps({ uploading: { name: 'film.mp4', sent: 1000, total: 1000 } });
    expect(view.get('[role=progressbar]').attributes('aria-valuenow')).toBe('99');
    await view.get('[data-upload-cancel]').trigger('click');
    expect(view.emitted('cancel')).toHaveLength(1);
  });
});
