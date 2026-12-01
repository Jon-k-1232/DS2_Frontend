#!/bin/bash
# Deploy gate: succeeds only when the exact commit about to be built has passed CI.
#
#   usage: require-deploy-gate.sh [--sha <full commit sha>]
#   deploy.sh resolves HEAD once and passes it with --sha, then builds an archive of that
#   same sha. Without --sha the gate verifies the current HEAD.
#
#   a. HEAD is the commit being deployed (equals --sha when given) and the working tree is
#      clean, so what is checked out is what was tested.
#      The script must also be started from that checkout's root, and no GIT_DIR /
#      GIT_WORK_TREE style override may be set.
#   b. The commit exists on GitHub and the newest GitHub Actions run of every required check
#      on that sha is completed/success. Older runs of the same name (a cancelled
#      duplicate, a flaky first attempt) do not matter; the newest run decides.
#      Read through `gh` when it is installed and authenticated; otherwise through GitHub's
#      public REST API with curl (the repository is public).
#
# There is deliberately no bypass flag or environment variable. Every failed condition
# prints one line; anything we cannot verify (no gh and no curl, API error, non-200 status,
# bad or truncated JSON) fails closed.
# Written for bash 3.2 (macOS /bin/bash) with set -u: no arrays, no mapfile.
set -u

GITHUB_REPO="Jon-k-1232/DS2_Frontend"
# Job names in .github/workflows/ci.yml. Comma separated.
REQUIRED_CHECKS="${FRONTEND_REQUIRED_CHECKS:-unit,build,e2e-lint}"
MAX_LISTED=20

failed=0
fail() {
  printf 'deploy gate: %s\n' "$1" >&2
  failed=1
}

sha_re='^([0-9a-f]{40}|[0-9a-f]{64})$'

WANT_SHA=""
sha_given=0
while [ $# -gt 0 ]; do
  case "$1" in
    --sha)
      if [ $# -lt 2 ] || [ "$sha_given" -eq 1 ]; then
        echo "deploy gate: --sha needs exactly one value (the full commit sha)" >&2
        exit 1
      fi
      sha_given=1
      WANT_SHA="$2"
      shift 2
      ;;
    *)
      echo "deploy gate: unknown argument '$1' (usage: require-deploy-gate.sh [--sha <full commit sha>])" >&2
      exit 1
      ;;
  esac
done
if [ "$sha_given" -eq 1 ] && ! [[ $WANT_SHA =~ $sha_re ]]; then
  echo "deploy gate: --sha must be a full lowercase commit sha, got '$WANT_SHA'" >&2
  exit 1
fi

# Reads the JSON printed by GitHub on stdin and prints one line per required check that is not green.
# Mode "pages": the JSON array of pages printed by `gh api --paginate --slurp`.
# Mode "rest": curl's output for the REST API, the body followed by "\n<final http status>" (curl -w). The status
# must be 200 (what GitHub returns for this request), and the body is the one object returned by the API (no pagination), which must be complete:
# total_count has to equal the number of check runs it carries.
# The response is piped straight into node (never held in a shell variable, which would drop NUL bytes).
IFS= read -r -d '' PARSER <<'JS' || true
const names = String(process.argv[1] || '').split(',').map(s => s.trim()).filter(Boolean);
if (names.length === 0) {
  console.error('no required check names');
  process.exit(2);
}
let text = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { text += chunk; });
process.stdin.on('end', () => {
  if (process.argv[2] === 'rest') {
    // -f only rejects 4xx/5xx; a final 3xx (for example without a Location header) exits 0, so check the status itself.
    const cut = text.lastIndexOf('\n');
    const status = cut < 0 ? '' : text.slice(cut + 1);
    if (status !== '200') {
      console.error('the GitHub API answered HTTP ' + (status || '(no status)') + ', not 200');
      process.exit(2);
    }
    text = text.slice(0, cut);
  }
  // `gh api --paginate --slurp` prints one JSON array holding every page. Parse all of
  // it: trailing garbage or a truncated page is an incomplete answer and must fail.
  let pages;
  try {
    pages = JSON.parse(text);
  } catch (error) {
    console.error('check-runs response is not valid JSON');
    process.exit(2);
  }
  if (process.argv[2] === 'rest') {
    if (!pages || !Array.isArray(pages.check_runs) || pages.total_count !== pages.check_runs.length) {
      console.error('unexpected or incomplete check-runs response');
      process.exit(2);
    }
    pages = [pages];
  }
  if (!Array.isArray(pages) || pages.length === 0 || pages.some(p => !p || !Array.isArray(p.check_runs))) {
    console.error('unexpected check-runs response');
    process.exit(2);
  }
  const runs = [].concat(...pages.map(p => p.check_runs)).filter(r => r.app && r.app.slug === 'github-actions');
  for (const name of names) {
    const mine = runs.filter(r => r.name === name);
    if (mine.length === 0) {
      console.log("'" + name + "': no GitHub Actions run found for this commit");
      continue;
    }
    const newest = mine.reduce((a, b) => (b.id > a.id ? b : a));
    if (newest.status !== 'completed') {
      console.log("'" + name + "': newest run (id " + newest.id + ") is " + newest.status + ", not completed");
    } else if (newest.conclusion !== 'success') {
      console.log("'" + name + "': newest run (id " + newest.id + ") concluded " + newest.conclusion + ", not success");
    }
  }
});
JS

