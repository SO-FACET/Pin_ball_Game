# WhatsApp outage score recovery — 5 December 2026

This change adds recovery after normal phone verification. It does not send OTPs, change provider configuration, recover unverified scores, or run a bulk production adjustment during deployment.

## Reviewed incident

Window: 15:30:00–17:21:07 UTC (21:00:00–22:51:07 IST). This is the audited window, not a claim that no failures occurred outside it. Eligibility uses the server's game completion timestamp.

The private incident review contains 13 phone numbers: two currently have credited verified scores; 11 have failed OTP registrations without a proven game-to-phone link. Never commit that private report, phone numbers, browser cookies or production snapshots.

## Recovery path

1. A returning player signs in using normal OTP verification and completes their profile if required.
2. Account details expose `recoveryAvailable` only for retained verified outage runs belonging to the current browser or a browser already linked to that verified customer.
3. The account page offers **Recover my outage score**. POST `/api/account/recover-outage` accepts no score, phone or customer selection from the caller.
4. The handler requires a current customer-scoped OTP session, selects server-verified evidence, and reuses the existing serialized best-score recovery ledger and stable credit idempotency keys.
5. Existing higher credits remain unchanged. Permission failures and ambiguous award failures retain normal retry/session behaviour; they never become successful credits locally.

## All 13 numbers must be reviewed, not blindly credited

Use the private `phone-recovery-review.csv` from the incident audit as the support checklist. It is outside Git. Two rows were already credited at audit time and require no additional award unless fresh reconciliation establishes a difference.

For the remaining 11, ask the player to return using the original browser and verify their phone. This can establish both browser ownership and phone ownership while a retained verified outage run exists. A fresh verified account alone cannot identify an unrelated guest browser.

Lost cookies/device: leave the case pending. Obtain specific run evidence and approve a separate support recovery plan using the existing restricted recovery workflow. Never select a game solely by nearby time, score claimed by a user, or a failed OTP number. Unverified/pending runs must pass replay verification before becoming eligible. Deleted games or runs without completion timestamps are not inferred from a screenshot.

If a retained game contradicts its player's verified-best metadata, the existing recovery guard refuses automatic credit; inspect and reconcile it rather than bypassing the guard.

## Review and rollout

This PR is for review only. Do not merge/deploy automatically. Before production: test with fixtures, inspect the account bundle, and use a consenting test account on staging with seeded synthetic outage evidence. Confirm foreign-account denial, expired sessions, duplicate/concurrent clicks, provider timeout followed by retry, and no changes to auth/OTP limits. Confirm backend transactions against local credited units before approving any manual production award.

## Unlinked cases (follow-up branch)

The account page now offers **Missing a score from 5 December?** after OTP sign-in. This covers the eleven private-audit rows without a proven link; it is not a hardcoded phone allowlist. No raw phone numbers are committed. Users without retained browser evidence can contact the existing support address and submit their support reference and optional game ID using POST `/api/account/outage-claim`.

The endpoint derives the customer from the live verified session. It does not accept a phone, customer ID, score or balance from the request. It persists one incident claim per customer in the existing durable player store, so it survives restart and deduplicates across browsers. The response/account view exposes only that customer's case ID, status and creation time; submitted references and other customers' claims are not public. A submitted case proves phone ownership, not ownership of a guest run.

### Independent operations review — not automatic credit

1. Locate the case in a private current snapshot. Compare the private 13-number incident review, the verified customer identity and independent support evidence. Never use the last four digits alone to identify someone.
2. Establish the specific guest run independently. A user-supplied game ID, screenshot, claimed score or nearby timestamp by itself is not sufficient ownership proof. A lost-session case with no adequate evidence stays pending.
3. Create a private evidence JSON with `claimId`, independently confirmed `gameId`, `reviewer`, `evidenceReference`, and approved public `displayName`. Do not put phone numbers, OTPs, cookies, passwords, tokens or signed URLs in these files or Git.
4. Run `node scripts/prepare-outage-claim.mjs private-snapshot.json reviewed-evidence.json private-proposal.json`. The tool writes a new mode-0600 file. It refuses unverified/out-of-window/missing runs, conflicting account ownership, and pending local credits. It only prepares a proposal: it cannot validate that the human's evidence reference is truthful, approve a case, mutate a live game, or award coins.
5. Have a second reviewer confirm ownership, central transaction reconciliation, the exact verified score and the maximum additional credit. Re-read live ownership before proceeding. Already-covered scores need no additional award.
6. Only after explicit approval, use the pre-existing restricted support recovery process with the proposal's `plan` entry. Process one approved run at a time, checking that the same guest run has not been used for another customer. Keep the case, evidence, approval, result and central transaction ID in the private support audit. This PR does not automate approval, case closure or score-to-phone reassignment; these remain support actions and must not be inferred from a mere submitted request.

Verification should include: fresh/expired OTP sessions; forged score/customer fields; foreign case access; duplicate requests; persistence after restart; unverified and foreign-owned run rejection; no reward calls on case creation; private-file permissions and an existing output file refusing overwrite. No test OTPs to real customers and no production changes have been performed for this follow-up.
