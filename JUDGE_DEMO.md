# Five-minute judge walkthrough

**Problem:** A database can be silently changed, and a citizen should not have to trust an issuer's interface alone.
**Solution:** Citizen-held evidence, signed event commitments, Merkle inclusion and independently compared checkpoints.

1. Open the issuer dashboard. Show the seeded 3 identities / 5 events: issuance, correction and revocation.
2. Issue a fictional income certificate or use a seeded one. Download its PDF and JSON proof.
3. Scan the version-specific QR (use the public HTTPS URL after deployment). Verify four checks; explain that the PDF display is not the signed object.
4. Attack lab: altered income (only document match fails), forged signature, corrupted Merkle proof, modified checkpoint.
5. Historical / revoked case: signed old receipt still verifies, yet a newer revoked event appears. Integrity is not current status.
6. Dishonest log fork: two genuine signatures, same log identity and size, different Merkle roots. Export conflict proof. Stress that the alternative root is a controlled simulation.
7. Open the Merkle explorer and offline verifier; explain the path and local keys.
8. Show multilingual explanation; Gemini is explanatory only, never the source of a cryptographic verdict.

**Limitations to state honestly:** All identities are synthetic. The log is tamper-evident, not impossible to tamper with. Global fork detection requires independent observers comparing their views. QR is a locator, not evidence by itself. A signed record does not prove truth or government/legal validity. Live Gemini and externally deployed independent agents must be tested before claiming they are operational.

**Submission readiness:** reliable HTTPS demo, persisted demo keys, README, short video, source archive excluding secrets, screenshots, test results and confirmed team details.

## 60-second fail-safe

If cloud cold starts or connectivity problems occur, use the local V5 at http://localhost:3004 with the same synthetic demo flow. Open the standalone offline verifier using a saved proof and trusted keys. Never present the local QR as cross-device proof.

## Evidence to collect before submission

- Public demo link, health result and short walkthrough recording (only after verified deployment).
- QR scan on a real phone, all four green checks, one controlled tamper rejection.
- Before/after cloud restart receipts and identical signed roots, signed fork conflict file and both remote observations.
- Actual Gemini response label or explicit local fallback. Do not present simulated provider output as live AI.
- Source archive, test report and exact team details. Keep all credentials and generated keys out of the ZIP.