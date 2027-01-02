# Documentation index

Everything about how the system is built, how it behaves and how it is run. New to the project? Read the [architecture overview](architecture/overview.md), then the [feature flow status](features/feature-status.md).

## Product and engineering

| Guide                                                                    | What it covers                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------- |
| [Feature flow status](features/feature-status.md)                        | What each screen does and what is still open                  |
| [Architecture overview and data relationships](architecture/overview.md) | Request flow, data model, runtime dependencies                |
| [Role permissions](architecture/role-permissions.md)                     | The generated role and action matrix                          |
| [Security model](security.md)                                            | Assets, risks, controls and the evidence for each             |
| [API contract](api/openapi.yaml)                                         | Route contracts in OpenAPI                                    |
| [Testing guide](testing.md)                                              | How the unit, database, integration and end-to-end suites run |
| [Performance and scale validation](performance.md)                       | What is measured and the targets                              |
| [Database migrations](database-migrations.md)                            | How a schema change is written, reviewed and applied          |
| [Local database development](database/local-development.md)              | Running Supabase locally                                      |
| [Supabase access and security boundaries](supabase-access.md)            | Which keys and clients are used where                         |

## Operations

| Runbook                                                   | Use it when                                   |
| --------------------------------------------------------- | --------------------------------------------- |
| [Production readiness](production-readiness.md)           | Checking whether a release can go out         |
| [Release checklist](release/v1.0.0-checklist.md)          | Working through the v1.0.0 gate               |
| [Backup and restore](operations/backup-restore.md)        | Protecting or recovering data                 |
| [Rollback and forward-fix policy](operations/rollback.md) | A change has to be undone                     |
| [Incident response](operations/incident-response.md)      | Something is broken in production             |
| [Alerts](operations/alerts.md)                            | Interpreting or tuning an alert               |
| [On-call checklist](operations/on-call-checklist.md)      | Starting or ending an on-call shift           |
| [Common errors](operations/common-errors.md)              | Looking up an error a user reports            |
| [Secrets rotation](operations/secrets-rotation.md)        | Rotating a key or token                       |
| [Multi-factor sign-in](operations/mfa.md)                 | Setting up or resetting an authenticator code |
| [GitHub App](operations/github-app.md)                    | Setting up commits in Daily updates           |
| [User offboarding](operations/user-offboarding.md)        | Someone leaves the team                       |
| [Branch protection](operations/branch-protection.md)      | Configuring repository rules and environments |

## Feature flows

| Flow                                                              | Summary                                            |
| ----------------------------------------------------------------- | -------------------------------------------------- |
| [Students](features/students.md)                                  | Registration, enrolment, editing and deleting      |
| [Invoices](features/invoices.md)                                  | Payments, GST invoices, PDFs and cancelling        |
| [Certificates](features/certificates.md)                          | Issuing, printing and revoking                     |
| [Public credential verification](features/public-verification.md) | The `/verify` pages and how they stay narrow       |
| [Attendance](features/attendance.md)                              | Rosters, marking, closed days and the log sheet    |
| [Assessments](features/assessments.md)                            | Scores, bulk entry and the distribution            |
| [Course materials](features/course-materials.md)                  | Uploading and downloading private files            |
| [Trainer assignments](features/trainer-assignments.md)            | Limiting staff to their courses                    |
| [Reports](features/reports.md)                                    | Financial and Staff and Academic reports           |
| [Settings](features/settings.md)                                  | GST, brand, categories, skills and signatures      |
| [Team calendar](features/calendar.md)                             | Holidays, closures, leave, events and working days |
| [Commits in Daily updates](features/github.md)                    | Connecting GitHub, summaries, and what is kept     |
| [Users and roles](features/users-and-roles.md)                    | The three roles and the account lifecycle          |

## User manuals

The manuals are built from the scenario definitions in `scenarios/` with `pnpm docs:manuals`.

- [Admin manual](manuals/Thoorigai_Admin_User_Manual.pdf) ([HTML](manuals/Thoorigai_Admin_User_Manual.html))
- [Staff manual](manuals/Thoorigai_Staff_User_Manual.pdf) ([HTML](manuals/Thoorigai_Staff_User_Manual.html))
