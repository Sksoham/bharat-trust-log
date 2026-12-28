# Bharat Trust Log V5 - Final Competition Edition — INCURSION 2027 · GW-4 Glass Wall

**INCURSION 2027 / GW-4 Glass Wall**. Confirm your team details before submission.

A competition prototype demonstrating citizen-held cryptographic evidence for synthetic public records. The log commits to record bytes without exposing their content in its public event feed. Citizens can verify receipts even without a network or an AI model. This is a demonstration, not a real government service.

## Run V5 locally

1. Extract this project into its own folder. V1–V4 and their existing data stay separate.
2. Install Node.js 24 or newer from https://nodejs.org/ (already installed on the development laptop).
3. Double-click **start.bat** on Windows, or run `npm start` from this folder.
4. Open **http://localhost:3004** in a current Chrome or Edge browser.

No npm dependency installation is required for local SQLite mode. Cloud mode installs the pinned pg package. Windows start.bat seeds three fictional certificates, one correction and one revocation on an empty database. Set BTL_SEED=1 before npm start to reproduce those fixtures on another OS. Stop with Ctrl+C. The local port is 3004, leaving V1 on 3000, V2 on 3001, V3 on 3002 and V4 on 3003 untouched.

The V5 data directory is created on first run. Its private keys and databases must never be committed to Git or included in a submission ZIP.

## V4 spatial competition interface

- Dimensional dashboard: animated CSS 3D trust core, signed checkpoint metrics and issuer/citizen/monitor roles.
- Merkle explorer: actual tree hashes and nodes projected into a rotatable, zoomable perspective view. Drag to rotate, click nodes to inspect the full hash, use arrow keys on the focused canvas, zoom and reset. Switch to 2D tree for a fully keyboard-operable diagram. The same deterministic verification and actual proof power both visualizations.
- The controlled signed-fork simulation displays two extruded stacks with the exact checkpoint size and root prefixes. This is an explanatory visualization of real signed observations, not another cryptographic check.
- Reduced-motion preference disables dashboard animation. No external 3D libraries, images, fonts or network requests are required.

## V3 competition features retained

- A seven-scenario attack lab compares the original and modified evidence, and exports complete scenario evidence. Tests cover original receipt, modified income, changed signature, corrupted proof, changed checkpoint, historical/revoked state and a controlled split view. The lab does not alter the committed history.
- Download a one-page PDF certificate with a vector QR locator and embedded original JSON proof. The PDF display is not digitally signed; compare the certificate fields with verified evidence. PDF field export currently supports Latin-script text and the proof JSON retains full Unicode.
- Current record status is independently checked against the latest signed bundle in the server view when original evidence passes. It cannot guarantee global freshness.
- Independent monitor agent polls an HTTP(S) log with trusted public keys, retains the previous signed checkpoint in its own file, checks monotonic growth and exports conflicts. Import two monitor JSON files in Monitor Console to verify the signatures and compare roots.

## Three role-specific interfaces

- **Issuer:** /issuer — command centre, issue synthetic income certificates, preview data, correct and revoke records, inspect the event lifecycle.
- **Citizen:** /citizen — online and portable proof verification, controlled tamper demo, exact record comparison, version-specific QR locator, latest known online status and multilingual evidence explanations. QR links identify a record version; a receipt is needed for offline verification.
- **Monitor:** /monitor — capture and compare independently retained checkpoint views, detect a controlled signed fork, export conflict evidence, prove append-only growth and inspect the real interactive Merkle tree.
- **Merkle explorer:** select a specific committed leaf, click nodes to reveal complete SHA-256 hashes, trace the path to the root and inspect the compact inclusion proof. Very large subtrees are visually collapsed; the full proof remains available.

Role navigation is a development/demo interface separation, not a government identity system. Public demo mutations are protected by a presenter code; local mode is deliberately single-user.

## 5-minute judge demonstration

1. Open the issuer command centre and show the separate issuer/citizen/monitor workspaces and seeded synthetic records.
2. Issue a synthetic certificate using Fill demo data or enter a fictional identity. The issuer signs the nonce-backed commitment using Ed25519; the log transaction appends an event and its signed checkpoint.
3. Citizen verifier shows four deterministic checks: issuer signature, document match, log checkpoint and Merkle inclusion. Download the PDF and original JSON evidence, QR, exact record bytes and trusted public keys. Show that the QR points to the specific record version (not a claim of legal validity).
4. Open the Security attack lab to run all seven cases. Then click Simulate tamper: document match fails while the intact signature, checkpoint and inclusion proof still pass. Restore the original to verify all four checks.
5. Download the standalone offline verifier and open the saved HTML file locally. Upload the downloaded proof bundle. No HTTP request is needed. For a historical version, distinguish its integrity from current status.
6. Open Record lifecycle, append a legitimate correction and show both versions intact; optionally append a revocation. A revoked signed event can still be cryptographically verified, but its action must be shown as revoked.
7. Monitor console: capture both matching signed checkpoints; verify append-only growth from an earlier size. Generate a controlled fork, compare two valid signatures on the same log identity and size with different roots, export and independently verify the conflict evidence.
8. Open Merkle explorer. Select a leaf, walk the highlighted path and inspect its full root and sibling hashes. Explain why a compact proof is enough.
9. Select English, Hindi or Marathi in the verifier and explain the result. Gemini, when enabled, receives only code-generated check IDs and pass/fail results. The four checks remain the source of truth.

