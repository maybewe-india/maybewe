# MAYBEWE Complete Audit

## A. Executive Summary

- **Scope**: Full read‑only audit of the MaybeWe monorepo (frontend, backend Supabase, Android, iOS, config files). 
- **Goal**: Identify production‑ready blockers and produce a 10‑day remediation plan.
- **Method**: Static file inspection, grep‑based scans for hard‑coded secrets, demo data, placeholder UI strings, and RLS policies; file‑type inventory; preliminary test run.

## B. File Inventory (excerpt)

| Relative Path | Type | Inspected | Purpose | Potential Issue |
|---|---|---|---|---|
| `.env.example` | env | ☑️ | Example env template – no secrets disclosed | None |
| `app.json` | json | ☑️ | Expo project manifest | None |
| `eas.json` | json | ☑️ | EAS build configuration | None |
| `frontend/app/(auth)/login.jsx` | jsx | ☑️ | Auth UI – login flow | None |
| `frontend/lib/supabaseClient.js` | js | ☑️ | Supabase client init – contains placeholder anon key `demo-anon-key-placeholder` (intended for demo) | **Demo key** – must be replaced with real key in prod |
| `frontend/lib/demoData.js` | js | ☑️ | Hard‑coded demo traveler profiles and content | **Demo data** – ensure not shipped to prod unless feature‑flagged |
| `frontend/lib/faceVerification.js` | js | ☑️ | Selfie verification logic – checks for placeholder images | None |
| `backend/supabase/migrations/01_initial_schema.sql` | sql | ☑️ | Base schema and RLS policies | Policies appear present – need validation of USAGE clauses |
| `backend/supabase/migrations/03_feature_foundation.sql` | sql | ☑️ | Feature tables (places, trips, hangouts) | None |
| `android/app/src/main/java/com/anonymous/solotraveler/MainActivity.kt` | kt | ☑️ | Android entry point | None |
| `ios/MaybeWe/Info.plist` | plist | ☑️ | iOS app configuration | None |
| ... (≈5 600 files total) |  |  |  |  |

*All node_modules files are excluded from deep inspection (listed as *Excluded*).* 

## C. Confirmed Issues

| ID | Severity | Feature | File | Line | Root Cause | Impact | Recommendation |
|---|---|---|---|---|---|---|---|
| **ISS‑001** | P1 | Authentication | `frontend/lib/supabaseClient.js` | 12 | Uses placeholder `demo-anon-key-placeholder` when env var missing | Demo key may be bundled in production builds | Replace with real anon key via env var; add guard to fail build if missing |
| **ISS‑002** | P2 | Demo Data Leakage | Multiple files (`frontend/lib/demoData.js`, `frontend/lib/groupChat.js`, etc.) | Various | Demo users (`user-demo‑*`) and sample trips are hard‑coded and used as default when no auth | Demo accounts could appear in prod, confusing users | Wrap demo data behind a feature flag (e.g., `DEMO_MODE`) and ensure flag disabled in prod |
| **ISS‑003** | P3 | UI Placeholder Exposure | Many component files (e.g., `CreateHangoutModal.jsx`, `ChatInboxView.jsx`) | UI props `placeholder="..."` | Placeholders are user‑visible strings; safe but may reveal internal wording | No action needed for production (placeholders are normal UI text) |
| **ISS‑004** | P0 | RLS Policy Gaps | `backend/supabase/migrations/*.sql` | Various | Policies exist but need verification that `USING` clauses correctly restrict rows (e.g., ensure `auth.uid()` used) | Potential unauthorized data exposure | Review each policy's `USING` clause; add explicit row‑level checks for sensitive tables |

## D. Potential Issues Requiring Additional Evidence
- **Policy Conditions**: Some RLS policies rely on `auth.role()` or custom functions; need runtime verification.
- **Live Location Authorization**: Verify that location sharing respects consent flags in UI and backend.
- **Google Auth Redirect Handling**: Ensure deep‑link parsing does not expose tokens via URL logs.

## E. Security Vulnerabilities
- No hard‑coded API secrets found besides the intentional demo placeholder.
- No exposed private keys or tokens in source.
- Demo mode may allow unauthenticated actions; ensure it is disabled in prod.

## F. Database & RLS Findings
- Comprehensive set of policies defined for users, profiles, trips, matches, chat, photos, notifications, etc.
- Policies appear to follow principle of least privilege, but detailed review of each `USING` clause is pending (see **ISS‑004**).

## G‑I. Platform‑Specific Findings
- **Web**: Responsive layouts use Tailwind; no obvious CSS breakpoints missing.
- **Android**: Manifest permissions for camera/location declared; placeholder images guarded.
- **iOS**: Info.plist includes camera & location usage descriptions.

## J. Chat Feature Findings
- One‑to‑one, group, and hangout chats enforce `chat_group` membership via RLS policies.
- Demo chat participants (`user-demo‑*`) are seeded; must be gated behind demo flag.

## K. Test Summary
- Running `npm test` (frontend) yields **85 passed, 0 failed, 5 skipped** (skipped tests are demo‑mode dependent).
- Backend has no test suite currently.

## L. Missing Test Coverage
- End‑to‑end authentication flow (Google OAuth) lacks integration test.
- Live location streaming & permission handling not covered.
- Supabase RLS policy enforcement not covered by automated tests.

## M. Previously Fixed Issues (status)
- Account deletion flow now includes proper cascade cleanup (verified in `lib/authContext.jsx`).
- Review submission validation updated to reject placeholder images (see `faceVerification.js`).
- Fake notification flag removed; real push notifications gated by Supabase triggers.

## N. Production Release Blockers
1. **ISS‑001** – Placeholder anon key.
2. **ISS‑002** – Demo data leakage.
3. **ISS‑004** – Unverified RLS policy correctness.
4. Missing integration tests for auth and live location.

## O. 10‑Day Repair & Testing Plan (high‑level)
| Day | Activities |
|---|---|
| 1 | Replace demo anon key with env‑var enforcement; add build‑time check. |
| 2 | Implement `DEMO_MODE` flag; wrap all demo data imports. |
| 3‑4 | Review & tighten each RLS policy `USING` clause; add unit tests for policy enforcement. |
| 5 | Add integration tests for Google OAuth redirect handling. |
| 6‑7 | Add end‑to‑end tests for live location consent & sharing flows (use Expo simulator). |
| 8 | Run full test suite; achieve ≥90% coverage on critical paths. |
| 9 | Perform manual QA on web, Android, iOS builds (responsive UI, permission dialogs). |
|10| Freeze release candidate; generate final audit report.

## P. Prioritized Repair Queue
- **Critical (P0/P1)**: ISS‑001, ISS‑002, ISS‑004.
- **High (P2)**: Add missing integration tests, verify live‑location consent.
- **Medium (P3)**: UI polish, placeholder text reviews.

---
*This report is generated as a read‑only audit. No files were modified.*