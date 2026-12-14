---
title: "Security and access"
summary: "How customers, partners and staff sign in, which clients may call which API, and what is reachable from outside."
sources: [platform, sign-in, storefront, orders-service]
updated: 2026-12-13
---

# Security and access

> **Skeleton page.** This sample shows the layout and format bigbang produces. In a real run, every section below is written from the sources in the frontmatter, with citations like `[catalog-api:src/routes/books.ts#L12]`.

## In plain terms

_Who and what can use the bookshop's APIs and website, and how they prove who they are._

## Authentication

_Per entry point: customer sign-in via the company sign-in service, partner API keys, service-to-service calls._

## Access per API

_Table: API | client or role | allowed operations | environment._

## Internal and external exposure

_What is reachable from the internet, and through which gateway route._

## Certificates and secrets handling

_Which components need certificates or secrets, and where they come from. Names and expiry dates only._

## Risks noticed

_Security-relevant facts seen in the sources, cited, without severity claims; each also in open-questions.md._

## Shared security services

_The sign-in service; links to platforms.md._
