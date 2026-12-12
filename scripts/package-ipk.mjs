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

function readAppMeta() {
  const appInfoPath = path.join(distAppDir, 'appinfo.json');
  return JSON.parse(fs.readFileSync(appInfoPath, 'utf8'));
}

// webOS TV 24 ships Node 16.19.1. Bundle ws without native add-ons.
async function buildService() {
  await build({
    configFile: false,
    publicDir: false,
    ssr: { noExternal: ['ws'] },
    define: { 'process.env.WS_NO_BUFFER_UTIL': 'true', 'process.env.WS_NO_UTF_8_VALIDATE': 'true' },
    build: {
      ssr: path.join(srcServiceDir, 'index.js'),
      target: 'node16.19',
      license: { fileName: 'dependencies.txt' },
      outDir: distServiceDir,
      emptyOutDir: true,
      rolldownOptions: {
        external: ['webos-service', 'bufferutil', 'utf-8-validate'],
        output: {
          format: 'cjs',
          entryFileNames: 'index.js',
          codeSplitting: false,
        },
      },
    },
  });
  for (const name of ['package.json', 'services.json']) {
    fs.copyFileSync(path.join(srcServiceDir, name), path.join(distServiceDir, name));
  }
}

console.log('1/3 Building webOS web app bundle...');
execFileSync('pnpm', ['build'], { cwd: rootDir, stdio: 'inherit' });

console.log('2/3 Building webOS JS service bundle...');
await buildService();

console.log('3/3 Packaging .ipk with ares-package...');
fs.mkdirSync(distIpkDir, { recursive: true });
// Preserve Vite's runtime targets and ship the exact scripts tested in CI.
execFileSync(
  'pnpm',
  ['exec', 'ares-package', distAppDir, distServiceDir, '-o', distIpkDir, '--no-minify'],
  {
    cwd: rootDir,
    stdio: 'inherit',
  },
);

const { id, version } = readAppMeta();
const expectedIpkName = `${id}_${version}_all.ipk`;
const expectedIpkPath = path.join(distIpkDir, expectedIpkName);

if (!fs.existsSync(expectedIpkPath)) {
  throw new Error(`Expected IPK was not produced: ${expectedIpkPath}`);
}

const stat = fs.statSync(expectedIpkPath);
console.log(`Packaged ${path.relative(rootDir, expectedIpkPath)} (${stat.size} bytes)`);
