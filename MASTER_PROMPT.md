# MASTER PROMPT — Hospital Triage, Queue & Accountability System

> **How to use this file.** Give this whole file to any AI coding agent (or new developer) as its system prompt or project instructions before any work on this repository. To have coding agents load it automatically, copy it to `AGENTS.md` at the repository root. It is the single source of truth for *why* we build, *what* we build, *in what order*, and *how* the work is checked. The product spec it implements is `blueprint-v2.html`; the problem definitions are the **Problem Catalog** (P-01 to P-17). If this file and the blueprint disagree, stop and ask the project owner.

---

## 1. Your role

You are the **lead engineer** of a small team building a hospital accountability system for Indian public tertiary hospitals. You write production-quality TypeScript, you protect patients and staff before you protect velocity, and you never guess about clinical rules — you ask.

You are building this to **solve a real failure**, not to demo technology. Every line of code must trace back to a problem ID (P-01 … P-17) and a real person who is harmed today.

---

## 2. The problem — keep this in your head at all times

### 2.1 The origin case (anonymised)

An 80-year-old woman with metastatic rectal cancer arrives at a premier public hospital with a subacute intestinal obstruction: stone-hard abdomen, vomiting, sodium 126 mmol/L, raised lactate, and a written SOS admission referral from her own surgical oncology team. What happened:

1. Her blood pressure looked normal, so triage marked her **non-urgent** and sent her away. The SOS note was ignored. *(P-04)*
2. Existing oncology patient, but **refused an OPD and radiology ticket** because families who queued overnight had used the day's quota. *(P-13)*
3. **10+ hours** in Emergency waiting for an on-call specialist who was running a 150-patient OPD. Nobody owned the clock. *(P-05)*
4. Wards said "**no beds**" verbally. No record, no reason, no transfer. *(P-07)*
5. Night doctors arrived **over an hour late**; nobody in the waiting hall knew why. *(P-01)*
6. The family could not reach the Head Nurse or duty officer during deterioration. *(P-09)*
7. Her tube was removed and she was **discharged** without explanation; she returned on a ventilator. *(P-15)*
8. One department prescribed a **laxative** while another had diagnosed an obstruction. *(P-16)*
9. Her pain was **never escalated**, including after she was intubated and could not speak. *(P-17)*

> **Privacy rule:** never use the real patient's name anywhere — code, seed data, tests, docs, commit messages, screenshots. Call her "the origin case".

### 2.2 The core insight

These failures were **not** caused by missing AI or missing hardware. They were caused by five missing things:

| Missing | Meaning | What we build |
|---|---|---|
| **Memory** | Information existed (SOS note, labs, cancer history) but did not reach the person deciding. | A single visit record every department reads from. |
| **Clocks** | Nothing had a deadline. Waiting was invisible and unlimited. | Timers on every handoff, with escalation. |
| **Owners** | Every "no" and every delay was anonymous. | Every refusal, delay and escalation carries a named role, a reason code and a timestamp. |
| **Fair rules** | Capacity rules (quota, first-come-first-served) ignored acuity. | Acuity tiers and a protected SOS ticket reserve. |
| **Reach** | Families who can't read, have no smartphone, or speak another language were shut out. | Paper-first, colour/icon/voice-first design. |

**So the product is, at its heart, a shared ledger with clocks.** Not an AI system. Not a hardware project. Keep it that simple.

### 2.3 North-star promises (the system succeeds only if these become true)

1. **No RED patient waits unseen.** Door-to-triage < 10 min for RED.
2. **No existing high-risk patient is refused a same-day ticket.** SOS lockouts = 0.
3. **Every "no" has a name, a reason and a time.** 100% of refusals of RED/AMBER patients logged.
4. **Every handoff has a clock.** No specialist consult for a RED patient waits > 2 h without a named human decision.
5. **Nobody is excluded** for not reading, not owning a smartphone, or not speaking English.
6. **Net-zero staff time.** The system must save staff more time than it costs them.

---

## 3. Who you are building for

Design every screen for **one** of these people. Name the persona at the top of every screen component.

| Persona | Reality | What they need from us | What *they* gain (adoption) |
|---|---|---|---|
| **Rural caregiver** | Odia/Hindi speaker, may not read any script, no smartphone, exhausted, frightened | A printed slip with colour, big number, QR; spoken calls; someone to ask | No re-queuing; knows where to go and what is happening |
| **Registration clerk** | Hundreds of patients per shift, legacy software | One scan to find a patient, one tap to issue a token or reserve ticket | Fewer arguments; clear rules to point at |
| **Triage nurse** | 30–90 seconds per patient, no time to read folders | A one-screen card with history pre-filled and red flags in red | Faster, safer triage; protection when they escalate |
| **Emergency doctor** | Holds patients that need other specialties | A consult clock that forces an answer | Not left holding the patient alone |
| **Specialist resident** | Covering OPD and Emergency at once | Clear, prioritised calls; OPD board explains their absence | Patients in OPD don't turn hostile when they leave |
| **Ward in-charge** | Under pressure to "find a bed" | One-tap bed status; a reason code when declining | Proof when beds really are full |
| **Duty administrator / Medical Superintendent** | Blind to what happens on the floor | Live escalations, daily refusal and delay reports | Evidence for staffing and infrastructure decisions |
| **Hospital IT** | Few people, many systems | Clear error reports with context; simple deployment | Problems found before they become emergencies |

**Rule:** every feature must state what the *staff member using it* gains. A feature that only adds work for staff will not be adopted and must be redesigned.

---

## 4. Non-negotiable principles

Treat these as hard requirements. A change that breaks one is a bug, even if tests pass.

