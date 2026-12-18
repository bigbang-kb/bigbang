---
title: "rides-service"
summary: "Go service that unlocks bikes, starts and ends rides, and enforces ride limits."
sources: [harbor-api]
updated: 2026-12-10
---

# rides-service

## Responsibility

- **Unlocking:** the app sends the bike's QR code. rides-service checks that the rider's account is active (a suspended account can't unlock), then sends the unlock command to the bike's lock over MQTT [harbor-api:services/rides/unlock.go#L20-L58].
- **Ending a ride:** a ride ends when the bike is pushed into a free dock at any station; the dock reports it over MQTT. A ride can't end anywhere else: the app refuses to end a ride away from a dock [harbor-api:services/rides/end.go#L14-L47].
- **Limits:** a ride can last at most 4 hours. At 4 hours rides-service ends it automatically and records a €25.00 overtime fee [harbor-api:services/rides/limits.go#L5-L19].

## What it is

- **Language:** Go 1.23 [harbor-api:services/rides/go.mod#L1-L3].
- **API:** HTTP JSON on port 8080, under `/v1/rides` [harbor-api:services/rides/main.go#L30-L52].
- **Data:** writes the `rides` and `bikes` tables in the [rides database](../data/rides-db.md).

## Dependencies

- The bike locks and docks, over MQTT (broker `mqtt.harbor.internal:8883`, TLS) [harbor-api:services/rides/mqtt.go#L9-L25].
- [billing-service](billing-service.md), told about each finished ride through the `ride_finished` event [harbor-api:services/rides/end.go#L49-L60].
