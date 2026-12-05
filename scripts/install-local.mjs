// Builds the extension and installs it into the VS Code of this machine.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const [major, minor] = version.split('.');
// VS Code refuses to reinstall a version that is running, so every local build gets its own.
const stamp = new Date().toISOString().replaceAll(/\D/g, '').slice(2, 14);
const localVersion = `${major}.${minor}.${stamp}`;
const vsix = path.join(tmpdir(), `${name}-${localVersion}.vsix`);

const vsce = path.join('node_modules', '@vscode', 'vsce', 'vsce');
const flags = ['--no-dependencies', '--skip-license', '--no-git-tag-version'];
try {
  execFileSync(
    process.execPath,
    [vsce, 'package', localVersion, ...flags, '--no-update-package-json', '--out', vsix],
    { stdio: 'inherit' },
  );
  // `code` is a .cmd file on Windows, which needs a shell.
  execSync(`code --install-extension "${vsix}" --force`, { stdio: 'inherit' });
} finally {
  rmSync(vsix, { force: true });
}
console.log(`Installed ${name} ${localVersion}. Run "Developer: Reload Window" in VS Code.`);
