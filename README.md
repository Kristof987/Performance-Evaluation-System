<div align="center">

# mirra

**AI-assisted performance reviews that HR can trust: every AI statement is backed by the evaluations it came from.**

MSc thesis project · Budapest University of Technology and Economics (BME VIK) · in collaboration with Artillence Kft.

![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Azure](https://img.shields.io/badge/Azure_Container_Apps-0078D4?logo=microsoftazure&logoColor=white)

</div>

---

## 🔗 Live demo

| | |
|---|---|
| **App** | **[Open the live demo](https://pf-fe-integrate-datab-77b633.thankfulpond-57ecd7e3.polandcentral.azurecontainerapps.io)** |
| **Email** | `kokristof2002+mirrademo@gmail.com` |
| **Password** | `<PASSWORD>` |

You are signed in as an **HR user** of a fictional company, with fictional people and answers. You can browse every report and AI analysis, read all answers, and create forms, campaigns and employees.
To keep the demo free and safe, this account **cannot** start AI generation, send emails, import from Excel, reset its password, or change workspace settings and permissions (they are read-only).

> The first page load can take a few seconds while the app wakes up.

---

## What it does

HR runs a review campaign: it picks the groups, decides who evaluates whom with which questionnaire, and launches it. Employees fill in their evaluations; the system reminds them by email and closes the campaign on schedule. Then the results become reports, and an LLM turns them into a short, reviewable summary per employee, per group and for the whole campaign.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/dashboard.png" alt="Campaign overview with section averages, trends and a group heatmap"></td>
<td width="50%"><img src="docs/screenshots/employee-report.png" alt="Employee report with peer, group and self ratings"></td>
</tr>
<tr>
<td><b>Campaign overview</b>: section averages, change since the previous campaign, and a group × section heatmap that hides cells below the privacy threshold.</td>
<td><b>Employee report</b>: peer vs. group vs. self ratings, a section profile, self-assessment gaps and the trend across campaigns.</td>
</tr>
<tr>
<td><img src="docs/screenshots/ai-summary.png" alt="AI summary with strengths, development areas and comment themes"></td>
<td><img src="docs/screenshots/ai-form.png" alt="Generating a questionnaire draft with AI"></td>
</tr>
<tr>
<td><b>AI summary</b>: strengths, development areas and recurring themes in comments. Every finding links to the scores and comments it is based on, and HR approves it before anyone else sees it.</td>
<td><b>AI questionnaire draft</b>: describe the review and get a structured draft that reuses existing sections; it opens in the form builder for editing.</td>
</tr>
</table>

### Features

- **Campaigns end to end:** draft → scheduled → active → review → closed, driven by a background worker; evaluation rules per group and role pair, an editable evaluation matrix, self-evaluations, and completion tracking.
- **Questionnaires:** a form builder with reusable sections, scale / choice / text questions, and form snapshots, so a running campaign is never affected by later edits.
- **Reports:** campaign overview, per-employee and per-question analytics, written feedback, all answers, trends across campaigns, print / PDF.
- **AI analysis:** per employee, per group and per campaign, with versioning, editing, human approval and an English or Hungarian version.
- **Email:** launch emails, scheduled reminders and manual reminders, with delivery tracking.
- **People:** employees, groups and roles; Excel import with templates.
- **Access control:** permission-based system roles (Admin, HR, Manager, Employee, or custom roles), group leaders who see only their own teams, and an audit log of workspace changes.

---

## How the AI is kept trustworthy

An LLM writing about people's performance has to be held to a high standard. The model never sees the raw database, and its output is treated as **untrusted input**:

1. **Facts, not raw data.** The backend turns the evaluations into a list of numbered facts, such as "peer feedback on Communication is above the midpoint of the scale" or "Collaboration is rated higher than Communication". The model may only cite these facts.
2. **Every finding must cite its evidence.** Citations are resolved on the server; a finding citing a non-existent fact is rejected.
3. **Automatic checks on the wording.** No numbers or percentages (the UI shows the exact figures), no quotes copied from comments, no "strongest" or "higher than" without a cited comparison, no recommendations about promotion or pay. If a check fails, the model gets one corrective retry; otherwise nothing is stored.
4. **Anonymity.** Names in comments are replaced with `[colleague]` before the model sees them, and results below a configurable minimum number of reviewers are not shown or analysed.
5. **A human approves.** Every analysis starts as a draft. HR can edit and approve it, and only approved versions are visible to others; every version is kept.
6. **Provider-agnostic.** OpenAI, Anthropic, Google Gemini or any OpenAI-compatible endpoint, selected by configuration. Prompt versions and token usage are recorded for each run.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript SPA<br/>(Vite, Recharts)"] -- "REST, Auth0 JWT" --> API
    subgraph Backend ["FastAPI backend"]
        API["api/ – thin routers"] --> SVC["services/ – business logic"]
        SVC --> DB[(PostgreSQL<br/>SQLAlchemy + Alembic)]
        SVC --> INT["integrations/<br/>LLM providers · Auth0 · SMTP"]
    end
    W["Lifecycle worker<br/>(starts and closes campaigns,<br/>sends emails)"] --> SVC
    INT --> LLM["OpenAI · Anthropic · Gemini"]
```

- **Layered backend:** routers stay thin, business rules live in services, and external systems sit behind integrations. An architecture test enforces which layer may import which.
- **Auth0** for sign-in; the backend verifies RS256 tokens and checks permissions on every endpoint.
- **CI/CD:** GitHub Actions builds Docker images and deploys every branch as its own set of Azure Container Apps (frontend, backend and worker).
- **Tests:** 220+ backend tests (pytest, against a real PostgreSQL) plus frontend unit tests; a route snapshot keeps the API surface intentional.

---

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Recharts, Auth0 React SDK |
| Backend | Python 3.13, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic |
| AI | OpenAI, Anthropic and Google Gemini SDKs, structured (schema-validated) output |
| Data | PostgreSQL |
| Infrastructure | Docker, Docker Compose, GitHub Actions, Azure Container Apps, Auth0, SMTP (Mailpit locally) |

---

## Run it locally

Requirements: Docker and Docker Compose.

```bash
git clone https://github.com/Kristof987/Performance-Evaluation-System.git
cd Performance-Evaluation-System
cp .env.example .env        # fill in Auth0 and, optionally, an LLM API key
docker compose up --build
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend API docs | http://localhost:8000/docs |
| Mailpit (catches outgoing emails) | http://localhost:8025 |

Database migrations run with `alembic upgrade head` in `backend/`. Backend tests: `cd backend && pytest`. Frontend tests: `cd frontend && npm test`.

---

## Repository layout

```
backend/
  api/            FastAPI routers, one per area (campaigns, reports, AI analysis, ...)
  services/       business logic: campaigns, scoring, reporting, AI generation and checks
  integrations/   LLM providers, Auth0, email
  workers/        campaign lifecycle worker
  alembic/        database migrations
  tests/          pytest suite
frontend/
  src/pages/      dashboard, campaigns, forms, people, reports, settings, evaluations
  src/components/ shared UI
docs/screenshots/ images used in this README
```

---

<div align="center">

Built by **Kristóf Koleszár** · MSc in Computer Science Engineering, BME

</div>
