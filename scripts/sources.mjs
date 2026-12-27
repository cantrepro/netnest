// Inspect the current working tree, including new files and excluding deletions.
// A copy never consults a commit or copies repository history.
import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, posix, resolve, sep } from 'node:path';

const list = (...args) => execFileSync('git', ['ls-files', '-z', '--exclude-standard', ...args], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
}).split('\0').filter(Boolean);

const root = realpathSync('.');
const files = list('--cached', '--others', '--deduplicate').filter((path) =>
  lstatSync(path, { throwIfNoEntry: false }) !== undefined);
const ignored = new Set(list('--cached', '--ignored'));
const metadata = ['package.json', 'package-lock.json', 'tsconfig.json'];
const required = [
  ...metadata, '.gitignore', '.github/workflows/ci.yml', '.nvmrc', 'LICENSE', 'README.md',
  'CONTRIBUTING.md', 'SECURITY.md', 'docs/RELEASING.md', 'scripts/package-release.sh',
  'android/gradlew', 'android/gradle/wrapper/gradle-wrapper.jar', 'android/app/build.gradle',
];
for (const path of required) {
  if (!files.includes(path)) throw new Error(`Missing required file: ${path}`);
}
for (const path of files) {
  if (!lstatSync(path).isFile() || realpathSync(path) !== resolve(root, path)) {
    throw new Error(`Expected a regular source file: ${path}`);
  }
  if (ignored.has(path) || (/\.json$/i.test(path) && !metadata.includes(path)) ||
      /\.(?:apk|aab|apks|csv|tsv|xlsx?|xlsm|ods|db|sqlite|pem|key|jks|keystore|p12|pfx|zip|bak|jsonl|ndjson)$/i.test(path)) {
    throw new Error(`Private data, generated output or unexpected configuration: ${path}`);
  }
  if (path.endsWith('.md')) {
    const links = readFileSync(path, 'utf8').matchAll(/(?:\]\(|<img src=")([^")\s#]+)/g);
    for (const [, link] of links) {
      if (/^https?:\/\//.test(link)) continue;
      const target = posix.join(posix.dirname(path), link);
      if (!files.includes(target) && !files.some((file) => file.startsWith(target.replace(/\/$/, '') + '/'))) {
        throw new Error(`Missing link target in ${path}: ${link}`);
      }
    }
  }
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
if (lock.version !== version || lock.packages[''].version !== version) {
  throw new Error('The npm package and lockfile versions differ.');
}
const android = readFileSync('android/app/build.gradle', 'utf8');
if (!android.includes(`versionName "${version}"`)) throw new Error('The Android and npm versions differ.');
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${version}`) {
  throw new Error(`Expected a v${version} tag.`);
}

if (process.argv[2] === '--copy') {
  if (process.argv.length !== 4) throw new Error('Supply a new directory outside this repository.');
  const requested = resolve(process.argv[3]);
  const target = join(realpathSync(dirname(requested)), basename(requested));
  if (target === root || target.startsWith(root + sep)) throw new Error('Choose a directory outside this repository.');
  mkdirSync(target); // Refuse to merge into an existing directory.
  for (const file of files) {
    const dest = join(target, file);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(file, dest);
  }
  console.log(`Copied ${files.length} files to ${target}. Review them before publishing.`);
} else {
  console.log(`Checked ${files.length} source files for NetNest v${version}.`);
}
