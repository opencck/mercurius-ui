// What the viewer panel shows: one thing at a time for a screen — the steps of a turn, a piece of code, the changes of
// a file, a file of a chat. The views open it, the panel reads it; everything in it belongs to a chat, so it goes when
// the chat does. Closing gives the keyboard back to where it was.
// spec: brief/client-app.md#панель-просмотра (main repository)
// ref: references/hermes-agent/apps/desktop/src/store/preview.ts@e96221fa:L643-L647 ($previewTarget) — одна цель
//      предпросмотра, панель её читает; отступление: без вкладок, без запуска HTML и без браузера
import { shallowRef, type ShallowRef } from 'vue';
import type { FileRef } from '../protocol/index.js';
import type { DiffFile } from '../render/diff.js';
import type { Step } from '../state/index.js';

export type ViewTarget =
  /** the steps over a message, or (null) after the last one; `focus` — the step to open. Of an agent that names no runs */
  | { kind: 'steps'; chat: string; message: string | null; focus: string | null }
  /** a run by its number: of a chat, or ('') from a link, which belongs to no chat on the screen; `focus` — the id of a step, or the number a link names it by */
  | { kind: 'run'; chat: string; run: number; focus: string | number | null; /** what the run is about: a part given to a subagent */ title?: string }
  /** a skill of the agent (no project) or of a project: its text and its files; it belongs to no chat */
  | { kind: 'skill'; chat: ''; project: number | null; name: string }
  /** the files of a context: the tree and the files opened from it; `wanted` — the file to open. It belongs to no chat */
  | { kind: 'explorer'; chat: ''; context: string; wanted?: { pane: string; stay: boolean } | undefined }
  /** the tabs of the browser of a context, opened on one a link named; it belongs to no chat */
  | { kind: 'tab'; chat: ''; context: string; tab: string }
  | { kind: 'code'; chat: string; text: string; lang: string }
  | { kind: 'diff'; chat: string; file: DiffFile }
  | { kind: 'file'; chat: string; file: FileRef };

export interface Viewer {
  readonly target: Readonly<ShallowRef<ViewTarget | null>>;
  /** opens a thing; the same thing asked for again closes it */
  open(target: ViewTarget): void;
  close(): void;
  /** closes what is open unless it belongs to this chat (null — to none) */
  keep(chat: string | null): void;
}

const same = (a: ViewTarget, b: ViewTarget): boolean => a.kind === b.kind && a.chat === b.chat && (
  a.kind === 'steps' ? b.kind === 'steps' && a.message === b.message && a.focus === b.focus
    : a.kind === 'run' ? b.kind === 'run' && a.run === b.run && a.focus === b.focus
    : a.kind === 'skill' ? b.kind === 'skill' && a.project === b.project && a.name === b.name
    : a.kind === 'explorer' ? b.kind === 'explorer' && a.context === b.context && b.wanted === undefined
    : a.kind === 'tab' ? b.kind === 'tab' && a.context === b.context && a.tab === b.tab
    : a.kind === 'code' ? b.kind === 'code' && a.text === b.text
      : b.kind === a.kind && 'file' in b && a.file === b.file);

/** What shows these steps whole: their run, all of it, when the agent names it and reads runs; else they alone. */
export function stepsTarget(session: { has: (feature: string) => boolean }, chat: string, message: string | null, steps: Step[], focus: string | null): ViewTarget {
  const run = (steps.find(s => s.id === focus) ?? steps.findLast(s => s.info?.run !== undefined))?.info?.run;
  return run !== undefined && session.has('runs') ? { kind: 'run', chat, run, focus } : { kind: 'steps', chat, message, focus };
}

/** The run of a part given to a subagent. spec: brief/client-app.md#ход-субагента (main repository) */
export const partTarget = (chat: string, part: { run: number; goal: string }): ViewTarget => ({ kind: 'run', chat, run: part.run, focus: null, ...(part.goal === '' ? {} : { title: part.goal }) });

/** A run a link named: the app opens it once it is on line. */
export type StartRun = { run: number; step: number | null };
/** A tab of the browser a link named: `place` — `p`, the person's own, or `c<project>`. */
export type StartTab = { place: string; tab: string };

export function createViewer(): Viewer {
  const target = shallowRef<ViewTarget | null>(null);
  let from: HTMLElement | null = null;
  function close(): void {
    if (target.value === null) {
      return;
    }
    target.value = null;
    const back = from;
    from = null;
    if (back !== null && back.isConnected) {
      back.focus({ preventScroll: true });
    }
  }
  return {
    target,
    open(next) {
      if (target.value !== null && same(target.value, next)) {
        close();
        return;
      }
      const active = typeof document === 'undefined' ? null : document.activeElement;
      // opened from inside the panel: the way back stays the first one
      if (active instanceof HTMLElement && active !== document.body && active.closest('[data-viewer]') === null) {
        from = active;
      }
      target.value = next;
    },
    close,
    keep(chat) {
      // a run opened by a link stays while the chats change under it, a skill and the files of a context too; with nobody signed in they go
      if (target.value !== null && (target.value.chat === '' ? chat === null : target.value.chat !== chat)) {
        from = null;
        close();
      }
    },
  };
}
