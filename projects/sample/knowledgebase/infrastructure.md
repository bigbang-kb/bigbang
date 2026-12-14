---
title: "Infrastructure"
summary: "AWS EKS clusters per environment, RDS PostgreSQL, Amazon MQ (RabbitMQ), the Helm chart and Terraform."
sources: [platform, cluster, pipelines]
updated: 2026-12-13
---

# Infrastructure

> **Skeleton page.** This sample shows the layout and format bigbang produces. In a real run, every section below is written from the sources in the frontmatter, with citations like `[catalog-api:src/routes/books.ts#L12]`.

## Runtime

_Per environment: what runs where, replicas, resources._

## Deployment inventory

_Table: component | environment | site | cluster and namespace | deployed by (Helm release, pipeline job)._

## Deployment options

_Table: option | what it changes | how to enable it (Helm values flags, profiles)._

## Infrastructure as code

_Helm chart and Terraform: where they live and how they are applied._

## Networking

_Ingress, gateway hostnames, service DNS names, ports._

## Managed services

_Databases, message broker, storage._

## Deployment diagram

_Mermaid diagram of clusters, services and managed services._
