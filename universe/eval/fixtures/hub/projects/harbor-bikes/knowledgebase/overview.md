---
title: "Overview"
summary: "What Harbor Bikes does for riders and the city, and how it works, in plain language."
sources: [harbor-api, harbor-app]
updated: 2026-12-10
---

# Overview

## What it is

Harbor Bikes runs 120 stations and about 1,400 bikes in Port Alder. A rider signs in to the mobile app with a phone number, finds a station on the map, scans the QR code on a bike to unlock it, and returns the bike to a free dock at any station [harbor-app:src/screens/Unlock.tsx#L12-L40].

## Prices

- **Pay as you go:** €1.00 to unlock, then €0.15 per started minute [harbor-api:services/billing/src/fare.ts#L10-L24].
- **Monthly pass:** €19.00 a month. The first 45 minutes of every ride are free; after that, €0.15 per started minute [harbor-api:services/billing/src/fare.ts#L26-L41].
- **Overtime fee:** a ride that reaches 4 hours is ended automatically and €25.00 is added, on top of the time charge [harbor-api:services/rides/limits.go#L5-L19].

Example: a 20-minute ride without a pass costs €1.00 + 20 × €0.15 = €4.00.

## How it fits together

- The [mobile app](components/mobile-app.md) talks to [rides-service](components/rides-service.md) to unlock bikes and end rides.
- When a ride ends, [billing-service](components/billing-service.md) prices it and charges the rider's card.
- Both services keep their data in the [rides database](data/rides-db.md).
