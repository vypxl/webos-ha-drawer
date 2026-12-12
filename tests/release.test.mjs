// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { it, expect } from 'vitest';
import { nextVersion } from '../scripts/release.mjs';

it.each([
  [['fix: pairing'], '1.2.4'],
  [['docs: readme'], '1.2.4'],
  [['fix(tv): crash', 'feat: dashboard', 'chore: lint'], '1.3.0'],
  [['feat(ui): add button'], '1.3.0'],
  [['feat: a', 'feat!: new config', 'fix: b'], '2.0.0'],
  [['feat(ha)!: change API'], '2.0.0'],
  [['refactor: new schema\n\nBREAKING CHANGE: old config removed'], '2.0.0'],
  [['fix: old migration\n\nBREAKING-CHANGE: old format removed'], '2.0.0'],
  [['docs: example\n\nfeat!: this is in the body'], '1.2.4'],
])('selects the highest bump across %j', (messages, expected) => {
  expect(nextVersion('1.2.3', messages)).toBe(expected);
});

it('publishes consecutive pushes, retries without replacing assets and ignores stale runs', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'drawer-release-'));
  const env = {
    PATH: cwd + ':' + process.env.PATH,
    HOME: cwd,
    GITHUB_REPOSITORY: 'example/drawer',
  };
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();
  const git = (...args) => run('git', ...args);
  const release = (...args) => run(process.execPath, resolve('scripts/release.mjs'), ...args);
  const read = (file) => JSON.parse(readFileSync(join(cwd, file), 'utf8'));
  const ipk = (version) => join(cwd, 'dist/ipk/test.drawer_' + version + '_all.ipk');
  try {
    git('init', '-b', 'main');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.org');
    git('init', '--bare', 'upstream.git');
    git('remote', 'add', 'origin', './upstream.git');
    mkdirSync(join(cwd, 'dist/ipk'), { recursive: true });
    mkdirSync(join(cwd, 'service'));
    mkdirSync(join(cwd, 'public'));
    const files = ['package.json', 'service/package.json', 'public/appinfo.json'];
    for (const file of files) {
      writeFileSync(
        join(cwd, file),
        JSON.stringify({
          id: 'test.drawer',
          version: '1.0.0',
          title: 'Test',
          type: 'web',
          largeIcon: 'icon.png',
        }),
      );
    }
    // Only mock GitHub. Use the real CLI script, git history, tags and local push.
    writeFileSync(
      join(cwd, 'gh'),
      `#!/bin/sh
set -eu
case "$2" in
  create)
    cp "$4" "$3.ipk"
    git tag "$3" "$8"
    git push origin "$3"
    ;;
  download) cp "$3.ipk" "$7/$5" ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    git('add', ...files);
    git('commit', '-m', 'fix: first');
    const first = git('rev-parse', 'HEAD');
    git('commit', '--allow-empty', '-m', 'feat(ha): second');
    const second = git('rev-parse', 'HEAD');
    git('push', 'origin', 'main');

    function buildAndPublish(sha, version, bytes) {
      git('switch', '--detach', sha);
      expect(release('prepare')).toBe(version);
      for (const file of files) expect(read(file).version).toBe(version);
      git('restore', ...files);
      writeFileSync(ipk(version), bytes);
      release('publish', version);
    }

    buildAndPublish(first, '1.0.1', 'original bytes');
    const catalog = read('repo.json');
    const manifest = catalog.packages[0].manifest;
    expect(catalog.paging.itemsTotal).toBe(1);
    expect(manifest).toEqual(read('dist/ipk/test.drawer.manifest.json'));
    expect(manifest.ipkUrl).toBe(
      'https://github.com/example/drawer/releases/download/v1.0.1/test.drawer_1.0.1_all.ipk',
    );
    expect(manifest.ipkHash.sha256).toBe(
      createHash('sha256').update('original bytes').digest('hex'),
    );
    expect(manifest.iconUri).toBe(
      'https://raw.githubusercontent.com/example/drawer/v1.0.1/public/icon.png',
    );
    const published = git('rev-parse', 'origin/main');
    expect(git('rev-parse', 'origin/main^')).toBe(second);
    buildAndPublish(first, '1.0.1', 'different rebuild');
    expect(git('rev-parse', 'origin/main')).toBe(published);
    buildAndPublish(second, '1.1.0', 'feature bytes');
    expect(read('repo.json').packages[0].manifest.version).toBe('1.1.0');
    const latest = git('rev-parse', 'origin/main');
    git('switch', '--detach', first);
    release('publish', '1.0.1');
    expect(git('rev-parse', 'origin/main')).toBe(latest);
    git('switch', '--detach', latest);
    git('commit', '--allow-empty', '-m', 'feat!: third');
    expect(release('prepare')).toBe('2.0.0');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
