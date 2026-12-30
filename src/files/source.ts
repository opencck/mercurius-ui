// Where the files of a context lie: the folder the agent works in and the folders of the member's machines. What is
// chosen is one for every panel of the context in the window and is kept on the device; a machine that went away stays
// chosen, so its open tree stays on the screen.
// spec: brief/client-app.md#источники-файлов (main repository)
import { computed, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue';
import type { Session } from '../app/session.js';
import type { SourceRow } from '../protocol/index.js';
import { defaultStorage } from '../settings/index.js';

export const SOURCE_KEY = 'mercurius.files.source';
const MAX_KEPT = 50;

function readKept(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(defaultStorage().get(SOURCE_KEY) ?? '{}');
    return typeof v !== 'object' || v === null || Array.isArray(v) ? {} : Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch {
    return {};
  }
}
/** by the context: one for all panels of the window */
const chosen = shallowRef<Record<string, string>>({});

export function chooseSource(context: string, source: string): void {
  const others = Object.entries({ ...readKept(), ...chosen.value }).filter(([c]) => c !== context);
  chosen.value = Object.fromEntries<string>([...others, [context, source] as const].slice(-MAX_KEPT));
  defaultStorage().set(SOURCE_KEY, JSON.stringify(chosen.value));
}
const chosenOf = (context: string): string | undefined => chosen.value[context] ?? readKept()[context];

export interface Sources {
  readonly rows: Readonly<Ref<readonly SourceRow[]>>;
  /** the one chosen; null — there is none, or they are not known yet */
  readonly source: ComputedRef<string | null>;
  /** the same with what is known of it */
  readonly row: ComputedRef<SourceRow | null>;
  readonly error: Readonly<Ref<string>>;
  readonly read: () => Promise<void>;
}

/** The sources of a context, read again when a machine comes or goes; for the setup of a component. */
export function useSources(session: Session, context: () => string): Sources {
  const rows = shallowRef<readonly SourceRow[]>([]);
  const error = ref('');
  let turn = 0;
  async function read(): Promise<void> {
    const mine = ++turn;
    const got = await session.explorerSources(context());
    if (mine !== turn) {
      return;
    }
    if ('error' in got) {
      error.value = got.error;
    } else {
      [error.value, rows.value] = ['', got];
    }
  }
  watch(context, () => {
    rows.value = [];
    void read();
  }, { immediate: true, flush: 'sync' });
  // spec: brief/client-app.md#события-панелей (main repository)
  watch([() => session.agent.value.panels['machines:' + context()], () => session.agent.value.connection === 'online'] as const, ([, online]) => {
    if (online) {
      void read();
    }
  });
  const row = computed(() => rows.value.find(r => r.id === chosenOf(context())) ?? rows.value[0] ?? null);
  return { rows, row, source: computed(() => row.value?.id ?? null), error, read };
}
