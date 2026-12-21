<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import USwitch from '@nuxt/ui/components/Switch.vue';
import { computed, reactive, ref } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import FieldRow from '../kit/FieldRow.vue';
import InlineEdit from '../kit/InlineEdit.vue';
import MultiPick from '../kit/MultiPick.vue';
import PickButton from '../kit/PickButton.vue';
import RowMenu from '../kit/RowMenu.vue';
import SearchField from '../kit/SearchField.vue';
import JobsList from '../jobs/JobsList.vue';
import DaemonsList from '../daemons/DaemonsList.vue';
import SubagentsList from '../subagents/SubagentsList.vue';
import MachinesList from '../machines/MachinesList.vue';
import BrowserTabsList from '../browser/BrowserTabsList.vue';
import '../browser/words.js';
import '../subagents/words.js';
import '../machines/words.js';
import '../daemons/words.js';
import { matchesParts } from '../chat/model-filter.js';
import type { ProjectPage } from '../protocol/index.js';
import './words.js';

// The settings of a project as a form: each parameter changed where it stands — a line in place, a choice with a
// search, a switch — by `project.edit` with the checks of the server; the answer stands under the parameter. What the
// member's level does not allow is shown and not changed. Groups: the project, access, tools and limits, places,
// jobs. A narrow screen puts the name of a parameter over its value.
// spec: brief/client-app.md#параметры-проекта-в-управлении (main repository)
const props = defineProps<{ session: Session; page: ProjectPage; disabled: boolean }>();
const emit = defineEmits<{ changed: []; run: [command: string] }>();

const may = (action: string): boolean => !props.disabled && props.page.edit.includes(action);
/** the answer of the last change of each parameter, and the one going now */
const answers = reactive<Record<string, { ok: boolean; text: string }>>({});
const busy = ref('');
const edits = ref<Record<string, InstanceType<typeof InlineEdit> | null>>({});

async function change(key: string, action: string, args: Record<string, string | number>): Promise<void> {
  busy.value = key;
  const got = await props.session.projectEdit(props.page.id, action, args);
  busy.value = '';
  answers[key] = 'error' in got ? { ok: false, text: got.error } : got;
  if (!('error' in got) && got.ok) {
    edits.value[key]?.done();
    emit('changed');
  }
}
const failed = (key: string): string => (answers[key]?.ok === false ? answers[key].text : '');

