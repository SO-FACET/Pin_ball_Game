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
