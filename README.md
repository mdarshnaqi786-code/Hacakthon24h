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

- `backend/.env`: set `MONGODB_URI`, a 64+ character `JWT_SECRET`, `WEB_ORIGIN=http://127.0.0.1:3000`, and `AI_SERVICE_URL=http://127.0.0.1:8000`.
- `ai-service/.env`: set `MONGODB_URI`, `DB_NAME=fintrust`, `COLLECTION_NAME=credit_risk_training`.
- `frontend/.env.local`: set `VITE_API_BASE_URL=http://127.0.0.1:4000/api/v1` for connected mode (leave unset for standalone demo mode).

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
