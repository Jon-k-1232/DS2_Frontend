const fs = require('fs');
const path = require('path');

// The API host and Google client ID are injected at build time (REACT_APP_API_*, REACT_APP_GOOGLE_CLIENT_ID,
// read only in src/config.js). deploy.sh passes the production values; none of them may be written into src/.
const forbidden = [
  { name: 'production API host', pattern: /kimmeloffice/i },
  { name: 'AWS endpoint host', pattern: /execute-api\.|\.amazonaws\.com/i },
  { name: 'Google client ID literal', pattern: /googleusercontent/i },
  { name: 'Google client ID shape', pattern: /\b\d{8,}-[a-z0-9]{20,}\b/i }
];
const sourceFile = /\.(js|jsx|ts|tsx|json|css|html)$/;

const listSourceFiles = dir =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSourceFiles(full);
    return sourceFile.test(entry.name) && full !== __filename ? [full] : [];
  });

test('src/ has no hard-coded production API host or Google client ID', () => {
  const srcDir = path.resolve(__dirname);
  const files = listSourceFiles(srcDir);
  expect(files.length).toBeGreaterThan(100);
  const hits = files.flatMap(file => {
    const text = fs.readFileSync(file, 'utf8');
    return forbidden.filter(({ pattern }) => pattern.test(text)).map(({ name }) => `${path.relative(srcDir, file)}: ${name}`);
  });
  expect(hits).toEqual([]);
});

// CRA bakes .env, .env.production and .env.<mode> from the repo root into the bundle, so they are as much a
// hard-coding risk as src/. .env.*.local files are skipped: they are gitignored and developer-specific.
// .gitignore lists .env and .env.production.local but NOT .env.production, so a .env.production would be committed.
test('repo-root env files have no hard-coded production API host or Google client ID', () => {
  const rootDir = path.resolve(__dirname, '..');
  const envFiles = fs
    .readdirSync(rootDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && (entry.name === '.env' || entry.name.startsWith('.env.')) && !entry.name.endsWith('.local'))
    .map(entry => path.join(rootDir, entry.name))
    // Only files that can be committed matter: a gitignored .env is a developer's local config, never in the bundle CI builds.
    .filter(file => require('child_process').spawnSync('git', ['check-ignore', '-q', file], { cwd: rootDir }).status !== 0);
  const hits = envFiles.flatMap(file => {
    const text = fs.readFileSync(file, 'utf8');
    return forbidden.filter(({ pattern }) => pattern.test(text)).map(({ name }) => `${path.basename(file)}: ${name}`);
  });
  expect(hits).toEqual([]);
});

test('config.js reads the endpoint and client ID from the build environment', () => {
  const config = fs.readFileSync(path.join(__dirname, 'config.js'), 'utf8');
  expect(config).toMatch(/process\.env\.REACT_APP_API_ENDPOINT/);
  expect(config).toMatch(/process\.env\.REACT_APP_GOOGLE_CLIENT_ID/);
});