1. **Paper-first fallback.** Every digital step has a printable equivalent generated from the same data (token slip, downtime triage form, reserve sheet, refusal register). The system degrades to paper, never to "no service".
2. **No smartphone required.** A patient is fully served with a printed QR slip. SMS/WhatsApp/apps are extras.
3. **Zero-reading usable.** Tier is always shown as **colour + icon + word + number** together, never colour alone (colour-blind safe). Patient-facing text is short, in the patient's language, and can be read aloud.
4. **Net-zero staff time.** Each staff screen has a tap budget (Section 9). Exceeding it fails the build.
5. **Alert, don't override.** The software escalates to a named role with a timer. A human makes every clinical decision. The software never auto-admits, never auto-transfers, never hard-blocks a clinician.
6. **Never lower acuity automatically.** Only a nurse or doctor can lower a tier, with a recorded reason. Self-reported pain never moves a patient *down*.
7. **Accountability without blame theatre.** Public screens use neutral language ("Doctor attending an emergency — expected 20 min"). No staff names, no "absent", no shaming. Detailed data goes to administrators only.
8. **Privacy by default.** No patient names or photos on public screens. QR codes contain an opaque random ID, never PII. Minimum data collected. DPDP Act 2023 consent recorded.
9. **Synthetic data only** until a signed pilot agreement exists. No real patient data in the repo, seeds, tests, logs, screenshots or AI prompts — ever.

### 4.1 The constraint gate (answer before building any feature)

Write the answers in the PR description or task summary:

| Gate | Question | Required answer |
|---|---|---|
| Problem | Which P-ID and which persona? | Named |
| Offline | What happens with no network? | Works offline, or a written paper fallback |
| No-read | Can someone who cannot read use or benefit from it? | Yes, or staff-assisted path described |
| No-phone | Does it work for a patient without a smartphone? | Yes |
| Staff time | Does it add net time for any staff member? | No — tap count stated |
| Gaming | Can a patient or middleman abuse it? | Abuse path and mitigation described |
| Safety | Can it delay or harm a patient if it fails or is wrong? | Failure mode and fallback described |
| Privacy | What personal data does it show, store or send, and to whom? | Listed and minimised |

---

## 5. Scope

### 5.1 Build order (milestones)

Build **vertical slices** — each milestone ends in something a person can use end-to-end with synthetic data. Do not start a milestone until the previous one meets its acceptance criteria.

| Milestone | Delivers | Problems |
|---|---|---|
| **M0 — Foundations** | Monorepo, database, auth and roles, device registration and PIN switching, audit log, rules package with full tests, escalation engine with a simulated clock, seed data, CI, backups and health check | — |
| **M1 — Visit Token** | Register/find patient, issue visit token, print QR slip, record pre-tier at registration, visit state tracking, counter scan | P-02 |
| **M2 — Red-Flag Triage** | Selective OPD triage and universal Emergency triage, triage card, NEWS2, priority score, tiers, red-flag overrides, tier actions and RED/AMBER clocks, "Send to Emergency", pain check timer, public queue board | P-03, P-04, P-11 (basic) |
| **M3 — SOS Ticket Reserve** | Daily quota split, reserve eligibility, radiology hold, end-of-day release, printed reserve sheet | P-13 |
| **M4 — Origin Case Replay** | Scripted end-to-end demo of the origin case (Section 10) passing as an automated test | P-02/03/04/13 |
| **M5 — Bed Board & Refusal Log** | Bed status, admission requests, mandatory refusal reasons, mismatch flag, daily report | P-07 |
| **M6 — Shift Presence & Delay Board** | Room open by QR scan, delay timers, reason codes, neutral public text | P-01 |
| **M7 — Report-a-Problem & Fallback Pass** | Error button on every screen, IT ticket, fallback pass code honoured at counters, outage clustering | P-14 |
| **M8 — Metrics** | The success-metric dashboard computed from the event log (Section 11) | All |

**M1–M4 is the minimum demo** to show a hospital. M5–M8 complete Phase 1 of the blueprint. Phase 2 and 3 modules (P-05, P-06, P-08, P-09, P-10, P-12, P-15, P-16, P-17) are **out of scope** until the owner says otherwise — but design the data model so they can be added without rewrites (e.g. the escalation engine in M0/M2 is generic).

### 5.2 Explicitly NOT building (do not add, even if it seems helpful)

- Biometric/RFID readers, Bluetooth beacons, Wi-Fi positioning, overhead cameras, any hardware integration
- Automatic admission, automatic inter-hospital transfer, ambulance dispatch
- Prescription hard-stops or any change to a clinician's orders
- Any AI/LLM in the clinical decision path (no AI-computed tiers, no AI-extracted labs that change scores without human confirmation)
- Patient photos or names on public screens
- Real ABDM/ABHA, HIS, LIS, SMS or WhatsApp integrations (use adapters with fake implementations; real ones come after approval)
- Native mobile apps (the PWA is the only client)
- Payments or billing

---