## Gemini integration

The optional integration uses the Google Gemini REST API with a configurable model (default gemini-3.8-flash). It sends only the deterministic verdict, check IDs, names, boolean outcomes and verification scope; no record, nonce, signature, private key, or original certificate data. A local multilingual explanation is always available. Model output does not change cryptographic verification.

On Windows, open PowerShell in the V5 folder and run:

```powershell
.\start-gemini.ps1
```

Enter your private Google AI Studio key at the hidden prompt. The script keeps it in the process environment, not in a file. If PowerShell execution policy prevents the script, use your approved local environment configuration instead.

Alternatively, configure the GEMINI_API_KEY environment variable through your own secure local secret mechanism and start the server. Optional GEMINI_MODEL overrides the model ID. Without a key, the app labels the explanation as local. A failed API request also falls back. Public-demo Gemini requests require presenter authorization and are rate-limited.

The request construction and fallback were tested with a mocked provider response. Live key and internet access are needed for a real Gemini demonstration.

## Offline verifier and independent monitors

Download the HTML verifier from the UI, the receipt JSON and trusted public keys. With the server stopped, open the HTML and upload the bundle. Alternatively:

```sh
node cli.mjs bundle btl-proof-v1.json trusted-keys.json
node cli.mjs bundle btl-proof-v1.json trusted-keys.json btl-record.json
node cli.mjs conflict btl-conflict-evidence.json trusted-keys.json
```

Get trusted public keys through a trusted channel rather than accepting them from an untrusted receipt. The offline verifier checks the saved checkpoint only; it cannot discover subsequent revocations without later signed evidence.

Two truly separate command-line observers can capture checkpoints into separate local files on different machines or terminals. They check the pinned log signature, retained root and compact consistency proof before accepting growth:

```sh
node monitor-cli.mjs capture http://localhost:3004 trusted-keys.json monitor-a.json
node monitor-cli.mjs capture http://localhost:3004 trusted-keys.json monitor-b.json
node monitor-cli.mjs compare monitor-a.json monitor-b.json trusted-keys.json conflict.json
```

If a later capture sees a rollback, invalid consistency proof, invalid signature or same-size equivocation, it rejects the new checkpoint. Equivocation produces a portable conflict JSON. The in-app Monitor A/B visual simulation still runs in one Node process with separate SQLite stores; the standalone CLI supports independently operated observers.

### Continuous independent monitors (V3)
Run these in **separate terminals or hosts** with separately retained files and a securely obtained copy of the same trusted keys:

```sh
node monitor-agent.mjs http://localhost:3004 trusted-keys.json monitor-a.json --interval=15
node monitor-agent.mjs http://localhost:3004 trusted-keys.json monitor-b.json --interval=15
```

For one capture, pass `--once`. The agent writes an accepted observation file, a status file, and a conflict evidence file if the same-size root changes. Import the observation JSON files into the Monitor Console. For actual independent cloud monitoring, deploy one agent per separately administered host with durable storage and the public HTTPS URL, not localhost. A controlled fork demo is not proof of monitoring production replicas.

## V5 cloud-ready enhancements

- An optional PostgreSQL state snapshot preserves the synthetic log, issuer/log signing key pairs, signed checkpoints, record history, and in-app monitor observations across ephemeral web-service restarts.
- The server validates all restored commitments, signatures, and roots before accepting traffic. Mutating requests serialize and persist before success. Database failure or concurrent writer conflict fails closed until restart.
- Two read-only monitor web services can operate independently of the issuer process, poll the public log and pin public trust keys without access to the issuer database or signing keys.

## Free cloud deployment (synthetic public demo only)

**Do not enable a paid plan or billing.** Free Render PostgreSQL expires after 30 days; free web services may sleep after idle periods. This setup is suitable for a short hackathon demo, not a permanent production service. The local V5 is a fallback. Only synthetic data may be used.

