# Clinical rules — human-readable copy

> **Status: DRAFT — not validated — synthetic data only — not for clinical use.**
> Source of truth: `packages/rules/config/ruleset.v1.json` (version `1.0.0-draft`). Keep this file in step with it.
> `CLINICAL_SIGNOFF=false` until a named clinical advisor signs every rule below.

| Rule                    | Approved by                               |
| ----------------------- | ----------------------------------------- |
| Every rule in this file | (pending) — no clinical advisor named yet |

## 1. NEWS2 (RCP 2017) — `news2()`

| Parameter                                            | 3      | 2      | 1         | 0                     | 1           | 2           | 3                      |
| ---------------------------------------------------- | ------ | ------ | --------- | --------------------- | ----------- | ----------- | ---------------------- |
| Respiration rate (/min)                              | ≤ 8    |        | 9–11      | 12–20                 |             | 21–24       | ≥ 25                   |
| SpO₂ Scale 1 (%)                                     | ≤ 91   | 92–93  | 94–95     | ≥ 96                  |             |             |                        |
| SpO₂ Scale 2 (%) (clinician-marked hypercapnic only) | ≤ 83   | 84–85  | 86–87     | 88–92, or ≥ 93 on air | 93–94 on O₂ | 95–96 on O₂ | ≥ 97 on O₂             |
| Air or oxygen                                        |        | Oxygen |           | Air                   |             |             |                        |
| Systolic BP (mmHg)                                   | ≤ 90   | 91–100 | 101–110   | 111–219               |             |             | ≥ 220                  |
| Pulse (/min)                                         | ≤ 40   |        | 41–50     | 51–90                 | 91–110      | 111–130     | ≥ 131                  |
| Consciousness                                        |        |        |           | Alert                 |             |             | New confusion, V, P, U |
| Temperature (°C)                                     | ≤ 35.0 |        | 35.1–36.0 | 36.1–38.0             | 38.1–39.0   | ≥ 39.1      |                        |

Outputs: `total` (0–20) and `anySingle3`. Every band edge has a unit test.

## 2. Priority score (0–100) — `priorityScore()`

| Component                | Rule                                                                                       | Points |
| ------------------------ | ------------------------------------------------------------------------------------------ | ------ |
| Context (max 30)         | Age ≥ 75 → 10; 65–74 → 5                                                                   | max 10 |
|                          | Active cancer treatment, or post-op within 30 days, or organ failure                       | 10     |
|                          | Active intra-hospital SOS/admission referral                                               | 10     |
| Vitals (max 30)          | NEWS2 ≥ 7 → 30; 5–6 → 20; 1–4 → 10; 0 → 0                                                  | max 30 |
| Labs (max 20)            | Na⁺ < 130 (latest verified, ≤ 72 h)                                                        | 10     |
|                          | Lactate > 2.0 (latest verified, ≤ 24 h)                                                    | 10     |
| Objective signs (max 20) | Rigidity/distension, persistent vomiting, altered mental status, active bleeding — 10 each | max 20 |

Verified lab = from the lab system (LIS), or typed by staff (MANUAL), or read from a photo and confirmed by a named staff member (PHOTO_VERIFIED with `verifiedBy`).

## 3. Red-flag overrides (any one → RED) — `overrides()`

Active SOS/admission referral · active cancer treatment **and** (rigidity/distension **or** persistent vomiting) · Na⁺ < 125 · lactate > 4.0 · NEWS2 ≥ 7 · any single NEWS2 parameter scoring 3.

## 4. Tiers — `assess()` (first match wins)

| Tier  | Rule                                                                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| RED   | Any override, or score ≥ 70                                                                                                    |
| AMBER | Score 40–69, or NEWS2 5–6, or any objective sign, or self-reported pain ≥ 7 with no objective findings (10-minute nurse check) |
| GREEN | Everything else                                                                                                                |

Recompute may raise the tier, never lower it (`recomputeTier`). Lowering needs a TRIAGE_NURSE, NURSE or DOCTOR and a non-empty reason (`validateTierLowering`).

## 5. Record pre-tier at registration — `recordPreTier()`

Runs the same rules on record data only (age, cancer/post-op/organ-failure flags, active referral, recent verified labs). Emergency: everyone goes to the nurse. OPD: RED from the record, record score ≥ 40, clerk "looks unwell" or caregiver "very unwell" → `AWAITING_TRIAGE`; otherwise `WAITING_CONSULT` as GREEN (not triaged).

## 6. Reserve eligibility and quota — `reserveEligibility()`, `decideTicket()`