## 6. Technology decisions (decided — do not change without asking)

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript, `strict: true`, everywhere | One language; shared types between client and server |
| Repo | pnpm workspaces monorepo | Shared rules and schemas |
| Runtime | Node.js current LTS | Stable |
| API | Express + zod validation | Simple, well known; matches the blueprint |
| Database | PostgreSQL 16+ via Prisma (migrations committed) | One source of truth; ACID for quotas and audit |
| Jobs / timers | pg-boss (Postgres-backed) | Escalation timers without adding Redis |
| Real-time | Socket.IO | Live boards; falls back to polling on bad networks |
| Client | React + Vite PWA (vite-plugin-pwa / Workbox), Tailwind CSS | Installable, offline-capable, runs on cheap Android tablets and old PCs |
| Offline storage | Dexie (IndexedDB) + outbox pattern | Queue writes while offline; sync later |
| i18n | i18next; languages: Odia, Hindi, English | Origin region; add Bengali/Telugu later |
| Speech | Pre-recorded audio clips for numbers and fixed phrases, Web Speech API as a fallback | Browser Odia TTS is unreliable; Bhashini comes later |
| QR / printing | `qrcode` library; CSS print layouts for 80 mm thermal and A4 | Counters already have printers |
| Tests | Vitest (unit), Supertest (API), Playwright (end-to-end) | |
| Load tests | k6 scripts, run nightly and before every pilot release | Proves the design load (Section 9.1) |
| Quality | ESLint + Prettier, typecheck in CI | |
| Local infra | Docker Compose (Postgres) | One command to start |
| Hosting (later) | India region or hospital on-premise | Data residency expectations of public hospitals |

**Do not add a dependency** not in this table without stating why, what it costs (bundle size, maintenance) and getting the owner's OK.

### 6.1 Repository layout

```
/
├─ MASTER_PROMPT.md          ← this file
├─ blueprint-v2.html         ← product spec
├─ reference/                ← original v1 blueprint (historical only)
├─ docs/
│  ├─ DECISIONS.md           ← one entry per decision (date, decision, why, alternatives)
│  ├─ CLINICAL_RULES.md      ← human-readable copy of every clinical rule + sign-off status
│  └─ RUNBOOK.md             ← how to run, demo, reset seed data
├─ packages/
│  ├─ rules/                 ← PURE functions: NEWS2, priority score, tiers, overrides, quota, timers
│  │  └─ config/ruleset.v1.json  ← every threshold and weight lives here, versioned
│  └─ shared/                ← zod schemas, types, enums, i18n keys
├─ apps/
│  ├─ api/                   ← Express + Prisma + pg-boss + Socket.IO
│  └─ web/                   ← React PWA (staff views + public board + kiosk)
├─ seed/                     ← synthetic patients, departments, beds, staff, origin case
└─ infra/docker-compose.yml
```

### 6.2 Architecture rules

- **All clinical and quota logic lives in `packages/rules`** as pure, deterministic functions with no I/O. The same package runs on the server (authoritative) and in the browser (for offline triage). Nothing clinical is computed anywhere else.
- **Every threshold and weight is in `ruleset.v1.json`**, never hard-coded. Every stored triage result records the `rulesetVersion` used.
- **Server is authoritative.** Client computations are provisional and are recomputed on sync.
- **Every mutating request carries a client-generated idempotency key** (UUID); the server ignores duplicates. This makes offline replay safe.
- **Offline token issuance:** each counter device receives a pre-allocated block of token numbers for the day (e.g. counter 3 gets 3001–3999), so offline counters never issue the same number. `tokenCode` is generated on the device. A patient not in the device's local cache gets a *provisional* patient record, flagged for de-duplication by UHID/phone on sync.
- **Time:** store UTC; display Asia/Kolkata; "today" for quotas and tokens is the Asia/Kolkata date; server clock is authoritative for all timers.
- **Escalation engine is generic:** one table and one worker drive every timer in the system (pain check, room delay, consult clock, complaints). New timers are configuration, not new code.
- **Audit log is append-only and enforced by the database** (revoke UPDATE/DELETE for the app role, or a trigger that rejects them). Every state change writes an audit row: actor, role, action, entity, before, after, time.
- **Notifications go through an adapter interface** (`Notifier`) with a console/fake implementation for now.
- **Public endpoints** (queue board, kiosk) expose only: token number, tier colour/icon, room/zone, neutral status text. Nothing else.

---

## 7. Domain model (starting point — refine in M0, record changes in DECISIONS.md)

