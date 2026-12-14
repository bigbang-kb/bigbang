# Contributing to bigbang

Thanks for helping. bigbang is young, so the most useful thing you can do is **run it on a real project and tell us what happened**. Code and docs changes are welcome too.

bigbang is a set of agent skills: plain markdown instructions, no application code. A contribution is usually a change to the instructions in `skills/`, the T0 schema, or the HTML templates.

## Report a bang

Run `/bigbang` on any project, public or your own, and open a [Bang report](https://github.com/bigbang-kb/bigbang/issues/new?template=bang-report.yml). Tell us:
- which AI tool and model you used;
- the depth, and roughly how big the project is (repos, languages);
- what was wrong, missing or slow, and what was good.

Please don't paste private code, hostnames or internal URLs. Describe the problem in general terms, or reproduce it on a public repo.

## Principles

Every change should keep these true:

- **Works in any AI tool.** Skills are plain markdown instructions. Don't rely on one tool's features without a fallback.
- **Standard output.** The knowledge base layout is a contract that skills, gravity and the universe depend on. Change it deliberately, and update `knowledgebase.md`, the sample and gravity's rules together.
- **Never invent.** Every fact in a knowledge base needs a source and a citation.
- **Safe by default.** bigbang is read-only towards sources. New capabilities start read-only and ask before acting.
- **Describe, don't prescribe.** Generated project skills say what exists, not which steps to follow.
- **Neutral examples.** Examples use fictional names (`example.com`, a bookshop, a shop). Never a real company's internal names.

## Good first contributions

- Run `/bigbang` on a public repository and report what went wrong or felt slow.
- Add detection rules for more ecosystems to [`references/sources.md`](skills/bigbang/references/sources.md).
- Check or extend the tool → skills folder table in [`references/install.md`](skills/bigbang/references/install.md).
- Improve the HTML site in [`templates/html/`](skills/bigbang/templates/html/).

## Changing the T0 format

Update these together:
- the [schema](skills/bigbang/t0.schema.json);
- the [template](skills/bigbang/T0.yaml);
- the [examples](skills/bigbang/examples/);
- the [sample](projects/sample/T0.yaml).

Before adding a field, ask whether bigbang could infer it from the sources instead. T0 stays small on purpose.

## Checks

CI runs these on every pull request. Run them locally with Python 3.10+:

```bash
pip install jsonschema pyyaml
python scripts/validate_t0.py          # every T0 in the repo, plus schema tests
python scripts/check_kb.py projects/sample
python scripts/check_links.py         # relative links and #anchors in markdown
bash scripts/test_cli.sh               # the npx installer (needs Node.js 18+)
```

## Pull requests

- For bigger changes, open an issue first so we can agree on the approach.
- Keep a pull request to one topic, and say what you tested it on.
- Write instructions in plain, short sentences. Skills are read by AI tools and by people.

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE), and you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
