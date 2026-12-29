// Which icon a file or a folder has: the table of file-icons by the name, in its order — the first rule that fits wins.
// What the table does not know keeps the own icons: a folder with a colour by its name, a plain file.
// spec: brief/client-app.md#панель-файлов (main repository)
// ref: clients/ui/references/file-icons-atom/lib/icons/icon-tables.js@d2ead27:L66-L105 (matchName, matchPath) — первое совпадение по порядку и память по имени; отступление: имя и путь проверяются за один проход, память ограничена
import { FILES, FOLDERS, type IconRule } from './icon-table.js';

export type FileKind = 'file' | 'folder';
/** `icon` is empty where the own one is drawn */
export type Icon = { icon: string; tone: string };

const NONE: Icon = { icon: '', tone: '' };
const KEPT = 5000;
/** no name of a file system is longer; the expressions do not see more */
const LONGEST = 255;

const kept = new Map<string, Icon>();

/**
 * Two thousand expressions one by one take a fifth of a millisecond on a name none fits. A few dozens joined into one
 * are asked at once, and only where the joined one fits are its rules gone through.
 */
const GROUP = 64;
type Group = { rules: readonly IconRule[]; may: (name: string, near: string) => boolean };

function grouped(all: readonly IconRule[]): Group[] {
  const out: Group[] = [];
  for (let i = 0; i < all.length; i += GROUP) {
    const rules = all.slice(i, i + GROUP);
    const joined = new Map<string, { sources: string[]; path: boolean; flags: string }>();
    const alone: IconRule[] = [];
    for (const r of rules) {
      // a reference to a group would point elsewhere in a joined expression
      if (/\\[1-9]/.test(r[0].source)) {
        alone.push(r);
        continue;
      }
      const path = r[3] === 1;
      const key = r[0].flags + String(path);
      const at = joined.get(key) ?? { sources: [], path, flags: r[0].flags };
      at.sources.push(`(?:${r[0].source})`);
      joined.set(key, at);
    }
    const tests = [...joined.values()].map(j => ({ test: new RegExp(j.sources.join('|'), j.flags), path: j.path }));
    out.push({ rules, may: (name, near) => tests.some(t => t.test.test(t.path ? near : name)) || alone.some(r => r[0].test(r[3] === 1 ? near : name)) });
  }
  return out;
}

let groups: Record<FileKind, Group[]> | null = null;

function ruleOf(kind: FileKind, name: string, near: string): IconRule | undefined {
  groups ??= { file: grouped(FILES), folder: grouped(FOLDERS) };
  for (const g of groups[kind]) {
    const rule = g.may(name, near) ? g.rules.find(r => r[0].test(r[3] === 1 ? near : name)) : undefined;
    if (rule !== undefined) {
      return rule;
    }
  }
  return undefined;
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The path is from the root of the source, with "/" between the names. */
export function iconOf(path: string, kind: FileKind): Icon {
  const name = nameOf(path);
  if (name.length > LONGEST) {
    return NONE;
  }
  // the rules look at the folder a file lies in, never further
  const near = '/' + path.split('/').slice(-3).join('/');
  const key = kind + near;
  const known = kept.get(key);
  if (known !== undefined) {
    return known;
  }
  const rule = ruleOf(kind, name, near);
  const icon = rule === undefined ? NONE : { icon: rule[1], tone: rule[2] === '' ? '' : 'm-fc-' + rule[2] };
  if (kept.size >= KEPT) {
    kept.clear();
  }
  kept.set(key, icon);
  return icon;
}

const TONES: readonly (readonly [tone: string, names: readonly string[]])[] = [
  ['m-folder-source', ['src', 'source', 'sources', 'app', 'lib', 'packages']],
  ['m-folder-test', ['test', 'tests', 'spec', 'specs', '__tests__', 'e2e']],
  ['m-folder-docs', ['doc', 'docs', 'documentation', 'notes']],
  ['m-folder-public', ['public', 'static', 'assets', 'images', 'img', 'media', 'web', 'www']],
  ['m-folder-config', ['config', 'conf', 'bin', 'scripts', 'tools', 'docker', '.idea', '.vscode', '.github']],
  ['m-folder-built', ['vendor', 'node_modules', 'dist', 'build', 'out', 'target', 'cache', '.cache', 'tmp', 'log', 'logs', 'var', 'storage']],
];
const TONE_OF = new Map(TONES.flatMap(([tone, names]) => names.map(n => [n, tone] as const)));

/** The colour of an ordinary folder by what is usually in it. */
export const folderTone = (name: string): string => TONE_OF.get(name.toLowerCase()) ?? '';