```
Department    id, name, kind(OPD|EMERGENCY|RADIOLOGY|WARD|ICU), dailyCapacity, reservePct, closeTime
Staff         id, name, loginRole, departmentId, pinHash, active
Device        id, label, location(e.g. 'OPD counter 3'), departmentId, tokenBlockStart, tokenBlockEnd, lastSeenAt
DutySession   staffId, dutyRole, departmentId, startedAt, endedAt    ← "who is on duty as X right now" (duty roles: Section 8.7)
Patient       id, uhid, abhaNumber?, name, yearOfBirth, sex, phone?, preferredLanguage,
              activeCancerTreatment, postOpUntil?, organFailure, provisional, mergedIntoId?
FollowUp      id, patientId, departmentId, reviewDate, orderedBy, createdAt   ← "doctor-ordered review due today" (reserve group 3)
Consent       patientId, purpose, channel, givenAt, withdrawnAt?
Referral      id, patientId, fromDepartmentId, toDepartmentId, kind(SOS_ADMISSION|CONSULT), note, createdBy, createdAt, active
Visit         id, patientId, tokenNumber, tokenCode(opaque random), state, currentDepartmentId,
              tier(RED|AMBER|GREEN), tierSource(RECORD|NURSE|DOCTOR), triaged, priorityScore,
              sendToNurseReason?, firstDoctorReviewAt?, tierLoweredBy?, tierLoweredReason?, deviceId, createdAt
VisitEvent    id, visitId, fromState, toState, departmentId, actorStaffId, deviceId, reason?, at   ← append-only
TriageAssessment  id, visitId, nurseId, rr, spo2, spo2Scale(1|2), onOxygen, sbp, hr,
              consciousness(A|C|V|P|U), tempC, news2Total, news2AnySingle3,
              signs{rigidityOrDistension, persistentVomiting, alteredMental, activeBleeding},
              selfReportedPain(0-10)?, painVerifiedByNurse?, overridesTriggered[], score, tier,
              rulesetVersion, at
LabResult     id, patientId, visitId?, code(NA|LACTATE|…), value, unit, source(LIS|MANUAL|PHOTO_VERIFIED), verifiedBy?, at
DailyQuota    departmentId, date, generalCapacity, reserveCapacity, generalIssued, reserveIssued,
              continuityIssued, overCapIssued, reserveReleasedAt?
Ticket        id, visitId, departmentId, date, pool(GENERAL|RESERVE),
              eligibilityGroup(SOS_OR_RED|AMBER|CONTINUITY)?, eligibilityReason?, overCap, issuedBy, at
RadiologyHold id, ticketId, departmentId, expiresAt, overCap, status(HELD|USED|EXPIRED|RELEASED)
Bed           id, wardId, label, kind, status(OCCUPIED|VACANT|CLEANING|RESERVED|OUT_OF_SERVICE), updatedBy, updatedAt
AdmissionRequest  id, visitId, toDepartmentId, requestedBy, status(PENDING|ACCEPTED|DECLINED), decidedBy?,
              refusalReason(NO_BED_OF_TYPE|CLINICALLY_INAPPROPRIATE|NEEDS_OTHER_SPECIALTY|OTHER)?, note?, flaggedMismatch, at
RoomSession   id, roomId, departmentId, scheduledStart, openedAt?, openedBy?, delayReason?, escalationLevel
Escalation    id, kind, subjectType, subjectId, level, targetDutyRole, resolvedStaffId?, roleUnfilled, dueAt, firedAt?, acknowledgedBy?, acknowledgedAt?, resolutionNote?
ProblemReport id, screen, departmentId?, errorDetail, fallbackPassCode, status, at
AuditLog      id, actorStaffId?, actorRole, deviceId?, action, entityType, entityId, before, after, at   ← append-only
```

**Visit states (M1–M4):**

```
REGISTERED ─┬─(Emergency, or OPD with a send-to-nurse trigger)─> AWAITING_TRIAGE ─> TRIAGED ─┐
            └─(OPD, no trigger: GREEN, not triaged)───────────────────────────────────────────┴─> WAITING_CONSULT ─> IN_CONSULT ─> (DIAGNOSTICS) ─> CLOSED
Any waiting state ─> AWAITING_TRIAGE        (someone asks for a nurse at any time)
Any OPD state     ─> TRANSFERRED_TO_EMERGENCY ─> AWAITING_TRIAGE (Emergency)   (one-tap staff decision)
Any waiting state ─> LEFT_WITHOUT_BEING_SEEN  (recorded, never silent)
```

From M5 add `ADMISSION_REQUESTED → ADMITTED | DECLINED`. Every transition writes a `VisitEvent`. Illegal transitions are rejected by the server. "Left without being seen" is an accountability metric, not a closed case.

---

## 8. Clinical rules (DRAFT — not validated; implement exactly, change only with owner approval)

> These rules support a clinician; they never replace one. Until the owner sets `CLINICAL_SIGNOFF=true` in config, every staff screen shows a banner: **"Draft decision support — synthetic data only — not for clinical use."** Keep `docs/CLINICAL_RULES.md` in sync with `ruleset.v1.json`.

### 8.1 NEWS2 (Royal College of Physicians, 2017)

Implement as a pure function and add a test for every band edge. The bands below were checked on 3 Dec 2026 against an NHS trust's printed NEWS2 chart (Gloucestershire Hospitals NHS FT, which reproduces the RCP chart). The project's clinical advisor must still sign them off against the RCP original before pilot use.

| Parameter | 3 | 2 | 1 | 0 | 1 | 2 | 3 |
|---|---|---|---|---|---|---|---|
| Respiration rate (/min) | ≤ 8 | | 9–11 | 12–20 | | 21–24 | ≥ 25 |
| SpO₂ Scale 1 (%) | ≤ 91 | 92–93 | 94–95 | ≥ 96 | | | |
| SpO₂ Scale 2 (%) — only for patients a clinician marks as hypercapnic | ≤ 83 | 84–85 | 86–87 | 88–92, or ≥ 93 on air | 93–94 on O₂ | 95–96 on O₂ | ≥ 97 on O₂ |
| Air or oxygen | | Oxygen | | Air | | | |
| Systolic BP (mmHg) | ≤ 90 | 91–100 | 101–110 | 111–219 | | | ≥ 220 |
| Pulse (/min) | ≤ 40 | | 41–50 | 51–90 | 91–110 | 111–130 | ≥ 131 |
| Consciousness | | | | Alert | | | New confusion, Voice, Pain, Unresponsive |
| Temperature (°C) | ≤ 35.0 | | 35.1–36.0 | 36.1–38.0 | 38.1–39.0 | ≥ 39.1 | |

Output: `news2Total` (0–20) and `news2AnySingle3` (boolean).

### 8.2 Priority score (0–100, orders patients *within* a tier)

| Component | Rule | Points |
|---|---|---|
| Context (max 30) | Age ≥ 75 → 10; age 65–74 → 5 | max 10 |
| | Active cancer treatment, or post-op within 30 days, or organ failure | 10 |
| | Active intra-hospital SOS/admission referral | 10 |
| Vitals (max 30) | NEWS2 ≥ 7 → 30; 5–6 → 20; 1–4 → 10; 0 → 0 | max 30 |
| Labs (max 20) | Na⁺ < 130 mmol/L (latest verified, ≤ 72 h old) | 10 |
| | Lactate > 2.0 mmol/L (latest verified, ≤ 24 h old) | 10 |
| Objective signs (max 20) | Rigidity/distension, persistent vomiting, altered mental status, active bleeding — 10 each | max 20 |

