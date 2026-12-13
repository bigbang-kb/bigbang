---
title: "Sources"
summary: "Every source in T0.yaml: where it comes from, how it was read, its revision and status."
sources: [storefront, catalog-api, orders-service, ui-kit, pipelines, platform, partner-api, cluster, sign-in, payments-sdk, wiki, handbook, support-sla]
updated: 2026-12-13
---

# Sources

> **Skeleton page.** This sample shows the layout and format bigbang produces. In a real run, every section below is written from the sources in the frontmatter, with citations like `[catalog-api:src/routes/books.ts#L12]`.

| Id | Section | From | Read as | Revision | Status |
|---|---|---|---|---|---|
| **bookshop** (collection) | project | `https://github.com/example-bookshop` | 6 repos; skipped: docs (excluded by repos), bookshop-sandbox (excluded by repos) | | |
| storefront | project | `https://github.com/example-bookshop/storefront.git` | git | (sample) | - |
| catalog-api | project | `https://github.com/example-bookshop/catalog-api.git` | git | (sample) | - |
| orders-service | project | `https://github.com/example-bookshop/orders-service.git` | git | (sample) | - |
| ui-kit | project | `https://github.com/example-bookshop/ui-kit.git` | git | (sample) | - |
| pipelines | project | `https://github.com/example-bookshop/pipelines.git` | git | (sample) | - |
| platform | project | `https://github.com/example-bookshop/platform.git` | git | (sample) | - |
| partner-api | project | `https://developer.bookshop.example/openapi.yaml` | url | (sample) | - |
| cluster | project | `$ kubectl get deploy,svc,ingress -n bookshop -o yaml` | command | (sample) | - |
| sign-in | shared | `https://github.com/example-platform/sign-in-service.git` | git | (sample) | - |
| payments-sdk | shared | `npm:@example-payments/sdk` | package | (sample) | - |
| wiki | docs | `mcp://wiki/spaces/BOOK` | mcp | (sample) | - |
| handbook | docs | `https://github.com/example-bookshop/docs.git` | git | (sample) | - |
| support-sla | docs | `https://intranet.bookshop.example/support/sla.pdf` | url | (sample) | - |

## Failed or skipped sources

_Per source: the reason (clone error, MCP server not connected, command denied...)._
