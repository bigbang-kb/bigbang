---
title: "billing-service"
summary: "TypeScript service that prices each ride and charges the rider's card through an external payment provider."
sources: [harbor-api]
updated: 2026-12-10
---

# billing-service

## Responsibility

- **Fares:** prices each finished ride from its length and the rider's pass, as described in the [overview](../overview.md#prices) [harbor-api:services/billing/src/fare.ts#L10-L41].
- **Charging:** charges the rider's saved card through Paywell, an external payment provider [harbor-api:services/billing/src/paywell.ts#L15-L44].
- **Failed charges:** a failed charge is retried 3 times, 10 minutes apart. If the third retry also fails, the rider's account is suspended: they can't unlock bikes until they pay the debt in the app [harbor-api:services/billing/src/retry.ts#L8-L31].
- **Refunds:** support staff issue refunds in the admin console; billing-service sends them to Paywell [harbor-api:services/billing/src/refunds.ts#L5-L28]. Who must approve large refunds isn't in the sources (see [open questions](../open-questions.md)).

## What it is

- **Language:** TypeScript on Node.js 22 [harbor-api:services/billing/package.json#L1-L12].
- **Data:** reads `rides`, writes `charges` in the [rides database](../data/rides-db.md).

## Configuration

| Setting | Meaning |
|---|---|
| `PAYWELL_API_KEY` | Secret, from the cluster's secret store; never in the repo |
| `RETRY_INTERVAL_MINUTES` | Minutes between retries of a failed charge; `10` |
| `MAX_RETRIES` | Retries before the account is suspended; `3` |

Source: [harbor-api:services/billing/src/config.ts#L3-L18].