1. Create a **private** GitHub repository containing the files in this package, excluding data/, node_modules/, private signing keys, environment files and any credentials.
2. On https://dashboard.render.com/ create a Blueprint from that repository, path render.yaml. Check the preview explicitly selects **Free** for both the web service and database. If free Postgres is unavailable or a charge is required, stop and use the local demo until another free option is arranged.
3. Apply the Blueprint. It sets BTL_PUBLIC=1, BTL_SEED=1, a generated random BTL_DEMO_TOKEN and a private DATABASE_URL. The Postgres database blocks external connection access. Render supplies RENDER_EXTERNAL_URL.
4. Open the assigned HTTPS URL and its /api/health. Expect version 5.0.0 and storage postgres-snapshot. Save the issuer's trusted public keys through the UI and record a synthetic certificate's QR and JSON receipt. Restart the web service once; verify the same QR, receipt, keys and committed event count survive. Do not delete the database.
5. In Render's environment dashboard optionally add GEMINI_API_KEY as a secret (not in GitHub or chat). Check your Google AI Studio project has free-tier model quota with billing disabled. Show a genuine Gemini explanation label only after the provider succeeds.
6. Keep BTL_DEMO_TOKEN private. Enter it using Unlock presenter access if you want to demonstrate issuance, correction, revocation or a controlled fork. Judges can browse and independently verify in visitor mode. Never publish the code.
7. Scan a certificate QR from a separate phone on mobile data or Wi-Fi. Confirm it opens the same public HTTPS certificate, not localhost, and verifies four deterministic checks. Test the standalone offline verifier with downloaded evidence.

### Two remote monitors

After the log works, create a second Render Blueprint with path render-monitors.yaml or two free Docker web services using command node monitor-service.mjs. Set BTL_LOG_URL to the verified HTTPS origin and BTL_MONITOR_KEYS_JSON to the exact downloaded **public** trusted keys JSON (not private keys). Use BTL_MONITOR_NAME=A or B. The two services must be free. They expose /, /api/health, /api/status, /api/observation and /download; import their downloaded observation JSON files into the Monitor Console. These are distinct processes, not independently governed institutions. Free web services may sleep or lose local observations on restart; use separate durable and independently operated hosts for real monitoring. Stay within any free account-wide runtime limits.

### Cloud acceptance checklist (not yet live-tested)

- Correct public origin and valid HTTPS; four verification checks and cross-device QR.
- Persistent keys, record IDs, evidence and history after restart; monitor observations remain pinned.
- Cloud visitor cannot issue or revoke; private presenter code can unlock and modify synthetic records.
- Both independently deployed observer URLs reach the same signed log checkpoint and download accepted JSON.
- Gemini returns a successful explanation via the free key without receiving private record values; no billing enabled.
- For cold-start resilience, open the demo before presentation and retain local V5, original receipts and an offline verifier.

Official references:
- https://render.com/docs/free
- https://render.com/docs/infrastructure-as-code
- https://render.com/docs/configure-environment-variables
- https://ai.google.dev/gemini-api/docs/api-key

The included Railway configuration is an alternative but no paid plan is authorized. PostgreSQL snapshot storage is a prototype durability measure: each mutation copies the synthetic dataset, not a scalable production append-only database design. Signing keys are stored within the private database snapshot, not an HSM. The cloud restore and failure behavior were tested locally with a mock PostgreSQL query interface; a real provider deployment is still required.
## Architecture

- Node.js 24 + SQLite transactional stores; cloud mode additionally uses pg and PostgreSQL snapshots.
- Distinct Ed25519 issuer/log keys; canonical UTF-8 record bytes with random 256-bit nonce; SHA-256 domain-separated commitments.
- Public event feed has event IDs, version, action, timestamp, commitment and signatures. Private record bytes/nonce live in a separate table. The issuer dashboard and synthetic demo API intentionally expose demo records for verification; never expose real citizen data.
- Merkle inclusion and consistency proofs use compact logarithmic paths. The prototype recomputes tree hashes rather than storing a Merkle frontier.
- QR Model 2 version 6-L locator encoder; tested with independently reconstructed byte payload and Reed-Solomon syndromes. A standard phone scanner still needs a live scan check. Local QR URLs point to your own laptop (not to another phone's localhost); deployed HTTPS URLs work cross-device.
- Public demo viewer mode protects signing, correction, revocation, monitor capture and fork generation with a secret presenter code. This is not production authentication or complete adversarial protection.
- No claim of real-world validity, current legal status, truth of the original data or global non-equivocation. Global inconsistency is detected when different signed observations are compared.

## Test and run

```sh
npm test
npm run benchmark
```

See VALIDATION.txt for the measured local tests and scale benchmarks. Tree benchmarks test synthetic leaves, not complete database issuance throughput.

## Key files

- server.mjs — routes, public mode, QR, health checks and Gemini
- crypto.mjs — deterministic verification and Merkle algorithms
- store.mjs — signed append-only SQLite events and monitor stores
- qr.mjs — local QR encoding with no external QR API
- merkle-view.mjs — real interactive tree view and inclusion proof
- monitor-cli.mjs — independent checkpoint observer
- cli.mjs and public/offline.html — portable independent verification
- public/index.html, app.js, style.css — role-specific responsive spatial interface
- Dockerfile, render.yaml, railway.json — deployment configuration
- test/ — backend, cryptographic, offline Web Crypto and mock frontend rendering tests

This V5 builds on the working V4 design. It intentionally stays on the Node.js stack rather than changing to FastAPI / React at the deadline. Full production identity, real government integration and independently administered always-on monitoring remain outside the competition prototype.
