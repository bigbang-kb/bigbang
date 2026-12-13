---
title: "Architecture"
summary: "Components, how they communicate through the gateway and RabbitMQ, the checkout flow, and the deployment view."
sources: [storefront, catalog-api, orders-service, platform]
updated: 2026-12-13
---

# Architecture

> **Skeleton page.** This sample shows the layout and format bigbang produces. In a real run, every section below is written from the sources in the frontmatter, with citations like `[catalog-api:src/routes/books.ts#L12]`.

## Components

_Table: component | kind | language | responsibility | page._

## Communication

_REST through Kong, service-to-service HTTP, the order.placed event; diagram of calls._

## Main flows

_Mermaid sequence diagrams, e.g. search a book, place an order (reserve stock -> save -> publish event)._

## Deployment view

_What runs where; links to infrastructure.md._

## Cross-cutting concerns

_Auth, configuration, logging, metrics, error handling._
