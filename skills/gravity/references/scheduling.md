# Running gravity on a schedule

gravity **never creates scheduled jobs itself**. Cron entries, scheduled tasks and CI workflows are persistent configuration the user owns. When the T0 has `gravity.triggers` including `schedule`, or the user asks to automate gravity, **print** the job for them to set up, using `gravity.schedule` as the cron expression.

Scheduled runs are unattended, so they follow the "Unattended runs" rules in `SKILL.md`:
- no prompts;
- no `$ command` sources unless `safety.commands: allow`;
- hand-edited pages skipped;
- never a fresh bang.

They need an AI tool that can run non-interactively ("headless" or "print" mode). Examples:
- Claude Code: `claude -p "/gravity --all"`;
- other tools have their own equivalent.

Check the tool's documentation for its non-interactive mode, and for how it grants tool permissions without prompts.

## Option 1 (recommended): a scheduled CI job in the hub repository

This works best for a company hub:
- it runs where every project's T0 lives;
- it has its own credentials;
- its changes arrive as a **pull request** that people review, like any other change.

Print a workflow like this, adapted to the user's CI system and AI tool:

```yaml
# .github/workflows/gravity.yml
name: gravity
on:
  schedule:
    - cron: "0 5 * * 1-5"        # from gravity.schedule
  workflow_dispatch: {}

permissions:
  contents: write
  pull-requests: write

jobs:
  gravity:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Install the AI tool          # replace with your tool's install step
        run: echo "install your AI CLI here"
      - name: Run gravity on every project
        run: <your AI tool's headless command> "/gravity --all"
        env:
          # Credentials the sources need: AI tool API key, git deploy keys or
          # tokens for private repos, MCP server credentials. Store them as CI secrets.
          AI_API_KEY: ${{ secrets.AI_API_KEY }}
      - name: Open a pull request with the changes
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          git diff --quiet && exit 0
          branch="gravity/$(date +%Y-%m-%d)"
          git switch -c "$branch"
          git add projects
          git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -m "gravity: update knowledge bases"
          git push origin "$branch"
          gh pr create --title "gravity: knowledge base updates $(date +%Y-%m-%d)" --body "Automated /gravity run. See each project's changelog.md."
```

**Tell the user:**
- **Credentials:** the job needs read access to every source the T0s list. Use read-only tokens or deploy keys.
- **Commands:** `$ command` sources are skipped unless the T0 sets `safety.commands: allow`, and the CI runner has the CLIs they use.
- **MCP sources:** these work only if the AI tool in CI has those MCP servers configured.

### Publishing to universe on merge

If the company runs a shared [universe](../../../universe/README.md), print this second workflow next to the one above. When a change to the knowledge bases is merged (gravity's pull request, or a hand edit), it publishes the changed projects, and withdraws deleted ones. Universe then updates the projects' agents on its own.

```yaml
# .github/workflows/universe-publish.yml
name: publish to universe
on:
  push:
    branches: [main]
    paths: ["projects/**"]
  workflow_dispatch: {}            # run by hand to publish every project again

permissions:
  contents: read

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Publish changed projects
        env:
          BIGBANG_UNIVERSE_URL: ${{ secrets.BIGBANG_UNIVERSE_URL }}
          BIGBANG_UNIVERSE_TOKEN: ${{ secrets.BIGBANG_UNIVERSE_TOKEN }}
          BEFORE: ${{ github.event.before }}
        run: |
          set -eu
          # A manual run, or a branch's first push, publishes everything.
          if [ "${{ github.event_name }}" != "push" ] || [ -z "${BEFORE:-}" ] || ! git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
            npx -y bigbang-kb@latest announce --all
            exit 0
          fi
          for p in $(git diff --name-only "$BEFORE" "$GITHUB_SHA" -- projects | cut -d/ -f2 | sort -u); do
            if [ -f "projects/$p/knowledgebase/manifest.json" ]; then
              npx -y bigbang-kb@latest announce "$p"
            elif [ ! -e "projects/$p" ]; then
              npx -y bigbang-kb@latest announce --withdraw "$p"
            fi                      # else: not banged yet, nothing to publish
          done
```

**Tell the user:**
- **Secrets:** `BIGBANG_UNIVERSE_URL` (the universe's address, reachable from the CI runner) and `BIGBANG_UNIVERSE_TOKEN` (universe's `UNIVERSE_PUBLISH_TOKEN`) as CI secrets.
- **Review first:** only merged changes are published, so reviewing gravity's pull requests is what controls what universe's agents know.
- Publishing the same knowledge base twice changes nothing, so running it again is safe.

## Option 2: cron or Task Scheduler on a machine

Use this for one person, or a team server that already has the repos and credentials.

**Linux and macOS** (`crontab -e`):

```
0 5 * * 1-5  cd /path/to/hub && <your AI tool's headless command> "/gravity --all" >> .gravity.log 2>&1
```

**Windows** (PowerShell, run by the user):

```powershell
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -Command "cd C:\path\to\hub; <your AI tool headless command> ''/gravity --all''"'
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At 5am
Register-ScheduledTask -TaskName "bigbang-gravity" -Action $action -Trigger $trigger
```

Translate `gravity.schedule` into the trigger. Say so if it can't be expressed exactly.

The changes land in the working copy. The user reviews and commits them.

## Option 3: the AI tool's own scheduler

Some AI tools can run prompts on a schedule themselves. If the user's tool has such a feature, suggest scheduling `/gravity --all` there. Follow that tool's documentation; don't guess its commands.

## Phase 2

Webhooks will trigger gravity on every merge in a source repository, so scheduled runs become a fallback.
