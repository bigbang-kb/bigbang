---
title: "Sources"
summary: "Every source in T0.yaml: where it comes from, how it was read, its revision and status."
sources: [storefront, catalog-api, orders-service, ui-kit, pipelines, ui-kit-package, images, public-gateway, partner-api, catalog-db, orders-db, wiki, handbook, platform, cluster, alerts, dashboards, logs, support-sla]
updated: 2026-12-13
---

# Sources

> **Skeleton page.** This sample shows the layout and format bigbang produces. In a real run, every section below is written from the sources in the frontmatter, with citations like `[catalog-api:src/routes/books.ts#L12]`.

| Id | Group | From | Read as | Revision | Status |
|---|---|---|---|---|---|
| storefront | repos | `https://github.com/example-bookshop/storefront.git` | git | (sample) | - |
| catalog-api | repos | `git@github.com:example-bookshop/catalog-api.git` | git | (sample) | - |
| orders-service | repos | `https://github.com/example-bookshop/orders-service.git` | git | (sample) | - |
| ui-kit | repos | `https://github.com/example-bookshop/ui-kit.git` | git | (sample) | - |
| pipelines | ci | `https://github.com/example-bookshop/pipelines.git` | git | (sample) | - |
| ui-kit-package | registries | `npm:@example-bookshop/ui-kit` | package | (sample) | - |
| images | registries | `oci:ghcr.io/example-bookshop` | package | (sample) | - |
| public-gateway | apis | `platform:gateway/kong.yaml` | inner | (sample) | - |
| partner-api | apis | `https://developer.bookshop.example/openapi.yaml` | url | (sample) | - |
| catalog-db | databases | `catalog-api:db/migrations` | inner | (sample) | - |
| orders-db | databases | `orders-service:alembic/versions` | inner | (sample) | - |
| wiki | docs | `mcp://confluence/spaces/BOOK` | mcp | (sample) | - |
| handbook | docs | `https://github.com/example-bookshop/docs.git` | git | (sample) | - |
| platform | infra | `https://github.com/example-bookshop/platform.git` | git | (sample) | - |
| cluster | infra | `$ kubectl get deploy,svc,ingress -n bookshop -o yaml` | command | (sample) | - |
| alerts | observability | `platform:monitoring/alerts.yml` | inner | (sample) | - |
| dashboards | observability | `mcp://grafana/folders/bookshop` | mcp | (sample) | - |
| logs | observability | `mcp://splunk/apps/bookshop` | mcp | (sample) | - |
| support-sla | other | `https://intranet.bookshop.example/support/sla.pdf` | url | (sample) | - |

## Failed or skipped sources

_Per source: the reason (clone error, MCP server not connected, command denied...)._
