# Study Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `software-development/subagent-driven-development` and strict TDD for every behavior change.

**Goal:** Convert ClaseLab’s PWA into a secure, active study workbench with five practice modes and real per-activity spaced review.

**Architecture:** Add a deterministic `study-core.js` module shared by browser logic and Node tests, isolate API validation in importable ESM helpers, keep IndexedDB at schema version 1 with default-filled fields, and add a “Estudiar” view driven by per-activity state. Preserve the existing UI and defer Android.

**Tech Stack:** HTML, CSS, classic JavaScript, Node test runner, IndexedDB, Vercel serverless ESM, Groq-compatible JSON contract.

**Spec:** `docs/superpowers/specs/2026-09-24-study-workbench-design.md`

## Global Constraints

- PWA web first; do not modify Android.
- Keep existing visual language; no full redesign.
- Five modes: flashcards, multiple choice, true/false, cloze, short answer.
- No real Groq call or credential use in tests.
- No `git add -A`; stage explicit files.
- Every production behavior starts with a failing automated test.

---

### Task 1: Deterministic study core

**Files:**
- Create: `study-core.js`
- Create: `tests/study-core.test.cjs`

**Interfaces:**
- Produces global `ClaseLabStudy` and CommonJS export.
- `deriveStudyItems(record, now): StudyItem[]`
- `buildStudyQueue(records, { now, mode, limit }): StudyItem[]`
- `gradeAnswer(item, response): { correct, score, needsSelfAssessment, feedback }`
- `recordReview(item, grade, now): ReviewState`
- `applyMaterialUpdate(record, material, now): Record`
- `sanitizeRecordId(value): string | null`
- `materialFingerprint(material): string`

- [ ] Write failing tests for mode derivation from quiz, flashcards, exam questions and legacy records.
- [ ] Run `node --test tests/study-core.test.cjs` and verify RED for missing module.
- [ ] Implement `study-core.js` with no browser-only dependencies.
- [ ] Add RED/GREEN tests for queue priority and isolated per-item state.
- [ ] Add RED/GREEN tests for correct, incorrect and short-answer grading.
- [ ] Add RED/GREEN tests for scheduler intervals, lapse behavior and 60-day cap.
- [ ] Add RED/GREEN tests for material versioning and safe record IDs.
- [ ] Run the focused suite and commit.

### Task 2: API contracts and bounded processing

**Files:**
- Create: `api/study-contract.mjs`
- Create: `api/http-guard.mjs`
- Modify: `api/estudiar.js`
- Modify: `api/transcribe.js`
- Create: `tests/api-contract.test.mjs`

**Interfaces:**
- `normalizarEstudio(input): object`
- `validarEstudio(input): { ok, error }`
- `splitTranscript(text, maxChars): string[]`
- `readBodyWithLimit(req, maxBytes): Promise<Buffer>`
- `clientLimit(req): { key, limited }`

- [ ] Write contract tests proving `{}`, `null`, invalid `correcta`, malformed concepts and undersized quiz fail validation.
- [ ] Run API tests and verify RED.
- [ ] Implement defensive normalization and minimum-content validation.
- [ ] Write tests proving transcript splitting preserves first and last sentinels.
- [ ] Implement multi-part condensation with no silent slicing.
- [ ] Write tests proving body reading aborts beyond 24 MB.
- [ ] Implement streaming body limit and input/header bounds.
- [ ] Add best-effort per-IP rate limit helper and apply it to both endpoints.
- [ ] Run `node --check` on both handlers and API tests; commit.

### Task 3: Backup hardening and resumable transcription

**Files:**
- Modify: `app.js`
- Modify: `index.html`
- Create: `tests/web-security.test.cjs`

**Interfaces:**
- Uses `ClaseLabStudy.sanitizeRecordId` and `materialFingerprint`.
- Adds `normalizarRegistro`, `hashSegmento`, `reconstruirTranscripcion`, `invalidateStudyMaterial`.

- [ ] Write a static regression test that fails while class IDs are interpolated into inline `onclick` handlers.
- [ ] Replace list handlers with escaped `data-id` plus delegated listeners.
- [ ] Add RED/GREEN tests for rejecting invalid imported IDs and null nested values.
- [ ] Add RED/GREEN tests for transcript checkpoints: two completed segments, one failure, retry skips two.
- [ ] Persist `transcriptionSegments` by segment hash and reconstruct the text in index order.
- [ ] Reset checkpoints when audio is changed/deleted.
- [ ] Version or reset study state whenever generated material fingerprint changes.
- [ ] Run focused tests, syntax checks and commit.

### Task 4: “Estudiar” workbench UI

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `app.js`
- Modify: `sw.js`
- Create: `tests/study-workbench-ui.test.cjs`

**Interfaces:**
- New view: `#view-estudio`.
- New functions: `renderStudyDashboard`, `startStudySession`, `renderStudyItem`, `submitStudyAnswer`, `finishStudySession`, `abandonStudySession`.

- [ ] Write a structural test for the dashboard, mode filters, session panel and feedback controls; verify RED.
- [ ] Add the view and responsive styles without changing existing screens.
- [ ] Implement queue rendering from real persisted records.
- [ ] Implement all five answer controls and objective grading.
- [ ] Implement short-answer reveal plus explicit self-assessment when lexical grading is uncertain.
- [ ] Persist each result before advancing.
- [ ] Increment completed sessions only from the final action; abandonment saves no completed session.
- [ ] Add “Estudiar” to the bottom navigation and service-worker cache version.
- [ ] Run UI/core tests, syntax checks and commit.

### Task 5: Integrated verification and delivery

**Files:**
- Modify: `README.md`
- Modify: `package.json`
- Create: `tests/static-integrity.test.cjs`

**Interfaces:**
- `npm test` runs all Node tests.
- `npm run check` runs tests and syntax checks.

- [ ] Write static integrity tests for HTML IDs, script order, JSON parsing, and forbidden inline imported IDs.
- [ ] Update README to distinguish PWA and Android behavior and document five modes/SRS.
- [ ] Run `npm run check` and require zero failures.
- [ ] Serve the PWA over localhost and verify desktop and mobile rendering.
- [ ] Exercise empty state, legacy record, five modes, wrong answer, correct answer, reload persistence and abandoned session.
- [ ] Read browser console and fix observed errors.
- [ ] Run spec-compliance review and code-quality review; address all critical/important findings.
- [ ] Commit final verified changes; do not push or merge without a separate explicit request.

## Final Verification Matrix

- Unit: `npm test`.
- Syntax: `node --check app.js`, `node --check study-core.js`, `node --check sw.js`, `node --check api/estudiar.js`, `node --check api/transcribe.js`.
- Security: malicious backup and API payload tests.
- Persistence: browser test across reload.
- Rendered UI: desktop and mobile browser observation.
- External AI: intentionally not run.
- Git: explicit status/diff and fresh test evidence before completion claims.
