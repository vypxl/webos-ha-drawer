import { execFileSync } from 'node:child_process';
import { build } from 'vite';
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

// webOS 6 runs Node 8.12. Keep the service and its dependencies in one
// CommonJS entry so the TV never needs a module loader or native add-ons.
async function buildService() {
  await build({
    configFile: false,
    publicDir: false,
    resolve: { alias: { util: path.join(scriptDir, 'ws-util.cjs') } },
    ssr: { noExternal: ['ws'] },
    define: { 'process.env.WS_NO_BUFFER_UTIL': 'true', 'process.env.WS_NO_UTF_8_VALIDATE': 'true' },
    build: {
      ssr: path.join(srcServiceDir, 'index.js'),
      target: 'node8',
      outDir: distServiceDir,
      emptyOutDir: true,
      rolldownOptions: {
        external: ['webos-service', 'bufferutil', 'utf-8-validate'],
        output: {
          format: 'cjs',
          entryFileNames: 'index.js',
          codeSplitting: false,
          banner: "const { URL } = require('url');",
        },
      },
    },
  });
  for (const name of ['package.json', 'services.json']) {
    fs.copyFileSync(path.join(srcServiceDir, name), path.join(distServiceDir, name));
  }
  fs.copyFileSync(
    path.join(rootDir, 'node_modules', 'ws', 'LICENSE'),
    path.join(distServiceDir, 'ws-LICENSE.txt'),
  );
}

console.log('1/3 Building webOS web app bundle...');
execFileSync('pnpm', ['build'], { cwd: rootDir, stdio: 'inherit' });

console.log('2/3 Building webOS JS service bundle...');
await buildService();

console.log('3/3 Packaging .ipk with ares-package...');
fs.mkdirSync(distIpkDir, { recursive: true });
const aresPackageBin = resolveAresPackageBin();
// Preserve Vite's runtime targets and ship the exact scripts tested in CI.
execFileSync(aresPackageBin, [distAppDir, distServiceDir, '-o', distIpkDir, '--no-minify'], {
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
