<div align="center">

<img src="public/icons/icon-512.png" alt="ThoorigAI Infotech" width="120" />

# ThoorigAI Infotech Admin Dashboard

**One workspace for student records, fees and GST invoices, certificates, attendance, assessments and the team's daily work.**

[![CI](https://github.com/kiruthikm/Thoorigai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kiruthikm/Thoorigai/actions/workflows/ci.yml)
[![Security](https://github.com/kiruthikm/Thoorigai/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/kiruthikm/Thoorigai/actions/workflows/security.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_Auth-3ECF8E?logo=supabase&logoColor=white)
![Node.js 22](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)
![License: proprietary](https://img.shields.io/badge/license-proprietary-lightgrey)

[Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [Quality and delivery](#quality-and-delivery) · [Documentation](#documentation) · [Security](#security)

</div>

> [!IMPORTANT]
> **Production deployment is NO-GO** until the open evidence and legal/business decisions in the [production readiness guide](docs/production-readiness.md) and the [v1.0.0 release checklist](docs/release/v1.0.0-checklist.md) are closed. Do not treat the existence of migration files as evidence that a target database has been migrated.

## Overview

The internal administration dashboard for ThoorigAI Infotech. It registers students and enrols them in courses, records fees and issues GST invoices, marks attendance, grades assessments, issues certificates that anyone can verify from a QR code, and keeps the team's holidays, leave and daily updates in one calendar.

| Built to be trusted                                                                                                                                    | Built for the people using it                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Row-level security in Postgres decides which rows each signed-in person can read or change, independent of the app's own checks.                       | Three roles (Admin, Moderator, Staff) that see only what their job needs; staff never see fees.                     |
| Payments and student registrations are written by transactional Postgres functions, so a payment and its split parts are saved together or not at all. | Light and dark themes, a keyboard-first calendar, and an accessibility suite (axe) that runs on every pull request. |
| Authenticator-app sign-in for admins and moderators, a strict nonce-based content security policy, rate limits and a full audit log.                   | Public pages for students and employers to verify a certificate or invoice by QR code, with nothing else exposed.   |
| Every request carries an ID through structured logs and error reports, and a scheduled probe checks the deployed site every 15 minutes.                | Tables become cards on phones, and the whole calendar fits one desktop screen.                                      |

## Screenshots

The dashboard and calendar are the real screens rendered with invented data; the sign-in page is the real page. Never use real student or payment data in screenshots. `pnpm docs:screenshots` recaptures the sign-in and dashboard images from a seeded local database.

<table>
  <tr>
    <th width="50%">Light</th>
    <th width="50%">Dark</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/dashboard.png" alt="Admin dashboard in the light theme" /></td>
    <td><img src="docs/screenshots/dashboard-dark.png" alt="Admin dashboard in the dark theme" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/calendar.png" alt="Team calendar in the light theme" /></td>
    <td><img src="docs/screenshots/calendar-dark.png" alt="Team calendar in the dark theme" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/login.png" alt="Sign-in page in the light theme" /></td>
    <td><img src="docs/screenshots/login-dark.png" alt="Sign-in page in the dark theme" /></td>
  </tr>
</table>

## Features

| Area                          | What it does                                                                                                                                                                      | Flow guide                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Students and courses**      | Registers students, enrols them in one or more courses with batch dates and class days, and keeps courses in categories with PDF, PNG and JPEG materials.                         | [Students](docs/features/students.md)                           |
| **Payments and invoices**     | Records payments, including one payment made several ways, and issues GST invoices numbered `INV` plus eight digits as PDFs with a QR code. A cancelled invoice keeps its number. | [Invoices](docs/features/invoices.md)                           |
| **Certificates**              | Issues numbered certificates once the fee is paid, with a QR code, a public credential page with an Add to LinkedIn button, and a reasoned revoke.                                | [Certificates](docs/features/certificates.md)                   |
| **Public verification**       | `/verify` opens a certificate or invoice from its QR code or code. Rate limited, read-only, and it answers with only what a verifier needs.                                       | [Public verification](docs/features/public-verification.md)     |
| **Attendance**                | A roster per course and date (Present, Absent, Exempt) that follows each student's class days and the team calendar, plus a landscape A4 attendance log sheet.                    | [Attendance](docs/features/attendance.md)                       |
| **Assessments**               | Scores one at a time or in bulk, with a score-band distribution and CSV export.                                                                                                   | [Assessments](docs/features/assessments.md)                     |
| **Reports**                   | Financial and Staff and Academic reports on one date bar, with attendance trend, attendance versus score and score distribution charts, and a CSV export.                         | [Reports](docs/features/reports.md)                             |
| **Team calendar**             | Public holidays, closures, leave and events in month, week, agenda and year views with search. It drives working days, attendance and batch end dates.                            | [Calendar](docs/features/calendar.md)                           |
| **Daily updates**             | A short work log for each team member, a team feed with replies, and a reminder on working days.                                                                                  | [Calendar](docs/features/calendar.md#working-days-for-the-team) |
| **Users, roles and trainers** | Invite-only sign-up, three roles, authenticator-app sign-in for admins and moderators, accounts that are disabled rather than deleted, and trainer-to-course assignments.         | [Users and roles](docs/features/users-and-roles.md)             |
| **Settings and audit**        | GST, brand, categories, skills and signatures, and an audit log of who changed what and when.                                                                                     | [Settings](docs/features/settings.md)                           |

The status of each flow, and what is still open, is in [feature flows and remaining work](docs/features/feature-status.md).

## Architecture

### System overview

The browser never talks to the database directly for protected data. Every request passes the proxy, which refreshes the session and sets the content security policy, then reaches either a server-rendered page or an API route wrapped in `withApi`. Business rules live in `modules/*`; the database enforces them a second time.

```mermaid
flowchart LR
  subgraph People
    direction TB
    Team["Admin · Moderator · Staff"]
    Public["Students, employers and anyone<br/>holding a verification code"]
  end

  subgraph Vercel["Vercel · Next.js 16 on Node 22 · bom1"]
    direction TB
    Proxy["proxy.ts<br/>session refresh · CSP nonce"]
    Pages["Server pages<br/>React 19 App Router"]
    API["Route handlers<br/>wrapped in withApi"]
    Modules["modules/*<br/>services · schemas"]
    Verify["/verify pages<br/>QR scanner"]
  end

  subgraph Supabase
    direction TB
    Auth["Auth<br/>MFA for admins and moderators"]
    DB[("Postgres<br/>RLS · RPCs · triggers")]
    Storage["Private Storage<br/>materials · invoice PDFs"]
  end

  Team --> Proxy
  Proxy --> Pages --> Modules
  Proxy --> API --> Modules
  Proxy -. session .-> Auth
  Modules --> DB
  Modules --> Storage
  Public --> Verify -- "public_verify_document" --> DB
  API -.-> Obs["Pino logs · Sentry"]
```

### Life of an API request

Every mutation takes the same path, in this order. A request that fails any step stops there, and every outcome is logged with a request ID.

```mermaid
sequenceDiagram
  autonumber
  actor U as Signed-in user
  participant P as proxy.ts
  participant H as withApi
  participant S as modules/*/service
  participant D as Postgres (RLS and RPCs)

  U->>P: POST /api/payments
  P->>P: refresh session, set CSP nonce
  P->>H: forward the request
  H->>H: verify the user, load the role, refuse pending accounts
  H->>H: authenticator check and per-user rate limit
  H->>H: check Origin and content type
  H->>H: validate query, body and params with Zod
  H->>S: run the handler with typed input
  S->>D: call the RPC with the user's own session
  D-->>S: rows filtered by RLS, or a typed error
  S-->>H: result
  H-->>U: JSON data and an x-request-id header
  Note over H: Logged with Pino. Server errors also go to Sentry.
```

### Data model

The core of the schema in two views. Dashed lines are optional relationships: a payment or certificate may predate enrolments, and an audit entry has no actor when the change was made by the system. The full definitions and policies are in `supabase/migrations/`.

**Students, courses and money.** A student is enrolled in courses; payments, certificates, attendance and scores hang off that.

```mermaid
erDiagram
  COURSE_CATEGORIES |o..o{ COURSES : groups
  STUDENTS ||--o{ ENROLMENTS : "enrols in"
  COURSES ||--o{ ENROLMENTS : has
  STUDENTS ||--o{ PAYMENTS : pays
  ENROLMENTS |o..o{ PAYMENTS : "paid by"
  PAYMENTS ||--o{ PAYMENT_PARTS : "split into"
  STUDENTS ||--o{ CERTIFICATES : receives
  ENROLMENTS |o..o{ CERTIFICATES : earns
```

Attendance, scores and materials attach to the same students and courses.

```mermaid
erDiagram
  STUDENTS ||--o{ ATTENDANCE : "marked in"
  COURSES ||--o{ ATTENDANCE : "scheduled for"
  COURSES ||--o{ ASSESSMENTS : defines
  ASSESSMENTS ||--o{ ASSESSMENT_RESULTS : records
  STUDENTS ||--o{ ASSESSMENT_RESULTS : scores
  COURSES ||--o{ COURSE_MATERIALS : holds
```

**The team.** Everyone who signs in has a profile, and the team-facing features point at it.

```mermaid
erDiagram
  PROFILES ||--o{ COURSE_TRAINERS : "assigned as"
  COURSES ||--o{ COURSE_TRAINERS : "staffed by"
  PROFILES ||--o{ DAILY_UPDATES : writes
  DAILY_UPDATES ||--o{ DAILY_UPDATE_REPLIES : gets
  PROFILES |o..o{ CALENDAR_EVENTS : creates
  PROFILES |o..o{ AUDIT_LOG : "changes recorded for"
  PROFILES ||--o{ USER_SIGNATURES : keeps
```

### Roles

The role matrix lives in one file, `lib/auth/permissions.ts`, and the database enforces the same rules. The [generated permissions table](docs/architecture/role-permissions.md) is checked in CI so the docs cannot drift from the code.

```mermaid
flowchart LR
  Admin["<b>Admin</b><br/>everything"] --> Moderator["<b>Moderator</b><br/>day-to-day work<br/>on every course"]
  Moderator --> Staff["<b>Staff</b><br/>every course without fees,<br/>or only assigned courses"]
  Pending["<b>Pending</b><br/>no access<br/>until approved"] -. "approved by an<br/>admin or moderator" .-> Staff
```

| Capability                                                       |  Admin   | Moderator              | Staff        |
| ---------------------------------------------------------------- | :------: | ---------------------- | ------------ |
| Students, attendance, assessments and course materials           |   Yes    | Yes                    | Yes          |
| See fees, record payments, view invoices, issue certificates     |   Yes    | Yes                    | No           |
| Manage courses, categories, skills and trainer assignments       |   Yes    | Yes                    | No           |
| Team calendar: add, change and delete entries                    |   Yes    | Yes                    | Read only    |
| Delete students or courses, cancel payments, change a fee        |   Yes    | No                     | No           |
| Revoke certificates, read the audit log, change GST or the brand |   Yes    | No                     | No           |
| Manage accounts                                                  |   Any    | Staff and pending only | No           |
| Authenticator-app sign-in                                        | Required | Required               | Not required |

Staff see every course (without fees) by default; an admin can limit a staff member to their assigned courses, and the database applies that limit.

### Public verification

Anyone can check a certificate or invoice without signing in, and the public path is the narrowest part of the system: one rate-limited page and one fixed-shape database function.

```mermaid
sequenceDiagram
  autonumber
  actor V as Verifier
  participant W as /verify/[code]
  participant L as Rate limiter
  participant D as public_verify_document

  V->>W: scan the QR code or type the code
  W->>L: count the request by IP
  L-->>W: allowed, or 429
  W->>D: exact match on the random code
  D-->>W: the document's facts, or one all-null invalid row
  W-->>V: credential page (no-store, noindex)
```

## Tech stack

| Layer            | Choices                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 16 (App Router) and React 19 on Node.js 22                                                                          |
| Language         | TypeScript 5.7, Zod 4 for request validation                                                                                |
| Interface        | Tailwind CSS 4, class-variance-authority, Lucide icons, Motion, Recharts                                                    |
| Data and auth    | Supabase: Postgres with row-level security and RPCs, Auth with authenticator-app sign-in, private Storage (`@supabase/ssr`) |
| Documents        | `pdf-lib` for generated PDFs and `qrcode` for verification codes                                                            |
| Observability    | Pino structured logs, Sentry (optional until configured), a 15-minute uptime probe, request IDs end to end                  |
| Abuse protection | Per-IP and per-user rate limits, Upstash Redis when configured and a shared Postgres counter otherwise                      |
| Testing          | Vitest and Testing Library, pgTAP database tests, Playwright end-to-end tests, axe accessibility checks                     |
| Tooling          | pnpm 12, ESLint, Prettier, markdownlint, simple-git-hooks, Release Please, Dependabot                                       |

## Project structure

```text
.
├── app/                    Next.js routes
│   ├── (auth)/             sign-in, sign-up, invite, MFA and password flows
│   ├── (dashboard)/        the signed-in app: students, payments, invoices, attendance, calendar ...
│   ├── api/                route handlers, each wrapped in withApi
│   └── verify/             public credential verification
├── components/             shared interface: sidebar, top bar, providers
├── modules/<domain>/       one folder per domain: service, repository, schema and its components
├── lib/                    shared code: auth and permissions, withApi, Supabase clients, dates, money, validation
├── supabase/               migrations (the database as code), pgTAP tests, seed data, config
├── tests/                  component, integration and Playwright end-to-end tests
├── packages/               supabase-next-rbac, the reusable role-based access package
├── scripts/                CI checks, generators and documentation tooling
├── scenarios/              step-by-step scenario definitions used to build the user manuals
├── docs/                   architecture, feature flows, operations runbooks and manuals
└── public/                 icons, logo and fonts
```

## Getting started

### Prerequisites

| Tool           | Version                                           |
| -------------- | ------------------------------------------------- |
| Node.js        | 22                                                |
| pnpm           | 12.3.4                                            |
| Docker Desktop | With its Linux engine enabled, for local Supabase |

### Run it locally

1. Copy `.env.example` to `.env.local`. Use a dedicated local Supabase project for local development; see [local database setup](docs/database/local-development.md). Never put service-role or Sentry upload keys in a `NEXT_PUBLIC_` variable.
2. Install the locked dependencies with `pnpm install --frozen-lockfile`.
3. Start or reset the local database with `pnpm db:reset`, then start the app with `pnpm dev`.
4. Open `http://localhost:3000`. Local seeded credentials and test data are documented in [testing](docs/testing.md); they are for local use only.

For frontend-only work, `.env.example` can be used with the local Supabase URL and publishable key printed by `pnpm exec supabase status`. Server-only routes that use private storage or readiness checks also need the local service-role key from that same status output.

### Commands

| Purpose   | Command                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| Develop   | `pnpm dev` · `pnpm build` · `pnpm start` · `pnpm build:analyze`                                               |
| Check     | `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm markdownlint` · `pnpm check:brand`               |
| Test      | `pnpm test:unit` · `pnpm test:int` · `pnpm test:db` · `pnpm test:e2e` · `pnpm test:coverage` · `pnpm test:ci` |
| Database  | `pnpm db:start` · `pnpm db:reset` · `pnpm db:types` · `pnpm db:types:check` · `pnpm db:lint` · `pnpm db:diff` |
| Documents | `pnpm docs:permissions` · `pnpm docs:screenshots` · `pnpm docs:manuals`                                       |

## Quality and delivery

Every pull request runs the same gates, and `ci-success` is the one check that must be green to merge.

```mermaid
flowchart LR
  PR(["Pull request<br/>or push to main"])
  PR --> static["<b>static</b><br/>brand · types · lint · format · markdown<br/>permissions doc · action pins · links"]
  PR --> unit["<b>unit</b><br/>Vitest with a coverage gate"]
  PR --> db["<b>db</b><br/>migrations from scratch · pgTAP<br/>RLS check · type drift"]
  PR --> int["<b>integration</b><br/>Vitest against local Supabase"]
  PR --> build["<b>build</b><br/>production build and size budgets"]
  PR --> e2e["<b>e2e</b><br/>Playwright in 3 shards"]
  PR --> sec["<b>security</b><br/>secret scan · dependency audit · Trivy<br/>CodeQL and dependency review on public repos"]
  static --> ok{{"ci-success"}}
  unit --> ok
  db --> ok
  int --> ok
  build --> ok
  e2e --> ok
  sec --> sok{{"Security passed"}}
  ok --> merge(["Merge to main"])
  sok --> merge
```

After a merge, the deploy workflow takes over. Production is never deployed by a merge alone.

```mermaid
flowchart LR
  A["Feature branch"] -- pull request --> B["Checks and<br/>preview deploy"]
  B -- reviewed and green --> C["main"]
  C --> D["Staging deploy<br/>after CI passes"]
  C --> E["Release Please<br/>release pull request"]
  D -- "manual run, approval<br/>and a backup reference" --> F["Production"]
  F --> G["Uptime probe<br/>every 15 minutes"]
```

Migrations are additive and applied in order; the [migration guide](docs/database-migrations.md) and the [rollback policy](docs/operations/rollback.md) describe how a change reaches a shared database.

## Documentation

| Start here                                                                                                                    | For                                              |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [Documentation index](docs/README.md)                                                                                         | Every guide, grouped by topic                    |
| [Architecture overview](docs/architecture/overview.md) and [role permissions](docs/architecture/role-permissions.md)          | How the system fits together and who may do what |
| [Feature flows and status](docs/features/feature-status.md)                                                                   | What each screen does and what is still open     |
| [API reference](docs/api/openapi.yaml)                                                                                        | Route contracts                                  |
| [Testing guide](docs/testing.md) and [performance validation](docs/performance.md)                                            | How the suites run and what is measured          |
| [Production readiness](docs/production-readiness.md), [release checklist](docs/release/v1.0.0-checklist.md)                   | The release gate                                 |
| [Operations runbooks](docs/README.md#operations)                                                                              | Backups, rollback, incidents, alerts, on-call    |
| [Admin manual](docs/manuals/Thoorigai_Admin_User_Manual.pdf) and [staff manual](docs/manuals/Thoorigai_Staff_User_Manual.pdf) | The product, for the people who use it           |

## Security

The security model, the risks it covers and the evidence for each control are in [docs/security.md](docs/security.md). To report a vulnerability, follow [SECURITY.md](SECURITY.md) and do not open a public issue.

## Contributing

Branch from `main` with a name such as `feat/…`, `fix/…`, `docs/…`, `test/…` or `ci/…`, and use a conventional commit subject. Keep database changes additive, update the matching feature flow and tests with the code, and never include credentials or real student data. The full checklist is in [CONTRIBUTING.md](CONTRIBUTING.md), and support options are in [.github/SUPPORT.md](.github/SUPPORT.md).

## License

This repository is proprietary. No licence to copy, modify, distribute or use the software is granted; see [LICENSE](LICENSE).
