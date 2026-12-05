import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');
const testSuite = ['unit', 'integration'].find((name) => process.argv.includes(`--${name}`));

/** @type {esbuild.BuildOptions} */
const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  logLevel: 'info',
};

/** The VS Code "watch" task waits for these two lines before it launches the extension. */
const watchMarkers = {
  name: 'watch-markers',
  setup(build) {
    build.onStart(() => console.log('[watch] build started'));
    build.onEnd(() => console.log('[watch] build finished'));
  },
};

/** @type {esbuild.BuildOptions} */
const extension = {
  ...shared,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  plugins: watch ? [watchMarkers] : [],
};

async function buildExtension() {
  await rm('dist', { recursive: true, force: true });
  if (watch) {
    const context = await esbuild.context(extension);
    await context.watch();
  } else {
    await esbuild.build(extension);
  }
}

async function buildTests(suite) {
  const root = path.join('test', suite);
  const files = await readdir(root, { recursive: true });
  const entryPoints = files.filter((f) => f.endsWith('.test.ts')).map((f) => path.join(root, f));
  if (entryPoints.length === 0) {
    throw new Error(`No *.test.ts files in ${root}`);
  }

  const outdir = path.join('out', suite);
  await rm(outdir, { recursive: true, force: true });
  await esbuild.build({
    ...shared,
    entryPoints,
    outbase: root,
    outdir,
    sourcemap: true,
    logLevel: 'warning',
  });
}

// Unit tests bundle the core code they import and do not need the extension.
if (testSuite !== 'unit') {
  await buildExtension();
}
if (testSuite) {
  await buildTests(testSuite);
}