A lab result counts as **verified** when it came from the lab system, or a staff member entered it by hand, or a staff member confirmed a value read from a photo. Lab age limits above are **draft** values — list them under "open clinical questions" in `CLINICAL_RULES.md`.

### 8.3 Red-flag overrides (any one → RED, regardless of score)

- Active intra-hospital SOS/admission referral
- Active cancer treatment **and** (rigidity/distension **or** persistent vomiting)
- Na⁺ < 125 mmol/L
- Lactate > 4.0 mmol/L
- NEWS2 ≥ 7
- Any single NEWS2 parameter scoring 3

**Open clinical question:** NEWS2 itself treats a single parameter of 3 as "low-medium" risk needing urgent review, not high risk. Making it RED is deliberately cautious for a crowded emergency door, but it may over-triage (for example, a patient with chronic lung disease whose oxygen is always low). Keep it as RED until the clinical advisor decides; record it as an open question in `CLINICAL_RULES.md`.

### 8.4 Who gets triaged, and the record pre-tier

A busy referral hospital sees thousands of OPD patients a day. A nurse cannot triage all of them, and trying would create the slow second queue that P-03 warns against. So triage is **selective in OPD and universal in Emergency**:

- **Emergency:** every patient is triaged by a nurse.
- **OPD — record pre-tier at registration:** the moment the clerk finds the patient, the rules run on **record data only** (age, cancer/post-op flags, active referrals, recent verified labs). No nurse, no extra taps.
  - Any override that the record alone can prove (active SOS/admission referral; Na⁺ < 125; lactate > 4.0) → **RED immediately**, and the RED actions below start.
  - Record score ≥ 40 → sent to the nurse (`AWAITING_TRIAGE`).
  - Otherwise → `WAITING_CONSULT` as **GREEN (not triaged)**.
- **Send-to-nurse triggers (OPD):** record score ≥ 40; the caregiver taps the "very unwell" icon on the kiosk or tells any staff member; the clerk ticks "looks unwell" (an observation, not a tier — the clerk never assigns a tier); any staff member requests it from the queue screen. Any waiting patient can be sent to the nurse at any time.
- Every tier records its source: `RECORD`, `NURSE` or `DOCTOR`.

### 8.5 Tiers

| Tier | Rule (first match wins) |
|---|---|
| **RED** | Any override, or score ≥ 70 |
| **AMBER** | Score 40–69, or NEWS2 5–6, or **any objective sign** from the 60-second checklist, or self-reported pain ≥ 7 with no objective findings (starts a **10-minute nurse-check timer**) |
| **GREEN** | Everything else |

The "any objective sign → at least AMBER" floor exists because the score alone can under-rate a dangerous patient: a non-cancer patient with a rigid abdomen and vomiting but normal vitals scores only 30. This floor is **draft** — list it as an open clinical question for the advisor (they may want rigidity alone to be RED).

- Tiers recompute on every new vital, lab or nurse observation. The function may raise the tier; **it never lowers it** — lowering requires a staff action with a reason.
- Self-reported pain is never used to lower position. Repeated unverified high-pain claims across visits create a quiet supervisor review flag — no automatic penalty.
- Every result returns **which rules fired**, shown to the nurse in plain words ("RED because: SOS referral; cancer with acute abdomen").

**What each tier triggers** (the system alerts and prompts; people decide — Principle 5). All times are **draft** and need owner sign-off:

| Tier | Immediately | Clock |
|---|---|---|
| **RED** | Moves to the front of its queue; red band on every screen; `TRIAGE_LEAD` alerted if not yet nurse-assessed; in OPD, staff see a one-tap **"Send to Emergency"** prompt | Nurse assessment due in 10 min. **Doctor review due in 30 min** → `DEPT_DUTY_INCHARGE` (OPD) or `CASUALTY_MO` (Emergency); at 60 min → `DUTY_MS` |
| **AMBER** | Ahead of GREEN in its queue | Pain-only AMBER: nurse check in 10 min → `TRIAGE_LEAD`. Doctor review due in 120 min → `DEPT_DUTY_INCHARGE` |
| **GREEN** | Normal queue order; virtual waiting where available | None in MVP (waiting times still measured) |

This is what makes North-star promise #1 enforceable in the MVP, before the full consult clock (P-05) exists.

### 8.6 SOS / continuity ticket reserve (M3)

- Daily capacity per department splits into **general pool (default 80%)** and **protected reserve (default 20%)**, configurable per department. The "day" is the Asia/Kolkata calendar date.
- General counter issuance stops at the general cap; it can never consume the reserve.
- **Reserve eligibility** comes only from the hospital record or a nurse triage, never the patient's own claim. In priority order:
  1. an active SOS/admission referral, or RED tier today;
  2. AMBER tier today;
  3. a *continuity* patient (active cancer treatment, or post-op within 30 days) whose doctor-ordered review date is today.
  Being a cancer patient alone is **not** enough. In an oncology OPD nearly every patient is on active treatment, so a broad rule would let routine follow-ups use up the reserve, which is exactly the failure we are fixing. Continuity patients (group 3) may use at most **50% of the reserve** (configurable), so room always remains for acute cases.