SOS referral or RED today → AMBER today → continuity patient (cancer treatment or post-op) with a doctor-ordered review today. Continuity ≤ 50 % of the reserve. SOS/RED are never refused: issued over cap. Reserve 20 % of daily capacity, released 90 min before close; radiology hold 4 h.

## 7. Timers (all draft) — `ruleset.v1.json → timers`

| Timer                                           | Steps                                                       |
| ----------------------------------------------- | ----------------------------------------------------------- |
| RED arrival alert                               | 0 min → TRIAGE_LEAD                                         |
| RED nurse assessment                            | 10 min → TRIAGE_LEAD                                        |
| RED doctor review (OPD)                         | 30 → DEPT_DUTY_INCHARGE, 60 → DUTY_MS                       |
| RED doctor review (Emergency)                   | 30 → CASUALTY_MO, 60 → DUTY_MS                              |
| AMBER doctor review                             | 120 → DEPT_DUTY_INCHARGE                                    |
| Pain nurse check                                | 10 → TRIAGE_LEAD                                            |
| Room not opened                                 | 5 → scheduled doctor, 15 → DEPT_DUTY_INCHARGE, 30 → DUTY_MS |
| Bed refusal / ticket over cap / problem cluster | 0 → DUTY_ADMIN / DEPARTMENT_HEAD / IT_ON_CALL               |

Unfilled duty role at fire time → next level fires immediately; after the last level → DUTY_MS; the unfilled role is recorded.

## 8. Triage card behaviour (M2) — `triageOutcome()`, `planTimerChange()`

- A nurse or doctor assessment computes NEWS2, score, overrides and tier as in sections 1–4. The visit's tier becomes the higher of its current tier and the computed one; if the computed tier is lower, the visit keeps its tier and shows "kept until a nurse or doctor lowers it".
- The visit's priority score becomes the higher of its current score and the new one.
- Clocks: a nurse assessment stops the RED nurse clocks; the doctor-review clock follows the tier (RED → 30/60 min, AMBER → 120 min) and is never restarted by a re-assessment; pain-only AMBER without nurse verification starts the 10-minute pain check.
- Send to Emergency keeps the tier; Emergency's RED clocks (arrival alert, 10-min nurse, 30-min CASUALTY_MO, 60-min DUTY_MS) start from the transfer.

## Open clinical questions (for the clinical advisor)

1. **Single NEWS2 parameter of 3 → RED.** NEWS2 itself calls this low–medium risk. Kept RED (cautious); may over-triage chronic hypoxia.
2. **Any objective sign → at least AMBER.** The advisor may want rigidity alone to be RED.
3. **Lab freshness** (Na⁺ 72 h, lactate 24 h) is draft. _Interpretation to confirm:_ the Na⁺ < 125 and lactate > 4.0 **overrides** use the same freshness windows as scoring.
4. **Record pre-tier AMBER.** _Interpretation to confirm:_ the general tier table is applied to record-only data, so a record score of 40–50 gives **AMBER** (source RECORD) while the patient waits for the nurse. The spec only says such patients go to the nurse. Record data alone can't reach 70 (maximum 50).
5. **Pain-only AMBER.** _Interpretation:_ applies when pain ≥ 7, no objective sign is ticked, and nothing else makes the patient AMBER or RED. Pain a nurse has verified stays AMBER, without the 10-minute check.
6. **Decimal temperatures** use continuous bands: > 35.0 to ≤ 36.0 scores 1 (so 35.05 → 1).
7. **Age** comes from year of birth only (calendar-year difference). It can overstate age by under a year: cautious, but it moves the 65 and 75 cut-offs by up to a year.
8. **Cancer with acute abdomen** counts only active cancer treatment, not post-op status, as written in Section 8.3.
9. **Every timer value** (Section 8.7) needs owner sign-off before a pilot.
10. **RED patients in OPD wait for the nurse before a doctor can take them.** The visit state machine (MASTER_PROMPT Section 7) only reaches IN_CONSULT through TRIAGED → WAITING_CONSULT, so a doctor cannot start a consult with a RED patient still awaiting triage. Should a doctor be allowed to take a RED patient straight in? (Workflow question for the owner and advisor.)
11. **RED doctor clock after Send to Emergency** restarts from the transfer (Section 10 B5 counts 30/60 minutes in Emergency). Should the time already spent in OPD count towards it?
12. **Raising a tier by hand needs no reason**; lowering does. Should raising also need a reason for the record?
13. **Pain check end.** The 10-minute pain check stops when a later assessment marks the pain as nurse-verified. Is that the intended "nurse check"?
14. **Priority score never falls automatically** (D-039). Should a clearly better reading move a patient down within their tier?
