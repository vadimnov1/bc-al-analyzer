import { defineConfig } from '@vscode/test-cli';

export default defineConfig([
  {
    label: 'extension',
    files: 'out/integration/*.test.js',
    version: 'stable',
    mocha: { ui: 'tdd', timeout: 20_000 },
  },
  {
    // A real AL project, built by AL Language: the quick fixes and the builds are not faked.
    label: 'al-project',
    files: 'out/integration/al-project/**/*.test.js',
    version: 'stable',
    workspaceFolder: 'test/fixtures/qualify-with/project',
    mocha: { ui: 'tdd', timeout: 180_000 },
  },
]);