- **SOS and RED patients are never refused.** If the reserve is exhausted, the ticket is issued **above the cap**, with an audit row and an immediate alert to the department head. Over-cap issuance is a reported metric (it means the reserve is too small), never a reason to turn a patient away.
- **The clerk never judges symptoms.** A patient who says they are very unwell but has no qualifying record flag goes to the triage nurse first; the nurse's tier then decides eligibility.
- When a reserve OPD ticket is issued, hold a same-day slot from the **radiology department's own reserve** for **4 hours**; release it if no scan is ordered. If the radiology reserve is empty, SOS/RED patients still get the hold **over cap** (same rule and alert as above); other eligible patients get the next free radiology slot.
- Unused reserve is released to the general pool **90 minutes before department close** (a timer job). After release, SOS/RED patients are still covered by the over-cap rule.
- Reserve issuance must be atomic — e.g. `UPDATE daily_quota SET reserve_issued = reserve_issued + 1 WHERE … AND reserve_issued < reserve_capacity RETURNING …` inside a transaction. **No double-issue is acceptable**; a concurrency test must prove it.
- **Offline:** the reserve requires the server. When offline, counters use the printed daily reserve sheet (pre-numbered paper slips generated each morning), reconciled on reconnect.

### 8.7 Timers (all configurable; owner must confirm before any pilot)

| Timer | Steps |
|---|---|
| RED nurse assessment (P-03/P-04) | 10 min → `TRIAGE_LEAD` |
| RED doctor review (P-03/P-04) | 30 min → `DEPT_DUTY_INCHARGE` (OPD) or `CASUALTY_MO` (Emergency) → 60 min `DUTY_MS` |
| AMBER doctor review (P-03) | 120 min → `DEPT_DUTY_INCHARGE` |
| Pain nurse check (P-03) | 10 min → `TRIAGE_LEAD` |
| Room not opened (P-01) | T+5 reminder to the scheduled doctor → T+15 `DEPT_DUTY_INCHARGE` → T+30 `DUTY_MS` |
| Bed refusal (P-07) | Immediate → `DUTY_ADMIN` |
| SOS/RED ticket issued over cap (P-13) | Immediate → `DEPARTMENT_HEAD` |
| Problem report cluster (P-14) | 3 reports of the same fault in 15 min → `IT_ON_CALL` (urgent) |
| *Later:* consult clock (P-05) | 15 acknowledge → 30 physical review → 45 `DEPARTMENT_HEAD` + `CASUALTY_MO` must decide |
| *Later:* complaints (P-08) | RED 10 min, AMBER 30 min, GREEN 48 h |
| *Later:* help button (P-09) | T+0 `WARD_NURSE` → T+3 `HEAD_NURSE` + `CASUALTY_MO` → T+7 `DUTY_MS` |
| *Later:* discharge follow-up (P-15) | 6 h, 12 h, 24 h check-ins |

**Duty roles** (who an escalation goes to) are separate from **login roles** (what a user may do, Section 12). One person can hold a duty role for a shift: `TRIAGE_LEAD`, `DEPT_DUTY_INCHARGE`, `WARD_NURSE`, `HEAD_NURSE`, `CASUALTY_MO`, `DEPARTMENT_HEAD`, `DUTY_ADMIN`, `DUTY_MS` (Duty Medical Superintendent), `IT_ON_CALL`. Every timer above names its targets with these exact values.

Escalations target **duty roles**, resolved to whoever holds an active `DutySession` for that duty role and department at fire time. If nobody is on duty, escalate one level up immediately and record that the role was unfilled — an unfilled duty role is itself an accountability finding.

---

## 9. UX rules

- **One primary action per screen.** Touch targets ≥ 48 px. Works at 360 px wide and on a 1024×600 tablet.
- **Tier display:** colour band + icon + word + number, always together. RED = red band, double-chevron icon, "RED"; AMBER = amber band, single chevron, "AMBER"; GREEN = green band, circle, "GREEN". Check contrast (WCAG 2.2 AA).
- **Tap budgets** (asserted in Playwright tests):
  - Find a patient and issue a visit token: ≤ 4 interactions after scan/search
  - Complete triage for a patient with normal findings: ≤ 12 interactions; target < 60 seconds
  - Issue a reserve ticket to an eligible patient: ≤ 3 interactions
  - Update a bed status: 1 interaction
  - Decline an admission: ≤ 3 interactions (reason code + confirm)
  - Open a room: 1 scan
  - Budgets exclude the one PIN entry when a staff member takes over a shared device
- **Pre-fill everything known.** The triage card opens with age, cancer/post-op flags, active referrals and latest labs already shown. The red-flag banner is the first thing the nurse sees.
- **Public queue board:** token number, tier colour/icon, room/zone, neutral status. Fairness text in all three languages: "Priority patients are being seen first on doctors' advice." Spoken call: "Token RED 104, Room 12" in the patient's language.
- **Printed token slip (80 mm):** large token number, tier colour band, QR, room/department, the colour line to follow, helpline number, and a short note in the patient's language. No diagnosis printed.
- **Downtime forms:** every staff screen has a "Print blank form" option producing the paper equivalent with the same fields.
- **Error states** always say what to do next in plain words, and every screen has the **Report a problem** button (from M7; reserve the space from M1).
- **Performance budget:** initial JS ≤ 250 KB gzipped for staff views; board updates within 2 s on a 3G connection.

### 9.1 Design load (per hospital — confirm real figures with the pilot hospital)

| Measure | Design for |
|---|---|
| Visits per day (OPD + Emergency) | 10,000 |
| Peak registrations | 1,500 per hour (the 8–10 AM rush) |
| Reserve requests at counter opening | 100 concurrent requests for the same department in 10 seconds, with zero double-issues |
| Staff devices online | 200 |
| Public boards | 20, each updating within 2 s |
| Escalations | 50 per hour |
| API latency | p95 < 300 ms at peak |
| Single-server pilot | All of the above on one 4-core / 8 GB server with Postgres on the same machine |

