# SmartLend AI backend · MongoDB workspace

This standalone Express service preserves the React/Vite interface. Without an API URL the preview stays in demo mode. In connected mode, sign-in, loans, decisions, simulated repayments, and customer care use MongoDB.

## Architecture and rollout

`src/App.tsx` owns the existing hash navigation, forms, dashboard components and in-memory demo state. Phase 1 adds `backend/` with an Express app, route/controller modules, Zod validators, authentication and authorization middleware, and Mongoose models. Express verifies access before dispatching requests; MongoDB is the source of truth for identity, ownership and application decisions.

Connected mode uses server-issued roles, keeps short-lived tokens in memory, and never substitutes synthetic loans for a failed API request. No trained model, on-chain contracts, actual money movement, or Pinata storage is connected. Blockchain and IPFS screens remain isolated demonstrations.

## Run locally or against MongoDB Atlas

Requires Node.js 22+, pnpm and MongoDB. For Atlas, create a demo database and a least-privilege database user for it; restrict network access to the API environment.

```sh
cd backend
pnpm install --frozen-lockfile
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Set `MONGODB_URI` (including the database name), set `JWT_SECRET` to fresh output from the previous command, and set `WEB_ORIGIN` to the exact browser origin. Keep `.env` server-side. `pnpm dev` starts a local listener. `pnpm build && pnpm start` uses the compiled server. `/healthz` checks liveness; `/readyz` checks database connectivity.

At the **frontend repository root**, set `VITE_API_BASE_URL=http://localhost:4000/api/v1` in `.env.local` and restart Vite. For a hosted frontend use the public HTTPS API URL, with its origin allowed by `WEB_ORIGIN`. The API URL is public; never put `MONGODB_URI`, JWT secrets, or wallet keys in a `VITE_*` variable. Open Demo Login to create a Borrower account or sign in to a provisioned account. Use the account menu to link a test MetaMask wallet.

### Import the Kaggle data

