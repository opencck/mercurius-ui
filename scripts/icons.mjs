// Makes the icon table, the styles and the fonts of file icons from the pinned reference. Run by hand when the
// reference moves; what it makes is committed, so a build needs neither the reference nor Less.
//   node scripts/icons.mjs <folder with less@4 installed> <folder of the unpacked npm package octicons@4.4.0>
// spec: brief/client-app.md#панель-файлов (main repository)
// ref: clients/ui/references/file-icons-atom/lib/icons/.icondb.js@d2ead27 — правила: значок, цвета, выражение, приоритет, «по пути»
// ref: clients/ui/references/file-icons-atom/styles/icons.less@d2ead27, colours.less — знаки шрифтов и цвета двух тем
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [lessDir, octicons] = process.argv.slice(2);
if (octicons === undefined) {
  throw new Error('usage: node scripts/icons.mjs <less folder> <octicons package folder>');
}
const require = createRequire(import.meta.url);
const less = createRequire(resolve(lessDir, 'x.js'))('less');
const ref = resolve(import.meta.dirname, '../references/file-icons-atom');
const out = resolve(import.meta.dirname, '../src/files');
const head = '// Made by scripts/icons.mjs from file-icons/atom (MIT, see NOTICE.md). Do not edit.\n';

const FONTS = { 'Octicons Regular': 'octicons', FontAwesome: 'fontawesome', Mfizz: 'mfixx', Devicons: 'devopicons', 'file-icons': 'file-icons' };

async function rules(name, ground) {
  const file = join(ref, 'styles', name);
  // the mixins read the ground of Atom's tree to choose a tone
  const { css } = await less.render(readFileSync(file, 'utf8'), { filename: file, modifyVars: ground === undefined ? {} : { 'tree-view-background-color': ground } });
  return [...css.matchAll(/^\.([\w-]+):before\s*\{([^}]*)\}/gm)].map(([, cls, body]) => [cls, Object.fromEntries(
    body.split(';').map(d => d.split(/:(.*)/s).slice(0, 2).map(s => s.trim())).filter(d => d[0] !== '' && d[1] !== undefined))]);
}

// each half is [rules, indexes]; the indexes serve Atom's grammars, which are not here
const [folders, files] = require(join(ref, 'lib/icons/.icondb.js')).map(half => half[0]);
const used = new Set([...folders, ...files].map(r => r[0]));
const looks = new Map((await rules('icons.less')).filter(([cls]) => used.has(cls)));
// a few names are of Atom itself: its built-in Octicons, taken from the font by their names
const own = readFileSync(join(octicons, 'build/font/octicons.css'), 'utf8');
for (const name of [...used].filter(u => !looks.has(u))) {
  const code = own.match(new RegExp(`\\.octicon-${name.replace(/^icon-/, '')}:before \\{ content:("[^"]+")`))?.[1];
  if (code !== undefined) {
    looks.set(name, { content: code, 'font-family': 'Octicons Regular', 'font-size': '16px', top: '1px' });
  }
}
// the table names a few signs the font of the same commit has not got: .env takes the sign of a config, the rest the own icon
looks.set('dotenv-icon', looks.get('config-icon'));
for (const name of ['arttext4', 'bikeshed', 'figma', 'imgbot', 'mint', 'mixin', 'photorec', 'shellcheck', 'windi']) {
  looks.delete(name + '-icon');
}
const lacking = [...used].filter(u => !looks.has(u));
if (lacking.length > 0) {
  console.warn('no look for:', lacking.join(', '));
}

/** a rule names its colour for a dark ground and for a light one */
const toneOf = ([dark, light] = []) => (dark === undefined || dark === null ? '' : dark === light ? dark : `${dark}_${light}`);
// a `g` would make a test remember where it stopped
const line = r => `  [${new RegExp(r[2].source, r[2].flags.replace('g', ''))}, '${r[0].replace(/-icon$/, '')}', '${toneOf(r[1])}'${r[4] ? ', 1' : ''}],`;
const list = (name, all) => `export const ${name}: readonly IconRule[] = [\n${all.filter(r => looks.has(r[0])).map(line).join('\n')}\n];\n`;
writeFileSync(join(out, 'icon-table.ts'), `${head}
/** what the name (or, with 1, the path) is matched by; the icon; its colour (\`dark_light\` where the themes differ) */
export type IconRule = readonly [RegExp, string, string, 1?];

${list('FOLDERS', folders)}
${list('FILES', files)}`);

const css = [head.replace('//', '/*').replace(/\n$/, ' */\n')];
for (const [family, file] of Object.entries(FONTS)) {
  css.push(`@font-face { font-family: 'm-${file}'; src: url('./fonts/${file}.woff2') format('woff2'); font-display: block; }`);
  copyFileSync(file === 'octicons' ? join(octicons, 'build/font/octicons.woff2') : join(ref, 'fonts', file + '.woff2'), join(out, 'fonts', file + '.woff2'));
}
for (const [cls, look] of looks) {
  const own = ['top', 'left', 'font-size', 'transform'].filter(k => look[k] !== undefined && !/^0(px)?$/.test(look[k])).map(k => `${k}: ${look[k]}`);
  css.push(`.m-fi-${cls.replace(/-icon$/, '')}::before { content: ${look.content}; font-family: 'm-${FONTS[look['font-family'].replace(/["']/g, '')]}'; ${own.join('; ')} }`);
}
const tones = async ground => (await rules('colours.less', ground)).map(([cls, look]) => `--f-${cls}: ${look.color};`).join(' ');
const toned = new Set([...folders, ...files].map(r => toneOf(r[1])).filter(t => t !== ''));
for (const [place, ground, side] of [
  [':root, .m-console, .m-code, .m-dockview', '#ffffff', 1],
  [".dark, [data-palette='black'] :is(.m-console, .m-code, .m-dockview), [data-palette='dark'] :is(.m-console, .m-code, .m-dockview)", '#101010', 0],
]) {
  const colours = new Map((await rules('colours.less', ground)).map(([cls, look]) => [cls, look.color]));
  css.push(`${place} { ${[...toned].map(t => `--f-${t}: ${colours.get(t.split('_')[side] ?? t) ?? '#595959'};`).join(' ')} }`);
}
for (const t of toned) {
  css.push(`.m-fc-${t} { color: var(--f-${t}); }`);
}
writeFileSync(join(out, 'icons.css'), css.join('\n') + '\n');
console.log(`${folders.length} folder rules, ${files.length} file rules, ${looks.size} icons`);
