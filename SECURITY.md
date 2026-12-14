# Security

bigbang reads a project's code, config and docs, and writes a knowledge base that is meant to be shared. The most important security property is that **no secret or private data ends up in that knowledge base**. bigbang is also read-only towards the systems it reads.

## What to report privately

- A secret (key, token, password, connection string, private key) or personal data that bigbang copied into a knowledge base, a project skill or its state files.
- A way bigbang can be made to write to, change or delete something in a source system.
- A way content in a source (a README, a wiki page, a code comment) can make bigbang or a generated project skill do something the user didn't ask for, such as run a command or send data somewhere.
- A `$ command` source that runs without the confirmation `safety.commands` asks for.

## How to report

Use GitHub's private reporting: the **Security** tab of this repository → **Report a vulnerability**. If that isn't available, email **bigbangkb.dev@gmail.com**.

Please include:
- the bigbang version or commit;
- the AI tool and model;
- the steps to reproduce it on a public or made-up project.

Don't include real secrets or private code from your organization.

You'll get a reply within a week. Please don't disclose the issue publicly until a fix is released.

## Not security issues

Wrong or missing facts in a knowledge base are bugs; open a normal issue. So are questions about what an AI tool does with the data it reads: that depends on your tool and model provider.
