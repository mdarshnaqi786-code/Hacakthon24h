# FinTrust — AI-Powered Smart Lending and Financial Trust Platform

Modular full-stack platform with three independent services:

- `frontend/` — React 19 + TypeScript + Vite 8 + Tailwind CSS v4 web interface (preserves standalone demo mode when `VITE_API_BASE_URL` is unset).
- `backend/` — Node.js + Express 5 + TypeScript + Mongoose REST API with JWT/bcrypt auth, role-based access (`Borrower`, `Lender`, `Admin`, `Auditor`), MongoDB Atlas persistence, loan lifecycle endpoints, and AI service orchestration.
- `ai-service/` — Python FastAPI + Scikit-learn credit-risk training and inference microservice backed by `fintrust.credit_risk_training` in MongoDB Atlas.

## Prerequisites

- Node.js 22+ and npm
- Python 3.11+
- MongoDB Atlas connection string (`fintrust` database)

## 1. Install Dependencies

```sh
# Frontend (via root workspace or inside frontend/)
npm install

# Backend
cd backend && npm install

# AI Service
cd ../ai-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## 2. Configure Environment Variables

Never commit `.env` files or database/JWT secrets.

```sh
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
```

- `backend/.env`: set `MONGODB_URI`, a 64+ character `JWT_SECRET`, `WEB_ORIGIN=http://localhost:3000` (both `localhost` and `127.0.0.1` twins on the same port are automatically allowlisted), and `AI_SERVICE_URL=http://127.0.0.1:8000`.
- `ai-service/.env`: set `MONGODB_URI`, `DB_NAME=fintrust`, `COLLECTION_NAME=credit_risk_training`.
- `frontend/.env.local`: set `VITE_API_BASE_URL=/api/v1` (recommended — routes cleanly through the Vite dev proxy on port 3000 so cookies match same-origin) or `http://localhost:4000/api/v1` for connected mode (leave unset for standalone demo mode).

## 3. Train the ML Model

```sh
cd ai-service
source .venv/bin/activate
python train_model.py
```

This reads `fintrust.credit_risk_training` in read-only mode (excluding `age` and `NumberOfDependents`), evaluates Logistic Regression and Random Forest on a stratified validation split, and saves the best Scikit-learn pipeline to `ai-service/models/credit_risk_model.pkl`.

## 4. Start All Three Services

```sh
# Terminal 1 — Python AI service (port 8000)
cd ai-service && source .venv/bin/activate && uvicorn app:app --host 127.0.0.1 --port 8000

# Terminal 2 — Node.js backend (port 4000)
cd backend && npm run dev

# Terminal 3 — React frontend (port 3000)
npm run dev
```

## 5. Verify & Test Endpoints

```sh
# Frontend typecheck & production build
npm run lint && npm run build

# Backend build & integration tests
cd backend && npm run verify

# AI service health & prediction test
curl http://127.0.0.1:8000/health
curl -X POST http://127.0.0.1:8000/predict \
  -H "Content-Type: application/json" \
  -d '{"RevolvingUtilizationOfUnsecuredLines":0.42,"NumberOfTime30-59DaysPastDueNotWorse":0,"DebtRatio":0.38,"MonthlyIncome":52000,"NumberOfTimes90DaysLate":0,"NumberOfTime60-89DaysPastDueNotWorse":0,"NumberOfOpenCreditLinesAndLoans":5,"NumberRealEstateLoansOrLines":1}'
```

## 6. Seed Demo Accounts & Role-Based Access Control

Public registration (`#register` / `POST /api/v1/auth/register`) only creates **Borrower** accounts. Selecting `Lender`, `Admin`, or `Auditor` in the public registration form is blocked both client- and server-side to prevent unauthorized privilege escalation.

To provision the 4 demo role accounts (`borrower@fintrust.test`, `lender@fintrust.test`, `admin@fintrust.test`, `auditor@fintrust.test`) and default loan products in MongoDB:

```sh
cd backend
DEMO_SEED_PASSWORD='your-12-plus-char-demo-password' npm run seed-demo
```

Or provision an individual staff user interactively:

```sh
read -rs -p 'Staff password: ' PW; printf '\n'
printf '%s' "$PW" | npm run provision-user Lender lender@fintrust.test "Demo Lender"
unset PW
```

### Session Persistence & Security

- Login and registration set an `HttpOnly` `fintrust_session` cookie (in addition to returning the in-memory short-lived JWT) and call `GET /api/v1/me` on page load to persist sessions safely across refreshes without `localStorage`.
- Clicking **Logout** calls `POST /api/v1/auth/logout` to clear the cookie and wipes client session state.
- State-changing requests using cookie auth require matching `Origin` or `X-Requested-With: XMLHttpRequest`.

### Role Matrix & New Endpoints

| Role | Permitted Actions | Restricted Actions |
| --- | --- | --- |
| **Borrower** | Register/login, link wallet, `POST /loans`, view own `GET /loans` & `GET /loans/:id`, `POST /loans/:id/repayments`, `POST /support` & `GET /support` | Cannot decide/disburse loans or reply to support tickets |
| **Lender** | Login, `GET /loans` & `GET /loans/:id`, `PATCH /loans/:id/decision`, `POST /loans/:id/disburse` | Cannot submit/repay loans or access `/support` |
| **Admin** | Login, view `GET /loans` & `GET /loans/:id`, `GET /support`, `PATCH /support/:id/reply`, manage users (`GET/POST/PATCH /api/v1/users`), manage products (`GET/POST/PATCH /api/v1/products`) | Cannot submit, decide, disburse, or repay loans |
| **Auditor** | Login, read-only loan inspection (`GET /loans`, `GET /loans/:id` without borrower PII), inspect repayment history and tamper-evident ledger | Cannot submit, decide, disburse, repay, or access `/support` |

## 7. Smart Contract Module (`contracts/` — Solidity + Hardhat)

FinTrust includes a local Ethereum smart contract module using **Solidity 0.8.24** and **Hardhat** (`FinTrustLoan.sol`) wired into the Express backend via **Ethers.js v6** (simulated local blockchain transactions only; no real funds or external cryptocurrency).

```sh
# 1. Install, compile, and run Hardhat unit tests
cd contracts
npm install
npm run compile
npm test

# 2. Start a local Hardhat RPC node (chainId 31337)
npm run node

# 3. Deploy FinTrustLoan to the local Hardhat node (in a new terminal)
npm run deploy:local
```

Configure `backend/.env` with the local RPC URL (`http://127.0.0.1:8545`), the deployed `LOAN_CONTRACT_ADDRESS`, and one local Hardhat operator key (`BLOCKCHAIN_PRIVATE_KEY`) before starting the Express API.

- `GET /api/v1/blockchain/status` — Checks local Hardhat RPC & `FinTrustLoan` contract health.
- `GET /api/v1/loans/:id/blockchain` — Returns stored & live on-chain loan state and emitted contract events.
- `POST /api/v1/loans/:id/blockchain/register` — Registers an existing loan on `FinTrustLoan` (Lender/Admin).


