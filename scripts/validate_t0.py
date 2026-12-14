"""Validate every T0 file in the repo against the schema, and run schema tests.

Usage: python scripts/validate_t0.py
Needs: pip install jsonschema pyyaml
"""
import glob, json, os, sys
import yaml
from jsonschema import Draft202012Validator

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = os.path.join(REPO, "skills", "bigbang", "t0.schema.json")

schema = json.load(open(SCHEMA, encoding="utf-8"))
Draft202012Validator.check_schema(schema)
v = Draft202012Validator(schema)
fails = 0


def check(name, doc, expect_ok):
    global fails
    errs = sorted(v.iter_errors(doc), key=lambda e: list(e.path))
    ok = not errs
    status = "PASS" if ok == expect_ok else "FAIL"
    fails += status == "FAIL"
    detail = "" if ok else "  -> " + errs[0].message[:90]
    print(f"{status}  {name}: {'valid' if ok else 'invalid'}{detail}")


# Every T0 file in the repo
files = sorted(
    glob.glob(os.path.join(REPO, "skills", "bigbang", "T0.yaml"))
    + glob.glob(os.path.join(REPO, "skills", "bigbang", "examples", "*.yaml"))
    + glob.glob(os.path.join(REPO, "projects", "**", "T0*.yaml"), recursive=True)
)
for p in files:
    check(os.path.relpath(p, REPO).replace(os.sep, "/"), yaml.safe_load(open(p, encoding="utf-8")), True)

# T0 snippets in the README (every ```yaml block that is a T0)
import re
readme = open(os.path.join(REPO, "README.md"), encoding="utf-8").read()
for i, block in enumerate(re.findall(r"```yaml\n(.*?)```", readme, re.S), 1):
    doc = yaml.safe_load(block)
    if isinstance(doc, dict) and doc.get("bigbang") == 1:
        check(f"README.md yaml block {i}", doc, True)

# Schema tests: documents that must be valid, and ones that must not
base = {"bigbang": 1, "project": "MyProject", "sources": {"project": {"app": "../my-app"}}}
good = [
  ("minimal T0", base),
  ("collection", {**base, "sources": {"project": {"all": {"from": "https://git.example.com/projects/X",
      "repos": ["*", "!*-poc"], "prefix": "x-", "per_repo": {"old": {"notes": "legacy"}, "*-lib": {"depth": "quick"}}}}}}),
  ("env list", {**base, "environments": {"prod": {"name": "P", "sites": ["a", "b"]}},
      "sources": {"project": {"a": {"from": "./a", "env": ["prod"]}}}}),
  ("live string", {**base, "live": {"tickets": "mcp://tracker/projects/X"}}),
  ("live urls only", {**base, "live": {"apm": {"urls": {"all": "https://apm.example.com"}}}}),
  ("conventions", {**base, "conventions": ["a fact"]}),
  ("extends", {**base, "extends": "../T0.base.yaml"}),
  ("base minimal", {"bigbang": 1, "base": True, "live": {"logs": "mcp://logs"}}),
  ("base with shared", {"bigbang": 1, "base": True, "sources": {"shared": {"lib": "./lib"}}}),
  ("safety.live", {**base, "safety": {"live": "ask"}}),
]
for n, d in good: check(n, d, True)
bad = [
  ("missing sources", {"bigbang": 1, "project": "X"}),
  ("typo depht", {**base, "knowledgebase": {"depht": "quick"}}),
  ("bad depth value", {**base, "knowledgebase": {"depth": "fast"}}),
  ("old group repos", {**base, "sources": {"repos": {"a": "./a"}}}),
  ("old group infra", {**base, "sources": {"project": {"a": "./a"}, "infra": {"b": "./b"}}}),
  ("source missing from", {**base, "sources": {"project": {"a": {"ref": "main"}}}}),
  ("bad source id", {**base, "sources": {"project": {"My App": "./a"}}}),
  ("schedule w/o cron", {**base, "gravity": {"triggers": ["schedule"]}}),
  ("wrong version", {**base, "bigbang": 2}),
  ("empty project section", {**base, "sources": {"project": {}}}),
  ("empty sources", {**base, "sources": {}}),
  ("base with project", {"bigbang": 1, "base": True, "project": "X"}),
  ("base with project sources", {"bigbang": 1, "base": True, "sources": {"project": {"a": "./a"}}}),
  ("base with extends", {"bigbang": 1, "base": True, "extends": "x.yaml"}),
  ("live empty object", {**base, "live": {"logs": {"notes": "x"}}}),
  ("live unknown key", {**base, "live": {"logs": {"via": "mcp://l", "index": "x"}}}),
  ("env bad type", {**base, "sources": {"project": {"a": {"from": "./a", "env": 3}}}}),
  ("per_repo bad key", {**base, "sources": {"project": {"a": {"from": "./a", "per_repo": {"x": {"from": "./b"}}}}}}),
  ("per_repo empty", {**base, "sources": {"project": {"a": {"from": "./a", "per_repo": {"x": {}}}}}}),
  ("bad prefix", {**base, "sources": {"project": {"a": {"from": "./a", "prefix": "Auth-"}}}}),
  ("safety.live bad", {**base, "safety": {"live": "sometimes"}}),
  ("conventions not list", {**base, "conventions": "a fact"}),
]
for n, d in bad: check(n, d, False)
print("FAILURES:", fails)
sys.exit(1 if fails else 0)
