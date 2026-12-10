// @vitest-environment node
// The Electron main process imports the protocol core: it must compile without the DOM library and without Vue.
// spec: brief/client-app.md#носители-и-возможности (main repository)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');

describe('the protocol core', () => {
  it('type-checks with the lib of Node 22 only (tsconfig.protocol.json)', () => {
    const file = ts.readConfigFile(join(root, 'tsconfig.protocol.json'), (p) => ts.sys.readFile(p));
    const config = ts.parseJsonConfigFileContent(file.config, ts.sys, root);
    expect(config.options.lib).toEqual(['lib.es2023.d.ts']);
    expect(config.fileNames.length).toBeGreaterThan(3);
    const program = ts.createProgram(config.fileNames, config.options);
    const errors = ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    expect(errors).toEqual([]);
  }, 60_000);

  it('imports neither Vue nor the components', () => {
    const dir = join(root, 'src/protocol');
    for (const name of readdirSync(dir)) {
      const source = readFileSync(join(dir, name), 'utf8');
      expect(source, name).not.toMatch(/from ['"](vue|@nuxt\/ui|\.\.\/)/);
    }
  });
});