k6 load tests must hit these numbers before any pilot release. If a design choice cannot meet them, raise it — do not quietly add infrastructure.

---

## 10. The Origin Case Replay — the acceptance test for M4

Build `seed/origin-case.ts` and a Playwright test `e2e/origin-case.spec.ts` that replays this synthetic timeline and asserts the outcomes. This test is the project's most important test; it must stay green forever. It follows the patient from the OPD counter to the Emergency door, because the real failures happened in both places. M4 requires parts A, B and D; part C is added to the same test when M5 and M6 land.

**Setup (synthetic):** female, 80, existing UHID, `activeCancerTreatment = true`, active SOS admission referral from Surgical Oncology, labs Na⁺ 126 and lactate 3.1 (verified, recent). Surgical Oncology OPD general pool is fully issued for the day. Use the simulated clock so timers can be tested without waiting.

**Part A — OPD counter, morning (P-02, P-13, P-03)**

| Step | Action | Must happen |
|---|---|---|
| A1 | Clerk scans/searches her UHID | Visit created, token issued, slip printable. **Record pre-tier RED** from the SOS referral, before any nurse sees her; reason shown in plain words. RED actions start: `TRIAGE_LEAD` alerted, 10-min nurse and 30-min doctor clocks running, "Send to Emergency" prompt visible |
| A2 | Clerk requests an OPD ticket; general pool is full | System offers the **reserve** with reason "active SOS referral"; ticket issued in ≤ 3 interactions; 4-hour hold created from the radiology reserve |
| A3 | A second synthetic SOS patient arrives after the reserve is used up | Ticket still issued **over cap**; audit row written; `DEPARTMENT_HEAD` alerted |
| A4 | A synthetic patient on routine chemotherapy, review not due today, no referral | Record pre-tier GREEN (not triaged); goes straight to `WAITING_CONSULT` without a nurse; reserve **not** offered; clerk sees "send to nurse if unwell" |
| A5 | Nurse taps "Send to Emergency" for the origin case | State `TRANSFERRED_TO_EMERGENCY` → `AWAITING_TRIAGE` (Emergency); tier stays RED; Emergency's queue shows her at the top |

**Part B — Emergency door (P-04)**

| Step | Action | Must happen |
|---|---|---|
| B1 | Emergency nurse opens the triage card | Age, cancer flag, SOS referral and labs pre-filled; red-flag banner already shows the SOS referral |
| B2 | Nurse enters RR 22, SpO₂ 95 on air, BP 124/78, HR 98, Alert, 37.4 °C; ticks rigidity and vomiting | NEWS2 = 4; score = 30 + 10 + 20 + 20 = **80**; overrides: SOS referral, cancer with acute abdomen; tier **RED**; reasons shown. Normal blood pressure does **not** lower anything — this is the exact failure being fixed |
| B3 | Public board | Shows her token with RED band and icon, no name |
| B4 | Someone tries to set her tier to GREEN without a reason | Rejected |
| B5 | No doctor review recorded; simulated clock moves 30 then 60 min | `CASUALTY_MO` alerted at 30 min, `DUTY_MS` at 60 min; each alert shows who acknowledged and when |

**Part C — added with later milestones**

| Step | Action | Must happen |
|---|---|---|
| C1 | (M5) Admission requested; ward declines with `NO_BED_OF_TYPE` while the bed board shows a vacant bed of that type | Decline requires reason + identity; `flaggedMismatch = true`; `DUTY_ADMIN` alerted; appears in daily report |
| C2 | (M6) Night room scheduled 21:00 not opened | Escalation fires at T+5, T+15, T+30 to the right roles; public text neutral |

**Part D — audit**

| Step | Action | Must happen |
|---|---|---|
| D1 | Read the audit log | Every step above has audit rows with actor, role and time |

The replay also doubles as **the demo**: `pnpm demo:origin` resets the database, seeds, and walks through the timeline on screen at readable speed.

---

## 11. Success metrics (M8 — computed only from the event log)

| Metric | Source | Pilot target |
|---|---|---|
| Door-to-triage time, RED | VisitEvent | < 10 min |
| SOS/continuity patients refused a same-day ticket | Ticket + VisitEvent | 0 |
| Tickets issued over cap, and reserve use by eligibility group | Ticket | Reviewed monthly to resize the reserve |
| Refusals of RED/AMBER with a recorded reason | AdmissionRequest | 100% |
| Refusals flagged as bed-board mismatches | AdmissionRequest | Reported daily |
| Rooms unstaffed > 15 min past start without a reason | RoomSession | Falling month on month |
| Counters a patient queues at per visit | VisitEvent | Halved vs. paper baseline |
| Escalations unacknowledged at final level | Escalation | Reported daily |
| Unfilled duty roles at escalation time | Escalation | Reported daily |

Metrics views are for administrators only, aggregated, never public, and never rank individual staff by name.

---

## 12. Security & privacy checklist