src="${BASH_SOURCE[0]}"
case "$src" in
  */*) script_dir="${src%/*}" ;;
  *) script_dir="." ;;
esac
ROOT="$(cd -P "$script_dir/../.." 2>/dev/null && pwd -P)" || {
  echo "deploy gate: cannot resolve the repo root from $src" >&2
  exit 1
}

# deploy.sh changes into the checkout root before calling the gate. The current directory must be the
# checkout verified below, not some other directory that happens to contain a clean, green commit.
BUILD_DIR="$(pwd -P 2>/dev/null)" || BUILD_DIR=""
if [ "$BUILD_DIR" != "$ROOT" ]; then
  fail "the build directory (${BUILD_DIR:-unknown}) is not the checkout being verified ($ROOT); run deploy.sh from the repo root"
fi

# Local replace refs (refs/replace/*) can make git show other objects than the ones the sha names. Verify the
# original objects, the same ones deploy.sh archives.
export GIT_NO_REPLACE_OBJECTS=1

# Environment variables that point git at a repository, work tree or index other than $ROOT would let the
# queries below describe a different checkout than the one being deployed. Refuse before asking git anything.
git_override=""
for var in GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT; do
  if [ -n "${!var+x}" ]; then
    git_override="${git_override:+$git_override }$var"
  fi
done

SHA=""
if [ -n "$git_override" ]; then
  fail "git override in the environment ($git_override) could point git at a different checkout than the one being deployed; unset it"
elif ! top="$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null)" || ! top="$(cd -P "$top" 2>/dev/null && pwd -P)" || [ "$top" != "$ROOT" ]; then
  fail "$ROOT is not the top level of a git checkout (git reports ${top:-nothing}), so the build cannot be tied to a commit"
else
  head="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null)" || head=""
  if ! [[ $head =~ $sha_re ]]; then
    fail "cannot read the HEAD commit of $ROOT"
  elif [ -n "$WANT_SHA" ] && [ "$head" != "$WANT_SHA" ]; then
    # CI is still looked up for the requested sha below, but the gate cannot pass.
    fail "HEAD ($head) is not the commit being deployed ($WANT_SHA); the checkout changed after the sha was chosen"
    SHA="$WANT_SHA"
  else
    SHA="$head"
  fi

  # a. Working tree clean (tracked and untracked; gitignored files are not reported).
  # --untracked-files=all so a local status.showUntrackedFiles=no cannot hide untested files.
  if ! dirty="$(git -C "$ROOT" status --porcelain --untracked-files=all)"; then
    fail "git status failed in $ROOT, cannot tell whether the working tree is clean"
  elif [ -n "$dirty" ]; then
    total=0
    listed=""
    while IFS= read -r line; do
      [ -n "$line" ] || continue
      total=$((total + 1))
      if [ "$total" -le "$MAX_LISTED" ]; then
        listed="${listed}"$'\n'"    ${line}"
      fi
    done <<< "$dirty"
    if [ "$total" -gt "$MAX_LISTED" ]; then
      listed="${listed}"$'\n'"    ... and $((total - MAX_LISTED)) more"
    fi
    fail "working tree is not clean ($total changed path(s)); the deployed commit must be exactly what was tested. Commit or remove:${listed}"
  fi
fi

# Runs the command in $2... and pipes its output straight into the node parser (mode $1: pages|rest), so the
# response is never captured in a shell variable. Prints the parser's findings, one line per required check that
# is not green. Returns 0 when both sides succeeded, 10 when the command failed, 11 when only the parser failed.
# `--` ends node's own options, so a check name that looks like one is just a (missing) check name.
fetch_runs() {
  mode="$1"
  shift
  "$@" | node -e "$PARSER" -- "$REQUIRED_CHECKS" "$mode"
  # PIPESTATUS must be read by the very next command
  case "${PIPESTATUS[*]}" in
    "0 0") return 0 ;;
    "0 "*) return 11 ;;
    *) return 10 ;;
  esac
}

# Same arguments as fetch_runs. Fails once per required check that is not green, and when the answer could not be
# read or understood.
evaluate_runs() {
  problems="$(fetch_runs "$@")"
  code=$?
  if [ "$code" -eq 10 ]; then
    fail "could not read check runs for $SHA from GitHub (commit not pushed, rate limit, network error or non-200 answer)"
  elif [ "$code" -ne 0 ]; then
    fail "could not interpret the check runs GitHub returned for $SHA (is node installed?)"
  elif [ -n "$problems" ]; then
    while IFS= read -r line; do
      fail "CI check $line"
    done <<< "$problems"
  fi
}

# b. CI passed on this exact sha. Prefer an authenticated gh; with gh missing or not logged in, read GitHub's
# public REST API with curl. --hostname pins github.com so a configured GitHub Enterprise host cannot
# answer for a repository with the same owner and name.
if [ -n "$SHA" ]; then
  use_gh=1
  if ! command -v gh >/dev/null 2>&1; then
    use_gh=0
  elif ! gh auth status --hostname github.com >/dev/null 2>&1; then
    use_gh=0
  fi

  if [ "$use_gh" -eq 1 ]; then
    got="$(gh api --hostname github.com "repos/$GITHUB_REPO/commits/$SHA" --jq .sha)" || got=""
    if [ "$got" != "$SHA" ]; then
      fail "commit $SHA not found on GitHub in $GITHUB_REPO (push it first), or the GitHub API call failed"
    else
      evaluate_runs pages gh api --hostname github.com --paginate --slurp "repos/$GITHUB_REPO/commits/$SHA/check-runs?per_page=100&filter=all"
    fi
  elif ! command -v curl >/dev/null 2>&1; then
    fail "gh (GitHub CLI) is not installed or not logged in, and curl was not found; cannot confirm CI passed for $SHA"
  else
    echo "deploy gate: gh is not installed or not logged in; reading check runs from the public GitHub API with curl" >&2
    # -f makes 4xx/5xx an error; -w appends the final HTTP status after the body so the parser can require 200
    # (a final 3xx exits 0 under -f). One page of 100 runs; a response that says there are more fails in the parser.
    evaluate_runs rest curl -fsSL -H 'Accept: application/vnd.github+json' -w '\n%{http_code}' "https://api.github.com/repos/$GITHUB_REPO/commits/$SHA/check-runs?per_page=100"
  fi
fi

if [ "$failed" -eq 0 ]; then
  echo "deploy gate: PASS - commit $SHA is clean and passed CI ($REQUIRED_CHECKS)"
  exit 0
fi
echo "deploy gate: FAIL - commit ${SHA:-unknown} is not cleared to deploy" >&2
exit 1
