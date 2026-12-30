// Everything `npm install` leaves undone. Safe to run again.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), at = (...p) => join(ROOT, ...p);
const run = (cmd, args, o) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], cwd: ROOT, ...o });
mkdirSync(at('.build/bin'), { recursive: true });

if (!existsSync(at('node_modules/electron/dist/Electron.app'))) run(process.execPath, ['node_modules/electron/install.js']);
for (const arch of ['arm64', 'x64']) chmodSync(at(`node_modules/node-pty/prebuilds/darwin-${arch}/spawn-helper`), 0o755); // npm drops the bit

// A copy of Electron that never appears in the Dock and never takes the focus.
if (!existsSync(at('.build/Experiment.app'))) {
  run('cp', ['-Rc', 'node_modules/electron/dist/Electron.app', '.build/Experiment.app']);
  run('plutil', ['-replace', 'LSUIElement', '-bool', 'true', '.build/Experiment.app/Contents/Info.plist']);
}

// Orca's host twice: as it is, and with the checkpoint patch.
const cargo = spawnSync('cargo', ['--version']).status === 0;
if (!cargo) console.log('No cargo: the Rust route is skipped.');
const fresh = (bin, ...from) => existsSync(bin) && from.every((f) => spawnSync('find', [f, '-newer', bin, '-type', 'f']).stdout.length === 0);
const build = (source, name) => {
  run('cargo', ['build', '--release', '--locked', '--quiet', '--manifest-path', join(source, 'Cargo.toml')], { env: { ...process.env, CARGO_TARGET_DIR: at('.build', name) } });
  copyFileSync(at('.build', name, 'release/orca-terminal-host'), at('.build/bin', name)); // its own name, not to be mistaken for Orca's
};
const src = at('vendor/orca-terminal-host'), patch = at('vendor/checkpoint.patch');
if (cargo && !fresh(at('.build/bin/terminal-host'), src)) build(src, 'terminal-host');
if (cargo && !fresh(at('.build/bin/terminal-host-checkpoints'), src, patch)) {
  rmSync(at('.build/patched'), { recursive: true, force: true });
  cpSync(src, at('.build/patched'), { recursive: true });
  execFileSync('patch', ['-s', '-p1', '-d', at('.build/patched')], { input: readFileSync(patch) });
  build(at('.build/patched'), 'terminal-host-checkpoints');
}
