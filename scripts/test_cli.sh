#!/usr/bin/env bash
# Smoke test for the npx installer: pack the package, then init and update a hub.
# Usage: bash scripts/test_cli.sh
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
stub=""
trap '[ -n "$stub" ] && kill "$stub" 2>/dev/null; rm -rf "$work"' EXIT

cd "$repo"
npm pack --silent --pack-destination "$work" >/dev/null
tgz=$(ls "$work"/bigbang-kb-*.tgz)

# The package holds the CLI and the skills, and nothing else of the repo.
if tar -tzf "$tgz" | grep -qE "^package/(scripts|projects|\.github)/"; then
  echo "FAIL: package contains repo-only folders"; exit 1
fi

# Pass the tarball as a relative path: npm on Windows can't read Git Bash's /tmp paths.
run() { (cd "$work" && npx --yes "./$(basename "$tgz")" "$@" </dev/null); }

run init --dir hub >/dev/null
for s in bigbang gravity; do
  test -f "$work/hub/.claude/skills/$s/SKILL.md" || { echo "FAIL: $s not installed"; exit 1; }
done
test -d "$work/hub/projects" || { echo "FAIL: no projects/"; exit 1; }

# init again must refuse; update must keep projects and project skills.
if run init --dir hub >/dev/null 2>&1; then echo "FAIL: second init didn't refuse"; exit 1; fi
mkdir -p "$work/hub/projects/demo" "$work/hub/.claude/skills/demo"
echo "keep" > "$work/hub/projects/demo/T0.yaml"
printf -- '---\nname: demo\n---\n' > "$work/hub/.claude/skills/demo/SKILL.md"
run update --dir hub >/dev/null
test "$(cat "$work/hub/projects/demo/T0.yaml")" = "keep" || { echo "FAIL: update touched projects/"; exit 1; }
test -f "$work/hub/.claude/skills/demo/SKILL.md" || { echo "FAIL: update removed a project skill"; exit 1; }

# Another tool's folder.
run init --tool copilot --dir hub2 >/dev/null
test -f "$work/hub2/.github/skills/bigbang/SKILL.md" || { echo "FAIL: copilot install"; exit 1; }

# The installed skills are exactly the repo's.
diff -r "$repo/skills/bigbang" "$work/hub/.claude/skills/bigbang"
diff -r "$repo/skills/gravity" "$work/hub/.claude/skills/gravity"

# --- announce -----------------------------------------------------------------
# A hub with the sample project, plus a copy whose last bang didn't finish.
mkdir -p "$work/pub/projects"
cp -r "$repo/projects/sample" "$work/pub/projects/sample"
cp -r "$repo/projects/sample" "$work/pub/projects/broken"
sed -i 's/"status": "complete"/"status": "running"/' "$work/pub/projects/broken/.bigbang/state.json"
fail() { echo "FAIL: $*"; exit 1; }

# No universe anywhere: nothing is sent, and that's not an error.
out=$(BIGBANG_LOCAL_UNIVERSE_URL=http://127.0.0.1:9 run announce sample --dir pub)
echo "$out" | grep -q "no universe found" || fail "announce without a universe: $out"

# Start the stub universe; it requires a token.
node "$repo/scripts/stub_universe.js" "$work/port" "$work/log" s3cret &
stub=$!
for _ in $(seq 50); do [ -s "$work/port" ] && break; sleep 0.1; done
[ -s "$work/port" ] || fail "stub universe didn't start"
local_url="http://127.0.0.1:$(cat "$work/port")"

# Found on this machine, published with the token.
out=$(BIGBANG_LOCAL_UNIVERSE_URL=$local_url BIGBANG_UNIVERSE_TOKEN=s3cret run announce sample --dir pub)
echo "$out" | grep -q "published sample" || fail "announce sample: $out"

# What arrived: gzip, the token, the whole knowledge base and nothing of the HTML site.
pages=$(find "$repo/projects/sample/knowledgebase" -name '*.md' -not -path '*/html/*' | wc -l | tr -d ' ')
node -e '
  const fs = require("fs");
  const [log, pages] = process.argv.slice(1);
  const { headers, body } = JSON.parse(fs.readFileSync(log, "utf8").trim().split("\n").pop());
  const check = (ok, what) => { if (!ok) { console.error("FAIL: publication " + what); process.exit(1); } };
  check(headers["content-encoding"] === "gzip", "not gzipped");
  check(headers.authorization === "Bearer s3cret", "token missing");
  check(body.format === "bigbang.publication/v1" && body.action === "publish", "format/action");
  check(body.project.slug === "sample" && body.project.name === "Sample", "project");
  check(body.pages.length === Number(pages), "pages: " + body.pages.length + " != " + pages);
  check(!body.pages.some((p) => p.path.startsWith("html/") || !p.path.endsWith(".md")), "html or non-md page");
  check(body.t0_yaml.includes("bigbang:"), "t0_yaml");
  check(body.manifest.project.slug === "sample" && body.state.status === "complete", "manifest/state");
  check(body.context.about && body.context.good_questions.length > 0, "skill context");
  check(body.hub.id.startsWith("local:"), "hub id: " + body.hub.id);
' "$work/log" "$pages"

# A wrong token is refused (exit 2); BIGBANG_UNIVERSE_URL wins over the local check.
set +e
BIGBANG_UNIVERSE_URL=$local_url BIGBANG_UNIVERSE_TOKEN=wrong run announce sample --dir pub >/dev/null 2>&1
code=$?
# An unfinished bang (exit 1), and --all still publishes the good project.
BIGBANG_UNIVERSE_URL=$local_url BIGBANG_UNIVERSE_TOKEN=s3cret run announce broken --dir pub >/dev/null 2>&1
code_broken=$?
out_all=$(BIGBANG_UNIVERSE_URL=$local_url BIGBANG_UNIVERSE_TOKEN=s3cret run announce --all --dir pub 2>&1)
code_all=$?
set -e
[ "$code" = 2 ] || fail "wrong token gave exit $code, want 2"
[ "$code_broken" = 1 ] || fail "unfinished bang gave exit $code_broken, want 1"
[ "$code_all" = 1 ] || fail "--all with one broken project gave exit $code_all, want 1"
echo "$out_all" | grep -q "published sample" || fail "--all didn't publish sample: $out_all"

# Withdraw.
out=$(BIGBANG_UNIVERSE_URL=$local_url BIGBANG_UNIVERSE_TOKEN=s3cret run announce --withdraw sample --dir pub)
echo "$out" | grep -q "withdrew sample" || fail "withdraw: $out"
tail -n 1 "$work/log" | grep -q '"action":"withdraw"' || fail "withdraw not sent"

echo "cli: ok"
