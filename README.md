# Nyaya-AI

Enterprise-grade B2B legal-workflow & case-intelligence platform for modern counsel. Features multi-tenant organization workspaces, document ingestion pipelines with OCR fallback, cross-document contradiction & gap analysis, grounded RAG Q&A with streaming citations, and an interactive PDF viewer.

- **Live App:** https://nexlaw.xyz (redirects to `https://www.nexlaw.xyz`)
- **API Health:** https://api.nexlaw.xyz/api/health/

---

## Architecture

```mermaid
flowchart LR
  User["Browser / Mobile"] --> Vercel["Vercel (Vite + React 19 SPA)\nnexlaw.xyz"]
  Vercel -->|"JWT Bearer + HTTPS + CORS"| Azure["Azure App Service (Basic B1, Always On)\napi.nexlaw.xyz (Docker / Django 6.1)"]
  Azure --> Supabase["Supabase PostgreSQL\n(IPv4 Pooler)"]
  Azure --> Blob["Azure Blob Storage\n(Private container: nyaya-media)"]
  Azure --> AI["Google Gemini / NVIDIA NIM\n(AI_PROVIDER=auto)"]
  GHA["GitHub Actions\nKeep-Alive (every 3 days)"] -->|"GET /api/health/"| Azure
  GHA2["GitHub Actions\nDeploy Backend to Azure"] -->|"GHCR image push"| Azure
```

---

## State Management Rationale ("What Lives Where and Why")

| State Category | Where It Lives | Why |
| :--- | :--- | :--- |
| **Server state** (matters, documents, timelines, key issues, flags) | **TanStack Query** (`DataContext` wrapper + `queryClient.ts`) | Provides caching (`staleTime: 30s`), request deduplication, retries, background invalidation, and **optimistic mutations with rollback** for pins, archive, and Recycle Bin actions. |
| **Auth & tenant session** | **`AuthContext`** + JWT tokens in `localStorage` | Cross-cutting identity, effective RBAC role (`ADMIN`, `PARTNER`, `ASSOCIATE`, `GUEST`), and active workspace. `axios` interceptors refresh expired access tokens transparently and emit `nyaya:auth-expired` on unrecoverable 401s. |
| **Navigation & filter state** | **URL (`react-router-dom`)** | Nested routes (`/matters/:id/:tab`) and query params (`?q=`, `?status=`) make views bookmarkable, shareable, and compatible with browser Back/Forward navigation. |
| **Form state & validation** | **`react-hook-form` + `zod`** | Minimal re-renders during typing, schema-driven client validation, and server-aware DRF error mapping (`applyServerErrors`). |
| **Ephemeral UI state** | Local `useState` | Sidebar toggle, active modal visibility, active PDF overlay URL/page, and toast notifications — kept local to avoid global re-renders. |

---

## Routing Structure

| Route | Access | Purpose |
| :--- | :--- | :--- |
| `/login` | Public | Sign-in / registration (preserves intended deep link via `location.state.from`) |
| `/onboarding` | Auth (no workspace) | Create initial organization workspace |
| `/matters` | Protected | Matters list synced with `?q=` and `?status=` query params |
| `/projects` | Protected | Collaborative matters view |
| `/matters/:id/:tab?` | Protected | Nested tabs: `summary`, `timeline`, `documents`, `pipeline`, `contradictions` |
| `/matters/:id/files` | Protected | Global document viewer for a matter |
| `/library` | Protected | Shared firm library |
| `/settings` | Protected | Workspace settings & retention policy |
| `/profile` | Protected | User profile & role details |

---

## Engineering Highlights

