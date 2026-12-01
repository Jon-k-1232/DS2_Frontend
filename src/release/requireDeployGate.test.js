/**
 * @jest-environment node
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// scripts/release/require-deploy-gate.sh refuses to deploy unless the working tree is clean and the newest GitHub
// Actions run of every required check on HEAD succeeded. Each case runs the real script in a throwaway git repo with
// a fake `gh` (and, for the public-API path, a fake `curl`) first on PATH, so nothing touches the network or the real
// checkout.
jest.setTimeout(30000);

const repoRoot = path.resolve(__dirname, '..', '..');
const gateScript = path.join(repoRoot, 'scripts', 'release', 'require-deploy-gate.sh');
const deployScript = path.join(repoRoot, 'deploy.sh');

// A developer's own git config (gpg signing, global ignores) or an enclosing hook must not change the outcome.
const baseEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_') && key !== 'FRONTEND_REQUIRED_CHECKS')
);
const gitEnv = {
  ...baseEnv,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_AUTHOR_NAME: 'ci-test',
  GIT_AUTHOR_EMAIL: 'ci-test@ci-test.invalid',
  GIT_COMMITTER_NAME: 'ci-test',
  GIT_COMMITTER_EMAIL: 'ci-test@ci-test.invalid'
};

const git = (cwd, ...args) => {
  const result = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, env: gitEnv, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
};

const findOnPath = name => {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch (error) {
      // not in this directory
    }
  }
  throw new Error(`${name} not found on PATH`);
};

// The fake gh answers by endpoint: the commit lookup gets the sha, the check-runs call gets $FAKE_GH_CHECK_RUNS.
// $FAKE_GH_FAIL_ON=commit|runs makes that call exit non-zero. Both calls must pin --hostname github.com and ask for
// exactly repos/<repo>/commits/$FAKE_GH_EXPECTED_SHA (the sha of the checkout under test), so a different host,
// repository or commit fails loudly. The check-runs call must use --paginate --slurp, like the real gh, so
// $FAKE_GH_CHECK_RUNS is the whole slurped output (one JSON array of pages).
// `gh auth status --hostname github.com` succeeds unless $FAKE_GH_AUTH_FAIL is set (gh installed but not logged in).
const fakeGh = `#!/bin/sh
if [ "$1" = auth ]; then
  if [ "$*" != "auth status --hostname github.com" ]; then
    echo "fake gh: unexpected auth call '$*'" >&2
    exit 1
  fi
  if [ -n "\${FAKE_GH_AUTH_FAIL:-}" ]; then
    echo "You are not logged into any GitHub hosts." >&2
    exit 1
  fi
  exit 0
fi
host=''
endpoint=''
paginate=''
slurp=''
while [ $# -gt 0 ]; do
  case "$1" in
    --hostname) host="$2"; shift ;;
    --jq) shift ;;
    --paginate) paginate=1 ;;
    --slurp) slurp=1 ;;
    repos/*) endpoint="$1" ;;
  esac
  shift
done
if [ "$host" != github.com ]; then
  echo "fake gh: --hostname github.com is required, got '$host'" >&2
  exit 1
fi
base="repos/Jon-k-1232/DS2_Frontend/commits/$FAKE_GH_EXPECTED_SHA"
case "$endpoint" in
  "$base") mode=commit ;;
  "$base/check-runs?"*) mode=runs ;;
  *) echo "fake gh: unexpected endpoint '$endpoint'" >&2; exit 1 ;;
esac
if [ "$mode" = runs ] && { [ -z "$paginate" ] || [ -z "$slurp" ]; }; then
  echo "fake gh: check-runs must be fetched with --paginate --slurp" >&2
  exit 1
fi
if [ "\${FAKE_GH_FAIL_ON:-}" = "$mode" ]; then
  echo "gh: HTTP 500" >&2
  exit 1
fi
case "$mode" in
  runs)
    printf '%s' "$FAKE_GH_CHECK_RUNS"
    if [ -n "\${FAKE_GH_NUL:-}" ]; then
      printf '\\0'
    fi
    ;;
  commit) printf '%s\\n' "$FAKE_GH_EXPECTED_SHA" ;;
esac
`;

// The fake curl must be called exactly like the gate is specified to call it (public REST API, no token, one page of
// 100 runs for the sha under test, the final HTTP status appended after the body with -w). $FAKE_CURL_FAIL makes it
// fail like `curl -f` on a 4xx/5xx answer (exit 22); otherwise it prints $FAKE_CURL_BODY (the JSON body of the
// check-runs endpoint), a literal NUL byte when $FAKE_CURL_NUL is set (an environment variable cannot carry one), and
// then "\n" and the final status $FAKE_CURL_STATUS (200 by default), exiting 0 like curl does for a final 3xx.
const fakeCurl = `#!/bin/sh
expected="-fsSL -H Accept: application/vnd.github+json -w \\n%{http_code} https://api.github.com/repos/Jon-k-1232/DS2_Frontend/commits/$FAKE_GH_EXPECTED_SHA/check-runs?per_page=100"
if [ "$*" != "$expected" ]; then
  echo "fake curl: unexpected arguments: $*" >&2
  exit 2
fi
if [ -n "\${FAKE_CURL_FAIL:-}" ]; then
  echo "curl: (22) The requested URL returned error: 404" >&2
  exit 22
fi
printf '%s' "$FAKE_CURL_BODY"
if [ -n "\${FAKE_CURL_NUL:-}" ]; then
  printf '\\0'
fi
printf '\\n%s' "\${FAKE_CURL_STATUS-200}"
`;

let toolBin; // only git and node, so "gh missing" holds even when the real gh sits next to git
let fakeBin; // only the fake gh
let curlBin; // only the fake curl
const scratchDirs = [];

const scratchDir = prefix => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  scratchDirs.push(dir);
  return dir;
};

beforeAll(() => {
  toolBin = scratchDir('deploy-gate-tools-');
  ['git', 'node'].forEach(name => {
    fs.writeFileSync(path.join(toolBin, name), `#!/bin/sh\nexec "${findOnPath(name)}" "$@"\n`, { mode: 0o755 });
  });
  fakeBin = scratchDir('deploy-gate-gh-');
  fs.writeFileSync(path.join(fakeBin, 'gh'), fakeGh, { mode: 0o755 });
  curlBin = scratchDir('deploy-gate-curl-');
  fs.writeFileSync(path.join(curlBin, 'curl'), fakeCurl, { mode: 0o755 });
});

afterAll(() => {
  scratchDirs.forEach(dir => fs.rmSync(dir, { recursive: true, force: true }));
});

// `tracked` varies the content so two fixtures never end up with the same commit sha.
const makeRepo = ({ withDeploy = false, tracked = 'one\n' } = {}) => {
  const dir = scratchDir('deploy-gate-repo-');
  fs.mkdirSync(path.join(dir, 'scripts', 'release'), { recursive: true });
  fs.copyFileSync(gateScript, path.join(dir, 'scripts', 'release', 'require-deploy-gate.sh'));
  if (withDeploy) {
    // aws is called by absolute path in deploy.sh; the copy calls a stub on PATH instead
    const source = fs.readFileSync(deployScript, 'utf8').split('/usr/local/aws-cli/aws').join('aws');
    fs.writeFileSync(path.join(dir, 'deploy.sh'), source, { mode: 0o755 });
  }
  fs.writeFileSync(path.join(dir, '.gitignore'), 'ignored.log\n');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), tracked);
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'initial');
  return { dir, sha: git(dir, 'rev-parse', 'HEAD') };
};

let nextId = 1000;
const run = (name, { id = nextId++, status = 'completed', conclusion = 'success', app = 'github-actions' } = {}) => ({
  id,
  name,
  status,
  conclusion: status === 'completed' ? conclusion : null,
  app: { slug: app }
});
// `gh api --paginate --slurp` output: one JSON array holding every page.
const pages = (...lists) => JSON.stringify(lists.map(runs => ({ total_count: runs.length, check_runs: runs })));
const page = runs => pages(runs);
const allGreen = () => ['unit', 'build', 'e2e-lint'].map(name => run(name));
// The REST API answer for one commit: a single object, not pages.
const body = runs => JSON.stringify({ total_count: runs.length, check_runs: runs });

// Runs the gate the way deploy.sh does: started from the checkout root, with the script path given from there.
// gh is on PATH (and logged in) unless ghOnPath / ghAuth say otherwise; curl is only on PATH when curlOnPath is set.
const runGate = (
  repo,
  {
    runs = page(allGreen()),
    failOn = '',
    ghOnPath = true,
    ghAuth = true,
    curlOnPath = false,
    curlBody = body(allGreen()),
    curlFail = false,
    curlStatus = '200',
    nul = false,
    args = [],
    env = {},
    cwd = repo.dir,
    script = path.join(repo.dir, 'scripts', 'release', 'require-deploy-gate.sh'),
    sha = repo.sha
  } = {}
) => {
  const pathDirs = [...(curlOnPath ? [curlBin] : []), ...(ghOnPath ? [fakeBin] : []), toolBin];
  const result = spawnSync('/bin/bash', [script, ...args], {
    cwd,
    env: {
      ...gitEnv,
      PATH: pathDirs.join(path.delimiter),
      FAKE_GH_CHECK_RUNS: runs,
      FAKE_GH_FAIL_ON: failOn,
      FAKE_GH_AUTH_FAIL: ghAuth ? '' : '1',
      FAKE_GH_EXPECTED_SHA: sha,
      FAKE_CURL_BODY: curlBody,
      FAKE_CURL_FAIL: curlFail ? '1' : '',
      FAKE_CURL_STATUS: curlStatus,
      FAKE_CURL_NUL: nul ? '1' : '',
      FAKE_GH_NUL: nul ? '1' : '',
      ...env
    },
    encoding: 'utf8'
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
};

describe('require-deploy-gate.sh', () => {
  describe('working tree', () => {
    test('clean tree and all required checks green passes', () => {
      const repo = makeRepo();
      const result = runGate(repo);
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
      expect(result.out).toContain(repo.sha);
    });

    test('a modified tracked file fails', () => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'tracked.txt'), 'two\n');
      const result = runGate(repo);
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/working tree is not clean/);
      expect(result.out).toContain('tracked.txt');
      expect(result.out).toMatch(/FAIL/);
    });

    test('an untracked file fails', () => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'new-file.txt'), 'x\n');
      const result = runGate(repo);
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/working tree is not clean/);
      expect(result.out).toContain('new-file.txt');
    });

    test('an untracked file fails even when git is configured to hide untracked files', () => {
      const repo = makeRepo();
      git(repo.dir, 'config', 'status.showUntrackedFiles', 'no');
      fs.mkdirSync(path.join(repo.dir, 'src'));
      fs.writeFileSync(path.join(repo.dir, 'src', 'untested.js'), 'export default 1;\n');
      // the setting really does hide it from a plain status
      expect(git(repo.dir, 'status', '--porcelain')).toBe('');
      const result = runGate(repo);
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/working tree is not clean/);
      expect(result.out).toContain('src/untested.js');
    });

    test('a gitignored file alone does not count as dirty', () => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'ignored.log'), 'x\n');
      const result = runGate(repo);
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
    });

    test('lists at most 20 offending paths', () => {
      const repo = makeRepo();
      for (let i = 1; i <= 25; i++) fs.writeFileSync(path.join(repo.dir, `extra-${String(i).padStart(2, '0')}.txt`), 'x\n');
      const result = runGate(repo);
      expect(result.status).toBe(1);
      expect(result.out).toContain('extra-20.txt');
      expect(result.out).not.toContain('extra-21.txt');
      expect(result.out).toMatch(/and 5 more/);
    });
  });

  describe('CI checks', () => {
    test('a missing required check fails', () => {
      const result = runGate(makeRepo(), { runs: page([run('unit'), run('build')]) });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'e2e-lint': no GitHub Actions run found/);
    });

    test('a failed check fails', () => {
      const result = runGate(makeRepo(), { runs: page([run('unit'), run('build', { conclusion: 'failure' }), run('e2e-lint')]) });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'build'.*concluded failure/);
    });

    test('a check that is still running fails', () => {
      const result = runGate(makeRepo(), { runs: page([run('unit', { status: 'in_progress' }), run('build'), run('e2e-lint')]) });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'unit'.*in_progress, not completed/);
    });

    test('a green run from another app does not count', () => {
      const runs = page([run('unit', { app: 'some-other-app' }), run('build'), run('e2e-lint')]);
      const result = runGate(makeRepo(), { runs });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'unit': no GitHub Actions run found/);
    });

    test.each([
      ['newest first', true],
      ['oldest first', false]
    ])('an older cancelled run is ignored when a newer run succeeded (%s)', (_label, newestFirst) => {
      const older = run('unit', { id: 1, conclusion: 'cancelled' });
      const newer = run('unit', { id: 2 });
      const runs = page([...(newestFirst ? [newer, older] : [older, newer]), run('build'), run('e2e-lint')]);
      const result = runGate(makeRepo(), { runs });
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
    });

    test.each([
      ['newest first', true],
      ['oldest first', false]
    ])('an older success does not hide a newer cancelled run (%s)', (_label, newestFirst) => {
      const older = run('unit', { id: 1 });
      const newer = run('unit', { id: 2, conclusion: 'cancelled' });
      const runs = page([...(newestFirst ? [newer, older] : [older, newer]), run('build'), run('e2e-lint')]);
      const result = runGate(makeRepo(), { runs });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'unit'.*concluded cancelled/);
    });

    test('check runs spread over several paginated pages are all considered', () => {
      const runs = pages([run('unit')], [run('build'), run('e2e-lint')]);
      const result = runGate(makeRepo(), { runs });
      expect(result.status).toBe(0);
    });

    test('a green page followed by malformed data fails', () => {
      const result = runGate(makeRepo(), { runs: `${page(allGreen())}\n{"total_count": 1, "check_runs": [` });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not interpret the check runs/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('an empty list of pages fails', () => {
      const result = runGate(makeRepo(), { runs: '[]' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not interpret the check runs/);
    });

    test('FRONTEND_REQUIRED_CHECKS replaces the default list', () => {
      const repo = makeRepo();
      expect(runGate(repo, { runs: page([run('unit')]), env: { FRONTEND_REQUIRED_CHECKS: 'unit' } }).status).toBe(0);
      const result = runGate(repo, { env: { FRONTEND_REQUIRED_CHECKS: 'unit,smoke' } });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'smoke': no GitHub Actions run found/);
    });

    // Without `--` before the value, node would take these as its own options and could print nothing and exit 0.
    test.each(['--eval=process.exit(0)', '--version', '-p'])('a check name shaped like a node option (%s) is just a missing check', name => {
      const result = runGate(makeRepo(), { env: { FRONTEND_REQUIRED_CHECKS: name } });
      expect(result.status).toBe(1);
      expect(result.out).toContain(`'${name}': no GitHub Actions run found`);
      expect(result.out).not.toMatch(/PASS/);
    });
  });

  describe('which checkout is verified', () => {
    test('started from a directory other than the checkout root fails', () => {
      const repo = makeRepo();
      const result = runGate(repo, { cwd: os.tmpdir() });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/is not the checkout being verified/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('started from a subdirectory of the checkout fails', () => {
      const repo = makeRepo();
      fs.mkdirSync(path.join(repo.dir, 'scripts', 'release', 'deeper'));
      const result = runGate(repo, { cwd: path.join(repo.dir, 'scripts', 'release', 'deeper') });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/is not the checkout being verified/);
    });

    test('started from another checkout that is clean and green fails', () => {
      const repo = makeRepo();
      const other = makeRepo({ tracked: 'other\n' });
      const result = runGate(repo, { cwd: other.dir });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/is not the checkout being verified/);
    });

    // The checkout docker would build is dirty; the override points git at a clean checkout whose commit is green.
    test.each([['GIT_DIR'], ['GIT_WORK_TREE'], ['GIT_INDEX_FILE'], ['GIT_DIR and GIT_WORK_TREE']])('%s pointing at another checkout is refused', label => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'tracked.txt'), 'two\n');
      const other = makeRepo({ tracked: 'other\n' });
      const overrides = {
        GIT_DIR: { GIT_DIR: path.join(other.dir, '.git') },
        GIT_WORK_TREE: { GIT_WORK_TREE: other.dir },
        GIT_INDEX_FILE: { GIT_INDEX_FILE: path.join(other.dir, '.git', 'index') },
        'GIT_DIR and GIT_WORK_TREE': { GIT_DIR: path.join(other.dir, '.git'), GIT_WORK_TREE: other.dir }
      }[label];
      const result = runGate(repo, { env: { ...overrides, FAKE_GH_EXPECTED_SHA: other.sha } });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/git override in the environment/);
      expect(result.out).toContain(Object.keys(overrides)[0]);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('a script that is not at the top level of its git checkout fails', () => {
      const repo = makeRepo();
      const nested = path.join(repo.dir, 'sub');
      fs.mkdirSync(path.join(nested, 'scripts', 'release'), { recursive: true });
      const script = path.join(nested, 'scripts', 'release', 'require-deploy-gate.sh');
      fs.copyFileSync(gateScript, script);
      git(repo.dir, 'add', '-A');
      git(repo.dir, 'commit', '-q', '-m', 'nested copy');
      const result = runGate(repo, { cwd: nested, script, sha: git(repo.dir, 'rev-parse', 'HEAD') });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/not the top level of a git checkout/);
    });
  });

  describe('fails closed', () => {
    test('gh not installed and curl not installed', () => {
      const result = runGate(makeRepo(), { ghOnPath: false });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/gh \(GitHub CLI\) is not installed or not logged in, and curl was not found/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('gh not logged in and curl not installed', () => {
      const result = runGate(makeRepo(), { ghAuth: false });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/and curl was not found/);
    });

    test('commit lookup returns non-zero (commit not on GitHub)', () => {
      const result = runGate(makeRepo(), { failOn: 'commit' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/not found on GitHub/);
    });

    test('check-runs call returns non-zero', () => {
      const result = runGate(makeRepo(), { failOn: 'runs' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not read check runs/);
    });

    test('check-runs response is not the expected JSON', () => {
      const result = runGate(makeRepo(), { runs: 'not json' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not interpret the check runs/);
    });

    test('a green gh response followed by a NUL byte fails', () => {
      const result = runGate(makeRepo(), { nul: true });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/not valid JSON/);
      expect(result.out).not.toMatch(/PASS/);
    });
  });

  // gh missing or not logged in: the public REST API is read with curl, as one complete JSON body.
  describe('without an authenticated gh (public API through curl)', () => {
    const noGh = { ghOnPath: false, curlOnPath: true };
    const unauthenticatedGh = { ghOnPath: true, ghAuth: false, curlOnPath: true };

    test.each([
      ['gh not installed', noGh],
      ['gh installed but not logged in', unauthenticatedGh]
    ])('all required checks green passes (%s)', (_label, options) => {
      const repo = makeRepo();
      const result = runGate(repo, options);
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
      expect(result.out).toContain(repo.sha);
      expect(result.out).toMatch(/public GitHub API with curl/);
    });

    test.each([
      ['gh not installed', noGh],
      ['gh installed but not logged in', unauthenticatedGh]
    ])('a red check fails (%s)', (_label, options) => {
      const curlBody = body([run('unit'), run('build', { conclusion: 'failure' }), run('e2e-lint')]);
      const result = runGate(makeRepo(), { ...options, curlBody });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'build'.*concluded failure/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('a missing, running or foreign-app check fails', () => {
      const curlBody = body([run('unit', { status: 'in_progress' }), run('build', { app: 'some-other-app' })]);
      const result = runGate(makeRepo(), { ...noGh, curlBody });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'unit'.*in_progress, not completed/);
      expect(result.out).toMatch(/'build': no GitHub Actions run found/);
      expect(result.out).toMatch(/'e2e-lint': no GitHub Actions run found/);
    });

    test.each([
      ['newest first', true],
      ['oldest first', false]
    ])('the newest run of a name decides (%s)', (_label, newestFirst) => {
      const older = run('unit', { id: 1, conclusion: 'cancelled' });
      const newer = run('unit', { id: 2 });
      const curlBody = body([...(newestFirst ? [newer, older] : [older, newer]), run('build'), run('e2e-lint')]);
      expect(runGate(makeRepo(), { ...noGh, curlBody }).status).toBe(0);

      const worse = run('unit', { id: 3, conclusion: 'cancelled' });
      const result = runGate(makeRepo(), { ...noGh, curlBody: body([run('unit', { id: 2 }), worse, run('build'), run('e2e-lint')]) });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/'unit'.*concluded cancelled/);
    });

    test('curl failing (non-2xx, network error) fails', () => {
      const result = runGate(makeRepo(), { ...noGh, curlFail: true });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not read check runs/);
      expect(result.out).not.toMatch(/PASS/);
    });

    // curl -f exits 0 for a final 3xx (for example a redirect without a Location header), so the status is checked itself;
    // GitHub answers this request with 200, so anything else fails
    test.each(['201', '204', '299', '301', '302', '304', '199', '404', '500', ''])('a final HTTP status of %p with a green body fails', curlStatus => {
      const result = runGate(makeRepo(), { ...noGh, curlStatus });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/answered HTTP .*not 200/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test.each(['200'])('a final HTTP status of %s with a green body passes', curlStatus => {
      const result = runGate(makeRepo(), { ...noGh, curlStatus });
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
    });

    // bash drops NUL bytes from a command substitution, which would turn this body into valid JSON; node must see it
    test('a green body followed by a NUL byte fails', () => {
      const result = runGate(makeRepo(), { ...noGh, nul: true });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/not valid JSON/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test.each([
      ['not JSON', 'not json'],
      ['empty', ''],
      ['truncated', body(allGreen()).slice(0, -20)],
      ['a green body followed by garbage', `${body(allGreen())}\n{"total_count": 1, "check_runs": [`],
      ['a JSON array instead of an object', '[]'],
      ['an error object', JSON.stringify({ message: 'Not Found' })],
      ['more runs than the one page returned', JSON.stringify({ total_count: 150, check_runs: allGreen() })]
    ])('a malformed or incomplete body fails (%s)', (_label, curlBody) => {
      const result = runGate(makeRepo(), { ...noGh, curlBody });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/could not interpret the check runs/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('gh installed and logged in is used, curl is not', () => {
      // a curl that would fail the gate if it were called
      const result = runGate(makeRepo(), { curlOnPath: true, curlFail: true });
      expect(result.status).toBe(0);
      expect(result.out).not.toMatch(/curl/);
    });

    test('a logged-in gh that fails does not fall back to curl', () => {
      const result = runGate(makeRepo(), { curlOnPath: true, failOn: 'commit' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/not found on GitHub/);
    });

    test('gh not logged in and curl not installed fails even though gh is on PATH', () => {
      const result = runGate(makeRepo(), { ghOnPath: true, ghAuth: false, curlOnPath: false });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/curl was not found/);
    });

    test('a dirty tree still fails on the curl path', () => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'tracked.txt'), 'two\n');
      const result = runGate(repo, noGh);
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/working tree is not clean/);
    });
  });

  describe('--sha', () => {
    const second = repo => {
      fs.writeFileSync(path.join(repo.dir, 'tracked.txt'), 'two\n');
      git(repo.dir, 'commit', '-q', '-am', 'second');
      return git(repo.dir, 'rev-parse', 'HEAD');
    };

    test('HEAD equal to --sha passes and the CI lookup is for that sha', () => {
      const repo = makeRepo();
      const result = runGate(repo, { args: ['--sha', repo.sha] });
      expect(result.status).toBe(0);
      expect(result.out).toContain(`commit ${repo.sha} is clean`);
    });

    test('HEAD equal to --sha passes on the curl path too', () => {
      const repo = makeRepo();
      expect(runGate(repo, { args: ['--sha', repo.sha], ghOnPath: false, curlOnPath: true }).status).toBe(0);
    });

    test('HEAD different from --sha fails', () => {
      const repo = makeRepo();
      const head = second(repo);
      const result = runGate(repo, { args: ['--sha', repo.sha], sha: repo.sha });
      expect(result.status).toBe(1);
      expect(result.out).toContain(`HEAD (${head}) is not the commit being deployed (${repo.sha})`);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('HEAD different from --sha fails even when CI is green for both commits', () => {
      const repo = makeRepo();
      const old = repo.sha;
      second(repo);
      const result = runGate(repo, { args: ['--sha', old], sha: old, ghOnPath: false, curlOnPath: true });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/is not the commit being deployed/);
    });

    // A replace ref that makes the commit look like different content must not be honored: the working tree matches the
    // original objects, so the gate passes only because it verifies those.
    test('a local replace ref does not make a clean tree look dirty', () => {
      const repo = makeRepo();
      const emptyFile = path.join(scratchDir('deploy-gate-blob-'), 'empty');
      fs.writeFileSync(emptyFile, '');
      const blob = git(repo.dir, 'hash-object', '-w', emptyFile);
      expect(blob).toMatch(/^[0-9a-f]{40}$/);
      const tree = spawnSync('git', ['mktree'], { cwd: repo.dir, env: gitEnv, input: `100644 blob ${blob}\ttracked.txt\n`, encoding: 'utf8' }).stdout.trim();
      git(repo.dir, 'update-ref', `refs/replace/${repo.sha}`, git(repo.dir, 'commit-tree', tree, '-m', 'replacement'));
      // honored replacement: HEAD's tree has an empty tracked.txt, the working tree has "one"
      expect(git(repo.dir, 'status', '--porcelain')).not.toBe('');
      const result = runGate(repo, { args: ['--sha', repo.sha] });
      expect(result.status).toBe(0);
      expect(result.out).toMatch(/PASS/);
    });

    test('a dirty tree fails even when HEAD equals --sha', () => {
      const repo = makeRepo();
      fs.writeFileSync(path.join(repo.dir, 'tracked.txt'), 'two\n');
      const result = runGate(repo, { args: ['--sha', repo.sha] });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/working tree is not clean/);
    });

    test('CI that is red for --sha fails', () => {
      const repo = makeRepo();
      const runs = page([run('unit'), run('build', { conclusion: 'failure' }), run('e2e-lint')]);
      expect(runGate(repo, { args: ['--sha', repo.sha], runs }).status).toBe(1);
    });

    test.each([
      ['a short sha', repo => repo.sha.slice(0, 7)],
      ['an uppercase sha', repo => repo.sha.toUpperCase()],
      ['a branch name', () => 'HEAD'],
      ['an empty value', () => '']
    ])('%s is refused', (_label, value) => {
      const repo = makeRepo();
      const result = runGate(repo, { args: ['--sha', value(repo)] });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/--sha/);
      expect(result.out).not.toMatch(/PASS/);
    });

    test('--sha without a value, twice, or an unknown argument is refused', () => {
      const repo = makeRepo();
      expect(runGate(repo, { args: ['--sha'] }).status).toBe(1);
      expect(runGate(repo, { args: ['--sha', repo.sha, '--sha', repo.sha] }).status).toBe(1);
      const unknown = runGate(repo, { args: ['--force'] });
      expect(unknown.status).toBe(1);
      expect(unknown.out).toMatch(/unknown argument/);
    });
  });
});

describe('deploy.sh', () => {
  test('runs the deploy gate right after the banner and before any aws or docker command', () => {
    const lines = fs.readFileSync(deployScript, 'utf8').split('\n');
    const bannerLine = lines.findIndex(line => line.includes('=== DS2 Frontend Deploy ==='));
    const gateLine = lines.findIndex(line => line.includes('scripts/release/require-deploy-gate.sh'));
    // an aws or docker invocation: the command word at the start of a line or after ( | & ; ` or whitespace
    const cloudCommand = /(^|[\s(|&;`])(\S*\/)?(aws|docker)\s/;
    const firstCloudLine = lines.findIndex(line => !line.trim().startsWith('#') && cloudCommand.test(line));

    expect(bannerLine).toBeGreaterThanOrEqual(0);
    expect(gateLine).toBeGreaterThan(bannerLine);
    expect(firstCloudLine).toBeGreaterThan(gateLine);
    // a failing gate must stop the deploy
    expect(lines[gateLine]).toMatch(/\|\|\s*\{.*exit 1/);
    expect(lines[gateLine].trim()).toBe(
      'bash scripts/release/require-deploy-gate.sh --sha "$SHA" || { echo "Refusing to deploy: CI must pass for this exact commit."; exit 1; }'
    );
  });

  describe('builds the gated commit, not the working tree', () => {
    const source = fs.readFileSync(deployScript, 'utf8');
    const lines = source.split('\n');
    const code = lines.filter(line => !line.trim().startsWith('#'));
    // shell statements with backslash continuations joined onto one line
    const statements = code.join('\n').replace(/\\\n\s*/g, '');
    const indexOfLine = text => lines.findIndex(line => line.trim() === text);

    test('changes into the checkout root and resolves HEAD once, right after the banner, before the gate', () => {
      const banner = lines.findIndex(line => line.includes('=== DS2 Frontend Deploy ==='));
      const cd = indexOfLine('cd "$(dirname "$0")"');
      const noReplace = indexOfLine('export GIT_NO_REPLACE_OBJECTS=1');
      const resolve = indexOfLine('SHA=$(git rev-parse HEAD)');
      const gate = lines.findIndex(line => line.includes('require-deploy-gate.sh'));
      expect(cd).toBeGreaterThan(banner);
      // replace refs are switched off before the first git call
      expect(noReplace).toBeGreaterThan(cd);
      expect(resolve).toBeGreaterThan(noReplace);
      expect(gate).toBeGreaterThan(resolve);
      // nothing but comments and blank lines between the banner and the cd
      expect(lines.slice(banner + 1, cd).filter(line => line.trim() && !line.trim().startsWith('#'))).toEqual([]);
      // HEAD is read exactly once; everything else works from $SHA
      expect(statements.match(/rev-parse[^\n]*\bHEAD\b/g)).toHaveLength(1);
      expect(statements).not.toMatch(/git (checkout|switch|pull|merge|reset|stash)\b/);
    });

    test('the image is built from git archive of the gated SHA on stdin, and no docker build reads the working tree', () => {
      const builds = statements.split('\n').filter(statement => /\bdocker build\b/.test(statement));
      expect(builds).toHaveLength(1);
      expect(builds[0]).toMatch(/^git archive --format=tar "\$SHA" \| docker build --platform linux\/amd64 --no-cache /);
      expect(builds[0]).toMatch(/ -t "\$\{ECR_REPO\}:\$\{VERSION_TAG\}" -$/);
      // no build context argument that is the working tree
      expect(builds[0]).not.toMatch(/ \.\s*$/);
      expect(builds[0]).not.toMatch(/ (\.|\$PWD|\$\(pwd\))\s*(\||$)/);
      // the archive is of the pinned SHA, never of HEAD or a branch
      expect(statements.match(/git archive[^\n|]*/g)).toEqual(['git archive --format=tar "$SHA" ']);
    });

    // The production endpoint and client ID are checked by shape: their literal values must not be written anywhere
    // in src/ (hardcodedProductionConfig.guard.test.js), and the Dockerfile refuses a build without a client ID.
    test('the three --build-arg lines are present with production-shaped values', () => {
      const args = lines.filter(line => /--build-arg/.test(line));
      expect(args).toHaveLength(3);
      expect(args[0]).toBe('  --build-arg REACT_APP_ENV=production \\');
      expect(args[1]).toMatch(/^ {2}--build-arg REACT_APP_API_PROD_ENDPOINT=https:\/\/[a-z0-9.-]+\.[a-z]+\/ds2_backend \\$/);
      expect(args[2]).toMatch(/^ {2}--build-arg REACT_APP_GOOGLE_CLIENT_ID=\d+-[a-z0-9]+\.apps\.[a-z]+\.com \\$/);
      expect(source.match(/--build-arg/g)).toHaveLength(3);
    });

    test('the version tag uses the short form of the same SHA', () => {
      expect(lines).toContain('GIT_SHA=$(git rev-parse --short "$SHA")');
      expect(lines).toContain('VERSION_TAG="${TIMESTAMP}-${GIT_SHA}"');
      expect(statements).not.toMatch(/nogit/);
    });

    test('a failing git archive stops the deploy (pipefail)', () => {
      expect(code.map(line => line.trim())).toContain('set -o pipefail');
      expect(code.map(line => line.trim())).toContain('set -e');
    });
  });

  // Runs a copy of deploy.sh with aws and docker stubbed, from the checkout root or from another checkout's directory.
  // The docker stub logs its arguments and saves the build context it receives on stdin (a tar) to a file.
  // $mutateAfterGate makes the aws stub edit the working tree and add a commit during the ECR login, i.e. after the gate
  // has passed and before the build.
  describe('running the script', () => {
    const runDeploy = ({ failOn = '', fromOtherDir = false, mutateAfterGate = false, replaceAfterGate = false } = {}) => {
      const deployRepo = makeRepo({ withDeploy: true });
      const otherRepo = makeRepo({ tracked: 'other\n' });
      // a gitignored file that must never reach the build context (the gate treats the tree as clean)
      fs.writeFileSync(path.join(deployRepo.dir, 'ignored.log'), 'local only\n');
      const stubBin = scratchDir('deploy-gate-stubs-');
      const log = path.join(stubBin, 'docker.log');
      const contextTar = path.join(stubBin, 'context.tar');
      fs.writeFileSync(
        path.join(stubBin, 'docker'),
        `#!/bin/sh\necho "$PWD :: $*" >> "$DOCKER_LOG"\ncase "$1" in\n  build) cat > "$DOCKER_CONTEXT" ;;\n  login) cat > /dev/null ;;\nesac\n`,
        { mode: 0o755 }
      );
      const mutate = `    echo 'edited after the gate' > "$DEPLOY_DIR/tracked.txt"\n    echo 'late' > "$DEPLOY_DIR/late.txt"\n    git -C "$DEPLOY_DIR" add -A\n    git -C "$DEPLOY_DIR" commit -q -m 'after the gate'\n    echo 'edited again' > "$DEPLOY_DIR/tracked.txt"\n    echo 'late untracked' > "$DEPLOY_DIR/untracked-late.txt"\n`;
      // a local replace ref that swaps the gated commit for one whose tracked.txt says "replaced"
      const replace = `    blob=$(printf 'replaced\\n' | git -C "$DEPLOY_DIR" hash-object -w --stdin)\n    tree=$(printf '100644 blob %s\\ttracked.txt\\n' "$blob" | git -C "$DEPLOY_DIR" mktree)\n    substitute=$(git -C "$DEPLOY_DIR" commit-tree "$tree" -m replacement)\n    git -C "$DEPLOY_DIR" update-ref "refs/replace/$GATED_SHA" "$substitute"\n`;
      fs.writeFileSync(
        path.join(stubBin, 'aws'),
        `#!/bin/sh\ncase "$*" in\n  *get-caller-identity*) echo 123456789012 ;;\n  *list-tasks*) echo None ;;\n  *get-login-password*)\n${mutateAfterGate ? mutate : ''}${replaceAfterGate ? replace : ''}    echo token ;;\nesac\nexit 0\n`,
        { mode: 0o755 }
      );
      const script = path.join(deployRepo.dir, 'deploy.sh');
      const result = spawnSync('/bin/bash', [script], {
        cwd: fromOtherDir ? otherRepo.dir : deployRepo.dir,
        env: {
          ...gitEnv,
          PATH: [stubBin, fakeBin, toolBin, process.env.PATH].join(path.delimiter),
          FAKE_GH_CHECK_RUNS: page(allGreen()),
          FAKE_GH_FAIL_ON: failOn,
          FAKE_GH_EXPECTED_SHA: deployRepo.sha,
          DOCKER_LOG: log,
          DOCKER_CONTEXT: contextTar,
          DEPLOY_DIR: deployRepo.dir,
          GATED_SHA: deployRepo.sha
        },
        encoding: 'utf8'
      });
      const dockerLog = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
      const tarList = () => {
        const listing = spawnSync('tar', ['-tf', contextTar], { encoding: 'utf8' });
        if (listing.status !== 0) throw new Error(`tar -tf failed: ${listing.stderr}`);
        return listing.stdout.split('\n').filter(Boolean);
      };
      const tarFile = name => {
        const extracted = spawnSync('tar', ['-xOf', contextTar, name], { encoding: 'utf8' });
        if (extracted.status !== 0) throw new Error(`tar -xOf ${name} failed: ${extracted.stderr}`);
        return extracted.stdout;
      };
      return { deployRepo, otherRepo, dockerLog, tarList, tarFile, status: result.status, out: `${result.stdout}${result.stderr}` };
    };

    test('started from the checkout root, gates and then builds an archive of that commit', () => {
      const result = runDeploy();
      expect(result.status).toBe(0);
      expect(result.out).toContain(`deploy gate: PASS - commit ${result.deployRepo.sha}`);
      const build = result.dockerLog.split('\n').find(line => line.includes(' :: build '));
      expect(build).toBeDefined();
      expect(fs.realpathSync(build.split(' :: ')[0])).toBe(fs.realpathSync(result.deployRepo.dir));
      // build arguments are untouched; the context is stdin (a tar), not the current directory
      expect(build).toContain('--build-arg REACT_APP_ENV=production');
      expect(build).toMatch(new RegExp(` -t ds2-prod-frontend:\\d{8}-\\d{6}-${result.deployRepo.sha.slice(0, 7)} -$`));
      expect(build).not.toMatch(/ \.$/);
    });

    test('the build context holds the commit and none of the git-ignored files', () => {
      const result = runDeploy();
      expect(result.status).toBe(0);
      const files = result.tarList();
      expect(files).toEqual(expect.arrayContaining(['tracked.txt', '.gitignore', 'deploy.sh']));
      expect(files).not.toContain('ignored.log');
      expect(files.filter(name => name.startsWith('.git/'))).toEqual([]);
      expect(result.tarFile('tracked.txt')).toBe('one\n');
    });

    test('edits and a new commit made after the gate do not change what is built or how it is tagged', () => {
      const result = runDeploy({ mutateAfterGate: true });
      expect(result.status).toBe(0);
      // the checkout really did change underneath the script
      expect(git(result.deployRepo.dir, 'rev-parse', 'HEAD')).not.toBe(result.deployRepo.sha);
      expect(fs.readFileSync(path.join(result.deployRepo.dir, 'tracked.txt'), 'utf8')).toBe('edited again\n');
      // the image is still the gated commit
      expect(result.tarFile('tracked.txt')).toBe('one\n');
      const files = result.tarList();
      expect(files).not.toContain('late.txt');
      expect(files).not.toContain('untracked-late.txt');
      const gatedShort = result.deployRepo.sha.slice(0, 7);
      const tagged = result.dockerLog.split('\n').filter(line => /:\d{8}-\d{6}-/.test(line));
      expect(tagged.length).toBeGreaterThan(0);
      tagged.forEach(line => expect(line).toContain(`-${gatedShort}`));
    });

    test('a replace ref added after the gate does not change what is built', () => {
      const result = runDeploy({ replaceAfterGate: true });
      expect(result.status).toBe(0);
      // the replace ref really does swap the commit for git calls that honor it
      expect(git(result.deployRepo.dir, 'show', 'HEAD:tracked.txt')).toBe('replaced');
      // the image is still the original commit
      expect(result.tarFile('tracked.txt')).toBe('one\n');
    });

    test('started from another directory, it gates and builds the checkout that holds deploy.sh', () => {
      const result = runDeploy({ fromOtherDir: true });
      expect(result.status).toBe(0);
      expect(result.out).toContain(`deploy gate: PASS - commit ${result.deployRepo.sha}`);
      const build = result.dockerLog.split('\n').find(line => line.includes(' :: build '));
      expect(fs.realpathSync(build.split(' :: ')[0])).toBe(fs.realpathSync(result.deployRepo.dir));
      expect(result.tarFile('tracked.txt')).toBe('one\n');
    });

    test('a failing gate stops the deploy before docker runs', () => {
      const result = runDeploy({ failOn: 'commit' });
      expect(result.status).toBe(1);
      expect(result.out).toMatch(/Refusing to deploy: CI must pass for this exact commit\./);
      expect(result.dockerLog).toBe('');
    });
  });
});