const STATUSES = ['active', 'paused', 'done'];
const statusItems = computed(() => STATUSES.map(s => ({ id: s, label: t('manage.status.' + s), icon: s === 'active' ? 'i-lucide-circle-play' : s === 'paused' ? 'i-lucide-circle-pause' : 'i-lucide-circle-check' })));
const zones = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Europe/Moscow', 'Europe/London', 'America/New_York', 'Asia/Shanghai'];
  }
})();
const zoneItems = zones.map(z => ({ id: z, label: z, icon: 'i-lucide-clock' }));
const ACCESS = ['read', 'write', 'full'];
const accessItems = computed(() => ACCESS.map(a => ({ id: a, label: t('manage.access.' + a) })));
const personItems = computed(() => props.page.people.map(p => ({ id: String(p.id), label: p.name, icon: 'i-lucide-user' })));
const toolItems = computed(() => (props.page.tools?.available ?? []).map(n => ({ id: n, label: n, icon: 'i-lucide-wrench' })));
const ICONS: Record<string, string> = { telegram: 'i-lucide-send', slack: 'i-lucide-slack', ws: 'i-lucide-message-square', discord: 'i-lucide-message-circle' };
const findMember = ref('');
const members = computed(() => props.page.members.filter(m => matchesParts(findMember.value, m.name)));
const newAccess = ref('write');
/** a limit as it is read: its digits in groups, and the size of bytes or the length of seconds beside */
function readable(key: string, value: string | null): string {
  const n = value === null ? NaN : Number(value);
  if (!Number.isFinite(n)) {
    return '';
  }
  const groups = n.toLocaleString();
  if (key.endsWith('_bytes') && n >= 1024) {
    const units = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024;
    let u = 0;
    while (v >= 1024 && u < units.length - 1) {
      v /= 1024;
      u++;
    }
    return `${groups} (${Number(v.toFixed(1))} ${units[u]})`;
  }
  if ((key.includes('timeout') || key.endsWith('seconds')) && n >= 120) {
    const h = Math.floor(n / 3600);
    const m = Math.round((n % 3600) / 60);
    return `${groups} (${h > 0 ? `${h} ${t('manage.unit.hours')}` : ''}${h > 0 && m > 0 ? ' ' : ''}${m > 0 ? `${m} ${t('manage.unit.minutes')}` : ''})`;
  }
  return groups;
}
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-6" data-project-settings>
    <section class="flex flex-col" :aria-label="t('manage.group.project')">
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.group.project') }}</h3>
      <FieldRow :label="t('manage.field.name')" name="name">
        <InlineEdit
          :ref="el => (edits.name = el as InstanceType<typeof InlineEdit> | null)" name="project-name" :value="page.name" :max="200" :disabled="!may('rename')" :busy="busy === 'name'" :error="failed('name')"
          :save-label="t('manage.save')" :cancel-label="t('cancel')" :edit-label="t('manage.change')" @save="change('name', 'rename', { name: $event })"
        />
      </FieldRow>
      <FieldRow :label="t('manage.goal')" :hint="t('manage.hint.goal')" name="goal">
        <InlineEdit
          :ref="el => (edits.goal = el as InstanceType<typeof InlineEdit> | null)" name="project-goal" kind="text" :value="page.goal" :disabled="!may('goal')" :busy="busy === 'goal'" :error="failed('goal')"
          :save-label="t('manage.save')" :cancel-label="t('cancel')" :edit-label="t('manage.change')" @save="change('goal', 'goal', { text: $event })"
        />
      </FieldRow>
      <FieldRow :label="t('manage.about')" :hint="t('manage.hint.about')" name="about">
        <InlineEdit
          :ref="el => (edits.about = el as InstanceType<typeof InlineEdit> | null)" name="project-about" kind="text" :max="8000" :value="page.about" :disabled="!may('brief')" :busy="busy === 'about'" :error="failed('about')"
          :save-label="t('manage.save')" :cancel-label="t('cancel')" :edit-label="t('manage.change')" @save="change('about', 'brief', { text: $event })"
        />
      </FieldRow>
      <FieldRow :label="t('manage.field.status')" name="status">
        <PickButton
          class="sm:max-w-56" name="project-status" :items="statusItems" :value="page.status" :placeholder="t('manage.field.status')" :disabled="!may('status')"
          @choose="change('status', 'status', { status: $event })"
        />
        <p v-if="failed('status')" class="mt-0.5 text-xs text-error" role="alert">{{ failed('status') }}</p>
      </FieldRow>
      <FieldRow :label="t('manage.timezone')" name="timezone">
        <PickButton
          class="sm:max-w-72" name="project-timezone" :items="zoneItems" :value="page.timezone ?? ''" :auto="t('manage.field.zoneDefault')" :placeholder="t('manage.field.zoneSearch')"
          :disabled="!may('timezone')" @choose="change('timezone', 'timezone', { text: $event })"
        />
        <p v-if="failed('timezone')" class="mt-0.5 text-xs text-error" role="alert">{{ failed('timezone') }}</p>
      </FieldRow>
      <FieldRow :label="t('manage.field.quiet')" :hint="t('manage.hint.quiet')" name="quiet">
        <InlineEdit
          :ref="el => (edits.quiet = el as InstanceType<typeof InlineEdit> | null)" name="project-quiet" :value="page.quiet ?? ''" placeholder="23:00-08:00" :max="32" :empty="t('manage.field.none')"
          :disabled="!may('quiet')" :busy="busy === 'quiet'" :error="failed('quiet')" :save-label="t('manage.save')" :cancel-label="t('cancel')" :edit-label="t('manage.change')"
          @save="change('quiet', 'quiet', { text: $event })"
        />
      </FieldRow>
    </section>

    <section class="flex flex-col gap-2" :aria-label="t('manage.members')">
      <h3 class="text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.members') }}</h3>
      <SearchField v-if="page.members.length > 8" v-model="findMember" name="project-members-search" :placeholder="t('manage.find')" />
      <ul class="flex flex-col" data-project-members>
        <li v-for="m in members" :key="m.id" class="flex min-w-0 items-center gap-2 rounded px-1.5 py-1 hover:bg-elevated/60" :data-project-member="m.id">
          <UIcon name="i-lucide-user" class="shrink-0 text-dimmed" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ m.name }}</span>
          <span v-if="m.access === 'own'" class="text-xs text-dimmed">{{ t('manage.access.own') }}</span>
          <template v-else>
            <PickButton
              class="w-32 shrink-0" size="xs" :name="'access-' + m.id" :items="accessItems" :value="m.access" :placeholder="t('manage.access')" :disabled="!may('share')"
              @choose="change('member-' + m.id, 'share', { member: '#' + m.id, access: $event })"
            />
            <RowMenu
              :label="t('manage.more')" :disabled="!may('unshare')" :actions="[{ id: 'unshare', label: t('manage.access.remove'), icon: 'i-lucide-user-minus', danger: true }]"
              @act="change('member-' + m.id, 'unshare', { member: '#' + m.id })"
            />
          </template>
        </li>
      </ul>
      <p v-for="m in page.members" v-show="failed('member-' + m.id)" :key="'e' + m.id" class="text-xs text-error" role="alert">{{ failed('member-' + m.id) }}</p>
      <div v-if="may('share') && page.people.length > 0" class="flex flex-wrap items-center gap-2" data-project-member-add>
        <PickButton class="min-w-48 flex-1 sm:max-w-72" name="project-person" size="xs" :items="personItems" value="" :placeholder="t('manage.access.add')" @choose="change('add', 'share', { member: '#' + $event, access: newAccess })" />
        <PickButton class="w-32" name="project-person-access" size="xs" :items="accessItems" :value="newAccess" :placeholder="t('manage.access')" @choose="newAccess = $event" />
      </div>
      <p v-if="failed('add')" class="text-xs text-error" role="alert">{{ failed('add') }}</p>
    </section>

    <section v-if="page.tools !== null" class="flex flex-col gap-1" :aria-label="t('manage.group.rights')">
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.group.rights') }}</h3>
      <FieldRow :label="t('manage.field.tools')" :hint="t('manage.hint.tools')" name="tools">
        <MultiPick
          name="project-tools" :chosen="page.tools.granted" :items="toolItems" :placeholder="t('manage.find')" :add-label="t('manage.field.addTool')"
          :remove-label="t('manage.field.removeTool')" :empty="t('manage.field.none')" :more-label="t('manage.field.more')" :less-label="t('manage.field.less')" :disabled="!may('grant_tool')"
          @add="change('tools', 'grant_tool', { tool: $event })" @remove="change('tools', 'revoke_tool', { tool: $event })"
        />
        <p v-if="failed('tools')" class="mt-0.5 text-xs text-error" role="alert">{{ failed('tools') }}</p>
      </FieldRow>
      <FieldRow v-for="l in page.limits" :key="l.key" :label="l.label" :name="'limit-' + l.key">
        <InlineEdit
          :ref="el => (edits['limit-' + l.key] = el as InstanceType<typeof InlineEdit> | null)" :name="'limit-' + l.key" kind="number" :value="l.value ?? ''" :shown="readable(l.key, l.value)"
          :empty="t('manage.field.byOwner')" :disabled="!may('set_limit')" :busy="busy === 'limit-' + l.key" :error="failed('limit-' + l.key)"
          :save-label="t('manage.save')" :cancel-label="t('cancel')" :edit-label="t('manage.change')"
          @save="$event !== '' && change('limit-' + l.key, 'set_limit', { limit: l.key, value: Number($event) })"
        />
      </FieldRow>
    </section>

    <section v-if="page.places.length > 0" class="flex flex-col gap-1" :aria-label="t('manage.places')">
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.places') }}</h3>
      <p class="text-xs text-dimmed">{{ t('manage.hint.mirror') }}</p>
      <ul class="flex flex-col" data-project-places>
        <li v-for="p in page.places" :key="p.id" class="flex min-w-0 items-center gap-2 rounded px-1.5 py-1 hover:bg-elevated/60" :data-project-place="p.id">
          <UIcon :name="ICONS[p.kind] ?? 'i-lucide-hash'" class="shrink-0 text-dimmed" />
          <div class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2">
            <span class="min-w-0 truncate text-sm">{{ p.title }}</span>
            <span class="text-xs text-dimmed">{{ t('manage.kind.' + p.kind) === 'manage.kind.' + p.kind ? p.kind : t('manage.kind.' + p.kind) }}</span>
          </div>
          <label v-if="p.mirror !== null" class="flex shrink-0 items-center gap-1.5 text-xs text-muted">
            <span class="hidden sm:inline">{{ t('manage.mirror') }}</span>
            <USwitch
              :model-value="p.mirror" size="sm" :disabled="disabled || p.mirrorCommand === null || page.level !== 'Owner'" :aria-label="t('manage.mirror') + ': ' + p.title"
              data-project-place-mirror @update:model-value="p.mirrorCommand !== null && emit('run', `/mirror ${$event ? 'on' : 'off'} ${p.mirrorCommand}`)"
            />
          </label>
        </li>
      </ul>
    </section>

    <!-- spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — live, with actions, where the server has them -->
    <section v-if="session.agent.value.features.includes('jobs')" class="flex flex-col gap-1" :aria-label="t('manage.jobs')" data-project-jobs>
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.jobs') }}</h3>
      <JobsList :session="session" :context="'project:' + page.id" />
    </section>
    <section v-if="session.agent.value.features.includes('daemons')" class="flex flex-col gap-1" :aria-label="t('daemons.title')" data-project-daemons>
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('daemons.title') }}</h3>
      <DaemonsList :session="session" :context="'project:' + page.id" />
    </section>
    <section v-if="session.agent.value.features.includes('subagents')" class="flex flex-col gap-1" :aria-label="t('subagents.title')" data-project-subagents>
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('subagents.title') }}</h3>
      <SubagentsList :session="session" :context="'project:' + page.id" />
    </section>
    <section v-if="session.agent.value.features.includes('machines')" class="flex flex-col gap-1" :aria-label="t('machines.title')" data-project-machines>
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('machines.title') }}</h3>
      <MachinesList :session="session" :context="'project:' + page.id" />
    </section>
    <section v-if="session.agent.value.features.includes('browser.tabs')" class="flex flex-col gap-1" :aria-label="t('browserTabs.title')" data-project-browser>
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('browserTabs.title') }}</h3>
      <BrowserTabsList :session="session" :context="'project:' + page.id" />
    </section>
    <section v-if="!session.agent.value.features.includes('jobs') && page.jobs.length > 0" class="flex flex-col gap-1" :aria-label="t('manage.jobs')">
      <h3 class="mb-1 text-xs font-medium tracking-wide text-dimmed uppercase">{{ t('manage.jobs') }}</h3>
      <ul class="flex flex-col">
        <li v-for="(j, i) in page.jobs" :key="i" class="flex min-w-0 items-center gap-2 rounded px-1.5 py-1">
          <UIcon name="i-lucide-calendar-clock" class="shrink-0 text-dimmed" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ j.title }}</span>
          <span class="shrink-0 text-xs text-dimmed">{{ j.schedule }}</span>
          <span class="size-2 shrink-0 rounded-full" :class="j.state === 'on' || j.state === 'running' ? 'bg-success' : 'bg-elevated'" />
        </li>
      </ul>
    </section>
  </div>
</template>