- **Code Splitting & Bundle Performance:** Heavy views (`PdfViewerPanel`, `DocumentsList`, `SettingsView`, `LibraryView`, `UserProfileView`, modals) are lazy-loaded via `React.lazy` + `Suspense` and paired with Rollup `manualChunks` — reducing the main app bundle by **67%** (`1,097.59 kB` → **`356.69 kB` / `99.91 kB` gzipped**) with **zero Vite warnings**.
- **Frontend Testing:** Component & utility tests powered by **Vitest + React Testing Library** (`npm test`) covering Zod validation, DRF server error mapping (`formErrors.test.ts`), auth flow errors (`LoginScreen.test.tsx`), and accessible dialogs (`InviteMemberModal.test.tsx`).
- **Resilience:** App-wide `ErrorBoundary` with recovery actions, `isError` retry banners, and graceful empty/offline states.
- **Forms & Validation:** `LoginScreen`, `WorkspaceSetupScreen`, `InviteMemberModal`, and `SettingsView` use `react-hook-form` + `zod` with `aria-invalid`, `role="alert"` inline feedback, and DRF error mapping (`src/utils/formErrors.ts`).
- **Accessibility:** Keyboard `Escape` dismissal, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and visible focus rings on dialogs and controls.
- **Security & Durable Storage:** Tenant-authorized private media served via `/media/<id>` backed by **Azure Blob Storage** (when configured) or local Postgres bytes in dev; SPA rewrites and security headers configured in `frontend/vercel.json`.
- **Notable Debugging Catches:**
  - Discovered Python's `.gitignore` `lib/` pattern was silently ignoring `frontend/src/lib/queryClient.ts` before deployment — added `!frontend/src/lib/` to prevent a broken Vercel build.
  - Found `ingest_document_view` always wrote uploads to Postgres `file_data` even when cloud storage was configured — branched cleanly on `USE_AZURE_STORAGE` so uploads stream durably to Azure Blob Storage while preserving local dev behavior.

---

## Local Development

### Backend (`backend/`)
```bash
python -m venv venv
venv\Scripts\activate      # Windows
pip install -r requirements.txt
cp .env.example .env       # Configure DJANGO_SECRET_KEY and optional DATABASE_URL / AI keys
python manage.py migrate
python manage.py runserver
```

### Frontend (`frontend/`)
```bash
npm install
cp .env.example .env       # Defaults to http://localhost:8000/api/ in dev mode
npm run dev
```

### Checks
```bash
# Frontend
cd frontend && npm run lint && npm run build

# Backend
cd backend && python manage.py test core.tests.DeploymentConfigurationTests core.tests.MatterPersistenceAndOcrTests
```

---

## Deployment

- **Frontend:** Vercel (Root Directory: `frontend`, `VITE_API_URL=https://api.nexlaw.xyz/api/`)
- **Backend:** Azure App Service (Linux Web App for Containers, Basic B1, **Always On = On**, `WEBSITES_PORT=8000`)
- **CI/CD:** `.github/workflows/deploy-azure.yml` (builds `backend/Dockerfile`, pushes to GHCR, deploys to Azure)
- **Keep-Alive:** `.github/workflows/keep-alive.yml` (pings `GET /api/health/` every 3 days to keep Supabase active)

---

## Source Code Access & Selected Excerpts

> **Full source code is maintained in a private repository.**
> Recruiters and hiring engineers are welcome to request read-only access or a clean snapshot during the interview process.

Selected frontend engineering excerpts included in [excerpts/](./excerpts):

- [excerpts/queryClient.ts](./excerpts/queryClient.ts) — TanStack Query configuration (staleTime, gcTime, retry policy, typed query keys).
- [excerpts/DataContext.tsx](./excerpts/DataContext.tsx) — Server-state layer built on useQuery + useMutation with optimistic updates and rollback.
- [excerpts/formErrors.ts](./excerpts/formErrors.ts) — Shared DRF-to-react-hook-form validation error mapper.
- [excerpts/formErrors.test.ts](./excerpts/formErrors.test.ts) — Vitest unit tests for DRF error mapping.
- [excerpts/InviteMemberModal.test.tsx](./excerpts/InviteMemberModal.test.tsx) — React Testing Library tests for keyboard accessibility and conditional Zod validation.
- [excerpts/vite.config.ts](./excerpts/vite.config.ts) — Rollup manualChunks configuration cutting the main bundle by 67% (~1.1 MB -> ~357 kB / 99.9 kB gzip).