Download the official **Give Me Some Credit** training file (`cs-training.csv`) from [Kaggle](https://www.kaggle.com/c/GiveMeSomeCredit/data) under its applicable terms. The data dictionary is not an import file. From `backend/` run:

```sh
pnpm import-credit /path/to/cs-training.csv
```

The importer streams and upserts the eight configured columns plus `SeriousDlqin2yrs` into `kaggle_credit_training`, separately from live loan applications. Missing data is stored as `null`; age and dependents are not imported. Use the same official training file on repeated runs. MongoDB applies batches incrementally, so retry the same file if an import is interrupted. Imported observations do not drive the affordability formula and no ML output is fabricated.

Public registration always creates a Borrower. Provision staff using a hidden password prompt, not a command-line argument (Bash example):

```bash
read -rs -p 'Demo lender password: ' PW; printf '\n'
printf '%s' "$PW" | pnpm provision-user Lender lender@example.test "Demo Lender"
unset PW
```

Use `Admin` or `Auditor` to provision the other roles. MongoDB account status is checked on each protected request; there is no public role or status mutation endpoint. Use unique synthetic emails and passwords throughout.

Use TLS for any non-local deployment. The default listener is loopback-only; set `HOST` explicitly for deployment. Keep `TRUST_PROXY_HOPS=0` unless ingress is constrained and the load balancer controls forwarding headers. The included auth limiter is per process: use a shared rate-limit store or gateway before deploying multiple instances. Wallet linking requires a valid bearer session and wallet ownership; wallet login requires an already linked wallet. The demo has no refresh tokens, wallet unlink/recovery, email delivery or account takeover monitoring.

## REST API

Base path: `/api/v1`. JSON input uses `Content-Type: application/json`. Protected routes use `Authorization: Bearer <accessToken>`. Login/registration returns `{accessToken, tokenType, expiresIn, user}`. Access tokens expire after 15 minutes. Errors use `{error: {code, message, fields?}}`. The API uses 400 (invalid data), 401 (missing or invalid authentication), 403 (wrong role), 404 (missing or not visible to caller), 409 (conflict), and 429 (rate limited).

| Method and path | Access | Input / result |
| --- | --- | --- |
| `POST /auth/register` | Public | `{name,email,password}`; returns a Borrower session (201). Password: 12+ characters, at most 72 UTF-8 bytes. |
| `POST /auth/login` | Public | `{email,password,role}`; verifies password and exact database role match, returns a session + `HttpOnly` cookie. |
| `GET /me` | Authenticated | `{user}`; never returns a password hash. |
| `POST /auth/wallet/link/challenge` | Authenticated | `{address}`; returns `{nonce,message,expiresAt}`. |
| `POST /auth/wallet/link/verify` | Authenticated | `{nonce,signature}`; returns `{user}` with linked wallet. |
| `POST /auth/wallet/login/challenge` | Public | `{address}`; returns a login challenge without disclosing account existence. |
| `POST /auth/wallet/login/verify` | Public | `{nonce,signature}`; returns a session for the active linked account. |
| `POST /loans` | Borrower | `{occupation,employment,income,expense,debt,history,stability,amount,tenure,purpose}`; returns `{loan}` (201). |
| `GET /loans` | All roles | Optional `status`, `limit` (1–100, default 25), `before` (cursor). Returns `{loans,nextBefore}`. Borrowers see only their own rows; auditors receive summaries without borrower identity or budget details. |
| `GET /loans/:id` | All roles | Returns `{loan}` with the same visibility rules as list. |
| `PATCH /loans/:id/decision` | Lender | `{status:"Approved" or "Rejected",reason}`. Only pending applications can change. Returns `{loan}`. |
| `POST /loans/:id/disburse` | Lender | Simulates one disbursement for an approved loan. Returns `{loan}`. |
| `POST /loans/:id/repayments` | Owning Borrower | `{amount,requestId}` with whole INR and a client-generated UUID. Reuse that UUID for retries. Returns the updated `{loan}`. |
| `GET /support` | Borrower or Admin | Borrowers see their own tickets; Admins see the queue. Optional `before` cursor; returns `{tickets,nextBefore}`. |
| `POST /support` | Borrower | `{subject,message}`. Opens a customer care ticket. |
| `PATCH /support/:id/reply` | Admin | `{reply}`. Answers an open ticket. |

MetaMask signs the exact returned challenge message. The message binds the address, scope, configured origin, expiry and (for linking) authenticated user; it authorizes no transaction. Nonces expire after five minutes and are atomically consumed once.

Loan inputs use whole INR amounts, tenure in months (1–120), and synthetic text. Name, email, initial status and ownership are assigned by the server; clients must not send them. A decision approves the requested principal or sets approved principal to zero for rejection; no disbursement occurs. Example:

```json
{"occupation":"Technology","employment":"Salaried","income":52000,"expense":27000,"debt":7500,"history":"One sample late payment","stability":"Stable","amount":100000,"tenure":12,"purpose":"Personal expenses"}
```

## Schemas

- **User:** MongoDB object ID, name, normalized unique email, bcrypt hash (excluded from default queries), role (`Borrower`, `Lender`, `Admin`, `Auditor`), optional unique normalized wallet address, active/disabled status, timestamps.
- **WalletChallenge:** unique random nonce, purpose, optional linking user, wallet address, exact signed message and TTL-indexed expiry. Expiry also appears in the verification query; TTL cleanup may be delayed.
- **Loan:** borrower reference, profile and financial snapshots, request and decision fields, simulated disbursement date, outstanding principal, and repayment history. A single atomic update records a payment and deducts principal. Application responses include an affordability estimate and, after disbursement, repayment progress and schedule. The recommendation caps monthly payment at the lower of 36% of disposable income and 40% of gross income minus current debt, using a demo 12% APR. It is not an eligibility decision.
- **SupportTicket:** borrower reference, subject, message, optional admin reply and timestamps.

The repayment schedule is an interest-free simulation, separate from the affordability estimate. Principal is spread over the requested number of months, with the first due date one calendar month after disbursement (UTC; shorter months use their last day). Payments cover the oldest installments first. My Loans shows what was paid this month, what's still due through the end of this month, and the earliest unpaid installment. Reminders and support replies appear in-app only; no email or SMS service is configured.

## Verification

`pnpm verify` compiles the API and runs HTTP integration tests against a temporary MongoDB server. The first test run may download a MongoDB binary; set `MONGOMS_SYSTEM_BINARY` to a compatible local `mongod` for offline runs. The suite tests persisted data, rejected role escalation, password hashing, token expiry, disabled accounts, borrower isolation, lender-only decisions, decision races, wallet expiry, signature mismatch, replay races and rate limiting. It does not require Atlas credentials or write to Atlas.
