---
title: "Rides database"
summary: "PostgreSQL database shared by the rides and billing services: its tables and who writes them."
sources: [harbor-api]
updated: 2026-12-10
---

# Rides database

PostgreSQL 16 [harbor-api:deploy/postgres.yaml#L1-L30].

## Tables

| Table | Main columns | Written by |
|---|---|---|
| `riders` | `id`, `phone`, `status` (`active` or `suspended`) | rides-service, billing-service (suspension) |
| `rides` | `id`, `rider_id`, `bike_id`, `start_station_id`, `end_station_id`, `started_at`, `ended_at`, `fare_cents`, `overtime_fee_cents` | rides-service |
| `bikes` | `id`, `station_id`, `status` | rides-service |
| `stations` | `id`, `name`, `docks` | set up by operations |
| `charges` | `id`, `ride_id`, `amount_cents`, `status`, `attempts` | billing-service |

Source: [harbor-api:migrations/0001_init.sql#L1-L64].
