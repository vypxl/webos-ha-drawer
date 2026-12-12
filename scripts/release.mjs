import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const metadata = ['package.json', 'public/appinfo.json', 'service/package.json'];
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const gh = (...args) => execFileSync('gh', ['release', ...args], { stdio: 'inherit' });

export function nextVersion(base, messages) {
  const [major, minor, patch] = base.split('.').map(Number);
  let feature = false;
  for (const message of messages) {
    const header = /^(\w+)(?:\([^()\n]+\))?(!)?:[ \t]+\S/.exec(message);
    if (header?.[2] || /^BREAKING[ -]CHANGE:[ \t]+\S/m.test(message)) {
      return `${major + 1}.0.0`;
    }
    if (header?.[1].toLowerCase() === 'feat') feature = true;
  }
  return feature ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

function setVersion(version) {
  if (!/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(version)) {
    throw new Error('Invalid webOS version: ' + version);
  }
  for (const file of metadata) {
    const text = readFileSync(file, 'utf8');
    const updated = text.replace(/"version":\s*"[^"]+"/, `"version": "${version}"`);
    if (JSON.parse(updated).version !== version) throw new Error('Missing version in ' + file);
    writeFileSync(file, updated);
  }
}

function latestTag() {
  return git('tag', '--list', 'v*', '--sort=-version:refname', '--merged', 'origin/main')
    .split('\n')
    .find((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
}

function plan() {
  const last = latestTag();
  const base = last ? last.slice(1) : read('package.json').version;
  const range = last ? last + '..HEAD' : 'HEAD';
  // An empty range means this push was already released, or a later push superseded it.
  const messages = git('log', '--format=%B', '-z', range);
  return {
    version: messages ? nextVersion(base, messages.split('\0')) : base,
    released: !messages,
  };
}

export function catalog(app, repository, version, ipk) {
  const { id, title, type, largeIcon } = app;
  const sourceUrl = 'https://github.com/' + repository;
  const iconUri = `https://raw.githubusercontent.com/${repository}/v${version}/public/${largeIcon}`;
  const manifest = {
    id,
    version,
    type,
    title,
    appDescription: 'Control a Home Assistant dashboard from a webOS TV overlay.',
    iconUri,
    sourceUrl,
    rootRequired: false,
    ipkUrl: `${sourceUrl}/releases/download/v${version}/${id}_${version}_all.ipk`,
    ipkHash: { sha256: createHash('sha256').update(ipk).digest('hex') },
  };
  return {
    paging: { page: 1, count: 1, maxPage: 1, itemsTotal: 1 },
    packages: [{ id, title, iconUri, manifest }],
  };
}

const bot = (...args) =>
  git(
    '-c',
    'user.name=github-actions[bot]',
    '-c',
    'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    ...args,
  );

function commitMetadata(version, repo) {
  setVersion(version);
  writeFileSync('repo.json', JSON.stringify(repo, null, 2) + '\n');
  git('add', '--', ...metadata, 'repo.json');
  bot('commit', '-m', 'chore(release): v' + version);
}

function publish(version) {
  const current = plan();
  if (current.released) {
    console.log('This push is already covered by a release.');
    return;
  }
  if (current.version !== version) throw new Error('Release base changed. Rerun the workflow.');

  const tag = 'v' + version;
  const app = read('public/appinfo.json');
  const file = `${app.id}_${version}_all.ipk`;
  const path = 'dist/ipk/' + file;
  const repo = catalog(app, process.env.GITHUB_REPOSITORY, version, readFileSync(path));
  const { manifest } = repo.packages[0];
  const manifestPath = `dist/ipk/${app.id}.manifest.json`;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(path + '.sha256', `${manifest.ipkHash.sha256}  ${file}\n`);

  // Tag the verified source plus its metadata, even if another push is queued.
  const source = git('rev-parse', 'HEAD');
  commitMetadata(version, repo);
  const release = git('rev-parse', 'HEAD');
  git('fetch', 'origin', 'main');
  if (git('rev-parse', 'FETCH_HEAD') !== source) {
    // Keep newer changes on main and make the tag reachable for latestTag().
    git('merge-base', '--is-ancestor', source, 'FETCH_HEAD');
    git('switch', '--detach', 'FETCH_HEAD');
    bot('merge', '--no-commit', '-s', 'ours', release);
    commitMetadata(version, repo);
  }
  git('push', 'origin', 'HEAD:refs/heads/main');
  gh(
    'create',
    tag,
    path,
    path + '.sha256',
    manifestPath,
    '--target',
    release,
    '--generate-notes',
    '--latest',
  );
}

if (import.meta.main) {
  if (process.argv[2] === 'prepare') {
    const { version } = plan();
    setVersion(version);
    console.log(version);
  } else if (process.argv[2] === 'publish') publish(process.argv[3]);
  else throw new Error('Expected prepare or publish');
}
