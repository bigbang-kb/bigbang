---
title: "Mobile app"
summary: "React Native app for iOS and Android: sign-in, the station map, unlocking and paying."
sources: [harbor-app]
updated: 2026-12-10
---

# Mobile app

## Responsibility

- **Sign-in:** with a phone number and a code sent by SMS; there are no passwords [harbor-app:src/screens/SignIn.tsx#L8-L35].
- **Station map:** shows every station with its free bikes and free docks, refreshed every 30 seconds [harbor-app:src/screens/Map.tsx#L20-L44].
- **Unlocking:** scans the QR code on the bike and asks [rides-service](rides-service.md) to unlock it [harbor-app:src/screens/Unlock.tsx#L12-L40].
- **Paying:** riders add a card and, if their account is suspended, pay what they owe [harbor-app:src/screens/Wallet.tsx#L10-L52].

## What it is

React Native 0.76, one code base for iOS and Android [harbor-app:package.json#L1-L20].
