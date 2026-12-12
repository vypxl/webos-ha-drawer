import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const distAppDir = path.join(rootDir, 'dist', 'app');
const distServiceDir = path.join(rootDir, 'dist', 'service');
const distIpkDir = path.join(rootDir, 'dist', 'ipk');
const srcServiceDir = path.join(rootDir, 'service');

function resolveAresPackageBin() {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const candidates = [
    path.join(rootDir, 'node_modules', '.bin', `ares-package${ext}`),
    path.join(
      rootDir,
      'node_modules',
      '@webos-tools',
      'cli',
      'node_modules',
      '.bin',
      `ares-package${ext}`,
    ),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Could not locate ares-package binary. Checked:\n${candidates.map((c) => `  - ${c}`).join('\n')}`,
  );
}

function readAppMeta() {
  const appInfoPath = path.join(distAppDir, 'appinfo.json');
  const parsed = JSON.parse(fs.readFileSync(appInfoPath, 'utf8'));
  return {
    id: String(parsed.id || 'org.webosha.drawer'),
    version: String(parsed.version || '1.0.0'),
  };
}

function copyServiceFiles() {
  fs.rmSync(distServiceDir, { recursive: true, force: true });
  fs.mkdirSync(distServiceDir, { recursive: true });

  const entries = fs.readdirSync(srcServiceDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    if (!/\.(js|mjs|json)$/.test(entry.name)) {
      continue;
    }
    fs.copyFileSync(path.join(srcServiceDir, entry.name), path.join(distServiceDir, entry.name));
  }
  // ws has no required runtime dependencies. Resolve pnpm's symlink before staging.
  const wsDir = fs.realpathSync(path.join(rootDir, 'node_modules', 'ws'));
  fs.cpSync(wsDir, path.join(distServiceDir, 'node_modules', 'ws'), { recursive: true });
}

console.log('1/3 Building webOS web app bundle...');
execFileSync('pnpm', ['build'], { cwd: rootDir, stdio: 'inherit' });

console.log('2/3 Staging webOS JS service files into dist/service/...');
copyServiceFiles();

console.log('3/3 Packaging .ipk with ares-package...');
fs.mkdirSync(distIpkDir, { recursive: true });
const aresPackageBin = resolveAresPackageBin();
execFileSync(aresPackageBin, [distAppDir, distServiceDir, '-o', distIpkDir], {
  cwd: rootDir,
  stdio: 'inherit',
});

const { id, version } = readAppMeta();
const expectedIpkName = `${id}_${version}_all.ipk`;
const expectedIpkPath = path.join(distIpkDir, expectedIpkName);

if (!fs.existsSync(expectedIpkPath)) {
  throw new Error(`Expected IPK was not produced: ${expectedIpkPath}`);
}

const stat = fs.statSync(expectedIpkPath);
console.log(`Packaged ${path.relative(rootDir, expectedIpkPath)} (${stat.size} bytes)`);
