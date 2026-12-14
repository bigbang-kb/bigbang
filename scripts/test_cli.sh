#!/usr/bin/env bash
# Smoke test for the npx installer: pack the package, then init and update a hub.
# Usage: bash scripts/test_cli.sh
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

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

echo "cli: ok"
