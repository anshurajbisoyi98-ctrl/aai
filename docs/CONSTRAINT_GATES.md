# Constraint gates (MASTER_PROMPT Section 4.1)

Answered before each feature was built. A "no" means redesign before coding.

## M1 — Visit token (P-02, P-13 groundwork)

| Gate       | Answer                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem    | P-02 (one identifier for the whole visit; no re-queuing). Persona: registration clerk; the printed slip serves the rural caregiver.                                 |
| Offline    | Paper: token number from the counter's own block written on the OPD card, plus the printed counter log; back-entered later (RUNBOOK §9).                            |
| No-read    | The slip is the interface: big number, colour band + icon + word, QR, a short note in the patient's language. Staff read it aloud.                                  |
| No-phone   | Yes: the printed slip is enough.                                                                                                                                    |
| Staff time | 4 interactions after search (select, consent, issue, print); asserted in Playwright.                                                                                |
| Gaming     | The clerk never sets a tier; "looks unwell" only sends to the nurse. Same-day re-registration returns the same token, so nobody gains a place by registering twice. |
| Safety     | If the screen fails, paper continues; record pre-tier RED starts its clocks at registration, so a missed RED surfaces by escalation.                                |
| Privacy    | The slip and QR carry no name or diagnosis (the QR is an opaque code). Queue lists show token numbers. Audit rows carry no names.                                   |

## M2 — Red-flag triage (P-03, P-04, P-11 basic)

| Gate       | Answer                                                                                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem    | P-04 (red flags missed at triage), P-03 (no clocks on the waiting hall), P-11 (no visible queue). Personas: triage nurse; caregiver reading the board.                                                                                                        |
| Offline    | Printed downtime triage form with the same fields and the NEWS2 chart (any red flag or NEWS2 ≥ 7 → RED, tell the triage lead); entered on screen when back. The board keeps its last update and says it is offline.                                           |
| No-read    | The board shows tier as colour + icon + word + number; status words are short; fairness text in Odia, Hindi and English. Spoken calls need native-speaker recordings (deferred, D-044).                                                                       |
| No-phone   | Yes: the slip's token number is what the board shows.                                                                                                                                                                                                         |
| Staff time | Normal-findings triage: 7 interactions (open card, five readings, save) against a budget of 12, asserted in Playwright. Record, referral and labs are pre-filled. Send to Emergency is one tap.                                                               |
| Gaming     | Self-reported pain can raise priority but never lowers it, and pain-only AMBER gets a nurse re-check. Tiers come from the rules or a named nurse/doctor; nobody at the board can change anything.                                                             |
| Safety     | Tier never falls automatically; lowering needs a nurse/doctor and a reason. Clocks escalate to named duty roles; an unfilled role escalates up. If the rules engine is wrong it can only over-triage (draft rules, open questions listed).                    |
| Privacy    | The public board returns token, tier, department and status only, checked against a strict schema per row. The triage card (name, record) is staff-only and needs a clinical role. Vitals are stored in TriageAssessment; audit rows carry scores, not names. |