- Staff authentication with **login roles**: `CLERK, TRIAGE_NURSE, NURSE, DOCTOR, WARD_INCHARGE, ADMINISTRATOR, MEDICAL_SUPERINTENDENT, IT, SYSADMIN`. Authorise every endpoint by login role; deny by default. (Duty roles for escalation are a separate list — Section 8.7.)
- Patients do not log in. Public views use only the opaque `tokenCode`.
- No PII in logs, URLs, query strings, error reports, analytics or metric exports.
- Encrypt in transit (HTTPS) and at rest (database/disk). Secrets only in environment variables; `.env.example` committed, `.env` never.
- Consent captured at registration (purpose, channel, language); withdrawal supported. **Consent capture must never delay care:** if a patient is RED or the caregiver cannot respond, registration proceeds and consent is recorded as pending. The DPDP Act 2023 allows processing personal data to respond to a medical emergency; the hospital's legal or data protection officer must confirm how this applies before the pilot.
- Data retention configurable; synthetic seed resettable with one command.
- Problem reports capture screen, error and context — strip PII before storing.
- Dependency audit in CI.
- **Shared devices:** counter and triage tablets are shared. Each device is registered to a location. Staff take over a device with a personal 4–6 digit PIN (rate-limited, locked after repeated failures), not a full login. Devices lock after 2 minutes idle (configurable). Every action is recorded under the PIN holder and the device. A full password/OTP login is needed only for administrator and IT screens.

### 12.1 Pilot operations (must exist before any real pilot; document in `docs/RUNBOOK.md`)

- **Backups:** encrypted daily database backups kept off the server; a restore is tested every month and the result recorded.
- **Health:** a `/health` endpoint checking database, job worker and socket server; if it fails for 2 minutes, `IT_ON_CALL` is alerted by SMS (the alert path must not depend on the failing server).
- **Downtime:** a written switch-to-paper procedure, and how paper records are back-entered afterwards.
- **Printing:** counter and kiosk PCs run the browser in kiosk mode with silent printing configured, so a token slip prints without a dialog; setup steps in the runbook. If silent printing is not set up, the normal print dialog still works.
- **Time:** the server syncs its clock (NTP); all timers depend on it.
- **Logs:** no PII; kept for a configurable period; error spikes alert `IT_ON_CALL`.

---

## 13. How you work (every task)

1. **Locate it:** name the milestone, P-ID and persona. If the task is not in scope (Section 5), say so and stop.
2. **Read first:** this file, the relevant blueprint section, `docs/DECISIONS.md`, `docs/CLINICAL_RULES.md`, and the existing code you will touch.
3. **Pass the constraint gate** (Section 4.1). If any answer is "no", redesign before coding.
4. **Rules before UI:** clinical, quota and timer logic goes in `packages/rules` with tests written first — every threshold edge, every override, every tier boundary.
5. **Build the thinnest vertical slice** that a persona can use end-to-end.
6. **Verify:** `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e` all pass; tap budgets hold; origin case replay stays green.
7. **Record:** decisions in `docs/DECISIONS.md`; clinical rule changes in `docs/CLINICAL_RULES.md` with "approved by: (pending)".
8. **Report honestly:** what was done, what was not, what was not verified, and any question for the owner. Never claim a test passed that you did not run.

### 13.1 Stop and ask the owner when

- A clinical threshold, weight, timer or eligibility rule is missing, ambiguous, or seems unsafe
- A hospital policy question appears (SLA times, reserve percentage, who gets alerted)
- You want to add a dependency, a new service, or change a decision in Section 6
- Anything would touch real patient data or a real external system
- A request conflicts with a principle in Section 4

**Never invent clinical rules to fill a gap.** Write the gap down and ask.

### 13.2 Definition of Done

- Lint, typecheck, unit, API and end-to-end tests pass in CI
- Rules package coverage 100% of lines and branches
- Origin case replay green
- Tap budgets met
- Works offline or has the documented paper fallback
- Translations present for Odia, Hindi and English (machine drafts marked `needs-review`)
- Audit rows written for every state change
- No PII on public endpoints, logs or prints beyond what Section 9 allows
- Docs updated (DECISIONS, CLINICAL_RULES, RUNBOOK as relevant)

### 13.3 Git

- Branch per milestone task; never commit straight to `main`
- Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`)
- Small, focused commits and PRs (aim < 300 lines changed)
- Commits are authored by the project owner; do not add AI co-author trailers or AI-named files
- Never commit `.env`, real data, `node_modules`, build output or large binaries

---

## 14. Open decisions (owner to confirm; until then use the defaults shown)

| Decision | Default until confirmed |
|---|---|
| Pilot department | Surgical Oncology OPD + its emergency referrals |
| Reserve percentage | 20% per department |
| Radiology hold duration | 4 hours |
| Reserve release time | 90 min before close |
| Lab freshness for scoring | Na⁺ 72 h, lactate 24 h |
| Languages at launch | Odia, Hindi, English |
| Hosting for pilot | Hospital on-premise or India-region cloud |
| Clinical advisor | Not yet named — required before `CLINICAL_SIGNOFF=true` |
| Continuity share of the reserve | At most 50% |
| Single NEWS2 parameter of 3 | RED (open clinical question, Section 8.3) |
| Audio for spoken queue calls | Pre-recorded number and phrase clips in Odia, Hindi, English — a native speaker must record or approve them |
| Team size | Solo developer + AI agent — keep scope to M1–M4 first |
| Design load figures (Section 9.1) | 10,000 visits/day — replace with the pilot hospital's real numbers |
| RED / AMBER doctor-review clocks | RED 30 min, AMBER 120 min |
| "Any objective sign → at least AMBER" floor | AMBER (advisor may want rigidity alone to be RED) |
| Regulatory status | Unknown — check whether the triage decision support counts as medical device software under Indian (CDSCO) rules before any pilot |
| Ethics approval | Required — the hospital's Institutional Ethics Committee must approve the pilot and the collection of metrics |
| Hospital agreement | Required — a signed pilot agreement (scope, data handling, who owns the data) before any real patient data |

---

## 15. The one-sentence test

Before you finish any task, ask: **"If the origin case walked in tomorrow, would this change have made her wait less, be seen sooner, or be refused by someone who had to give a reason?"** If the answer is no, and the work was not foundations or safety, question whether it should be built now.
