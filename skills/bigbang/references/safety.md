# Safety

The knowledge base will be read by many people and agents, and is often committed to a shared repo. Treat everything you write as public within the company.

## Built-in excludes

Never read these, in any source. They are in addition to `safety.exclude` and each source's `exclude`.

```
**/.env  **/.env.*  (but DO read **/.env.example, **/.env.sample, **/.env.template)
**/*.pem  **/*.key  **/*.p12  **/*.pfx  **/*.jks  **/*.keystore  **/id_rsa*  **/id_ed25519*
**/secrets/**  **/.secrets/**  **/*secret*.y*ml  **/credentials*  **/.npmrc  **/.pypirc  **/.netrc
**/.git/**  **/node_modules/**  **/vendor/**  **/.venv/**  **/venv/**  **/__pycache__/**
**/dist/**  **/build/**  **/target/**  **/out/**  **/.next/**  **/coverage/**
**/*.min.js  **/*.map  **/*.lock  **/package-lock.json  **/yarn.lock  **/pnpm-lock.yaml
binary files: images, archives, compiled artifacts, databases (*.db, *.sqlite)
```

**Two exceptions:**
- Lock files may be read only to confirm a dependency version. Don't summarize them.
- Public certificates (`*.crt`, `*.cer`) may be read for **metadata only**: subject, issuer, expiry date. Private keys and keystores are never read.
- Binary documents such as PDF, DOCX and XLSX may be read only when a source points at one directly. Use whatever your tool has for that format.

## Redaction

When `safety.redact_secrets` is true (the default), scan every piece of text before writing it anywhere: KB pages, notes, the HTML site, the project skill and chat. Replace a secret with `[REDACTED:<kind>]`.

**Redact:**
- Private keys: anything between `-----BEGIN ... PRIVATE KEY-----` and its `END` line.
- Known token shapes:
  - AWS access key ids: `AKIA`/`ASIA` + 16 uppercase alphanumerics;
  - GitHub tokens: `ghp_`, `gho_`, `ghs_`, `ghu_`, `github_pat_`;
  - Slack tokens: `xox[abprs]-`;
  - Stripe-style keys: `sk_live_`, `sk_test_`, `rk_live_`;
  - Google API keys: `AIza` + 35 characters;
  - JWTs: three base64url segments starting `eyJ`.
- Credentials in URLs: `scheme://user:password@host`. Keep the scheme and host, redact the user and password.
- Values of keys whose name contains `password`, `passwd`, `secret`, `token`, `apikey`, `api_key`, `api-key`, `private_key`, `client_secret`, `access_key` or `auth`. Applies to YAML, JSON, `.properties`, `.ini`, env files, Terraform variables and code string assignments.
- Long high-entropy strings: 32+ characters of mixed letters and digits with no spaces, assigned to a config key.

**Keep:**
- The *name* of every secret and env var, e.g. "needs `STRIPE_KEY`". Developers need to know a secret exists.
- Values that are clearly placeholders: `changeme`, `<your-token>`, `xxx`, `${...}`, `{{ ... }}`, `example`.

When unsure whether a value is a secret, redact it.

## Commands

`$ command` sources run in a shell from `<root>`.

| `safety.commands` | Behaviour |
|---|---|
| `ask` | Run them only after the user confirms (step 2 covers the ones listed there). |
| `allow` | Run them without asking. |
| `deny` | Skip them; record each as skipped. |

**Rules for running commands:**
- Expand `${env:NAME}` into the shell's own variable syntax, e.g. `$NAME`, `%NAME%` or `$env:NAME`, so the value never appears in your messages or files.
- Run only the command as written. Don't add flags.
- If a command looks destructive, stop and ask even when `allow` is set. Examples: `rm`, `drop`, `delete`, `kubectl delete`, `terraform apply`, `> file`.

## Databases

- **Read schema only:** tables, columns, types, keys, indexes, views, procedures' signatures.
- **Never run** `SELECT` on table data, `COUNT(*)` on user tables, dumps with data, or anything that writes.
- For a live connection, use schema-only commands: `pg_dump --schema-only`, `mysqldump --no-data`, `information_schema` queries, `\d`.

## MCP servers

Use read operations only. Never create, update, comment on, or delete anything in the systems you read from.

## Live systems

The `live` systems in the T0 (logs, monitoring, metrics, tickets) are for the **project assistant at question time**, not for building the KB.

**During bigbang and gravity:** don't read logs, metrics or ticket contents. You may record identifiers the sources already state, such as log index names, dashboard names and alert rules, and the links in `urls`.

**In the project skill,** these rules are written into the skill, and `safety.live` sets how far it may go:

| `safety.live` | The assistant |
|---|---|
| `allow` | May query live systems read-only when it judges that helps. The AI tool's own permission prompts still apply. |
| `ask` | Asks the user before each lookup, saying what it will query and where. |
| `deny` | Never queries. It may still share links and ready-to-run queries for people to run themselves. |

Whatever the setting:
- Read-only. Never acknowledge alerts, change tickets, silence monitors or write anywhere.
- Keep queries narrow: one component, a short time range, a limited number of results.
- Summarize what was found. Don't paste raw log lines that contain personal data (names, emails, phone numbers, addresses, account or card numbers, IP addresses tied to people); mask them if a line must be shown.
- Results are never written into the KB, notes or any file.
- `via` commands (`"$ ..."`) also follow `safety.commands`.

## Personal data

Don't copy into the KB:
- personal data from sources, such as customer names, emails or phone numbers in fixtures, logs or test data;
- employee personal details beyond what T0 gives (`owners`, `team`) and what `CODEOWNERS` or similar files state.
