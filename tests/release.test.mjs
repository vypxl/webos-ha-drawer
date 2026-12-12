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
  [['perf(ui): reduce redraws'], '1.2.4'],
  [['refactor: simplify pairing'], '1.2.4'],
  [[], null],
  [['docs: readme', 'ci: lint', 'chore(deps): update', 'build: package'], null],
  [['test: coverage', 'style: format', 'update readme'], null],
  [['docs!: example', 'build: tooling\n\nBREAKING CHANGE: requires Node 24'], null],
  [['fix(tv): crash', 'feat: dashboard', 'chore: lint'], '1.3.0'],
  [['feat: controls', 'fix: pairing'], '1.3.0'],
  [['feat(ui): add button'], '1.3.0'],
  [['feat: a', 'feat!: new config', 'fix: b'], '2.0.0'],
  [['feat(ha)!: change API'], '2.0.0'],
  [['refactor: new schema\n\nBREAKING CHANGE: old config removed'], '2.0.0'],
  [['fix: old migration\n\nBREAKING-CHANGE: old format removed'], '2.0.0'],
  [['docs: example\n\nfeat!: this is in the body'], null],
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
    test "$7" = --target
    git --git-dir=upstream.git merge-base --is-ancestor "$8" refs/heads/main
    cp "$4" "$3.ipk"
    git tag "$3" "$8"
    git push origin "$3"
    ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    git('add', ...files);
    git('commit', '-m', 'fix: first');
    const first = git('rev-parse', 'HEAD');
    writeFileSync(join(cwd, 'feature.txt'), 'new feature');
    git('add', 'feature.txt');
    git('commit', '-m', 'feat(ha): second');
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
    expect(git('rev-parse', 'v1.0.1^')).toBe(first);
    expect(git('ls-tree', '--name-only', 'v1.0.1', 'feature.txt')).toBe('');
    expect(git('show', 'origin/main:feature.txt')).toBe('new feature');
    expect(JSON.parse(git('show', 'v1.0.1:repo.json'))).toEqual(catalog);
    for (const file of files) {
      expect(JSON.parse(git('show', 'v1.0.1:' + file)).version).toBe('1.0.1');
    }
    git('switch', '--detach', first);
    expect(release('prepare')).toBe('');
    writeFileSync(ipk('1.0.1'), 'different rebuild');
    release('publish', '1.0.1');
    expect(git('rev-parse', 'origin/main')).toBe(published);
    expect(readFileSync(join(cwd, 'v1.0.1.ipk'), 'utf8')).toBe('original bytes');
    buildAndPublish(second, '1.1.0', 'feature bytes');
    expect(read('repo.json').packages[0].manifest.version).toBe('1.1.0');
    const latest = git('rev-parse', 'origin/main');
    expect(git('rev-parse', 'v1.1.0^')).toBe(second);
    expect(git('show', 'v1.1.0:repo.json')).toBe(git('show', 'origin/main:repo.json'));
    expect(git('show', 'v1.1.0:feature.txt')).toBe('new feature');
    git('switch', '--detach', first);
    release('publish', '1.0.1');
    expect(git('rev-parse', 'origin/main')).toBe(latest);
    git('switch', '--detach', latest);
    git('commit', '--allow-empty', '-m', 'docs: update readme');
    git('push', 'origin', 'HEAD:main');
    expect(release('prepare')).toBe('');
    expect(git('diff', '--name-only')).toBe('');
    release('publish', '1.1.1');
    expect(git('rev-parse', 'origin/main')).toBe(git('rev-parse', 'HEAD'));
    git('commit', '--allow-empty', '-m', 'feat!: third');
    const third = git('rev-parse', 'HEAD');
    git('push', 'origin', 'HEAD:main');
    buildAndPublish(third, '2.0.0', 'breaking change');
    expect(git('rev-parse', 'v2.0.0')).toBe(git('rev-parse', 'origin/main'));
    expect(git('rev-parse', 'v2.0.0^')).toBe(third);
    expect(git('log', '-1', '--format=%s', 'v2.0.0')).toBe('chore(release): v2.0.0');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
