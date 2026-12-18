# SmartLend / FinTrust AI Service (FastAPI + Scikit-learn)

Production-ready **3-class** credit-risk microservice (`Low`, `Medium`, `High`) for FinTrust, packaged for deployment to **Google Cloud Run** from the synthetic INR dataset (`smartlend-synthetic-inr-v1-10000`).

> **Prototype Notice:** The model is trained exclusively on **synthetic INR loan data** (`SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv`). Outputs support review workflows only and are **not** independently validated for real-world lending decisions.

## Exact Paths & Configuration

| Setting | Value |
|---|---|
| Training script | `ai-service/train_model.py` |
| Inference API | `ai-service/app.py` |
| Verification script | `ai-service/verify_model.py` |
| Bundled CSV copy | `ai-service/data/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv` |
| Model artifact output path | `MODEL_PATH` (default: `ai-service/models/credit_risk_model.pkl`) |
| Model artifact loading path | `MODEL_PATH` (default: `ai-service/models/credit_risk_model.pkl`) |
| Fixed benchmark APR | `BENCHMARK_APR_PERCENT` (default: `12.0`) |
| Backend integration env var | `AI_SERVICE_URL` (backend-only; never exposed to frontend) |
| Class order everywhere | `["Low", "Medium", "High"]` (`0`, `1`, `2`) |

## Derived Feature Parity & Fixed 12% APR Analysis

Both `train_model.py` and `app.py` ignore precomputed CSV EMI/ratio columns and recompute all five derived features identically from the 12 raw pre-decision fields using `BENCHMARK_APR_PERCENT = 12.0`:

- `estimated_new_emi_inr` — reducing-balance monthly EMI rounded to nearest rupee
- `debt_to_income_ratio` — `round((existing_monthly_emi_inr + estimated_new_emi_inr) / monthly_income_inr, 4)`
- `expense_to_income_ratio` — `round(monthly_expenses_inr / monthly_income_inr, 4)`
- `loan_to_annual_income_ratio` — `round(requested_loan_amount_inr / (monthly_income_inr * 12), 4)`
- `savings_to_loan_ratio` — `round(savings_balance_inr / requested_loan_amount_inr, 4)`

**Observed impact of replacing variable CSV APR (9%–24%, mean 16.47%) with fixed 12.0% APR across all 10,000 rows:**

- `7,961` rows (79.6%) have CSV APR `> 12%`, `2,032` (20.3%) `< 12%`, and `7` equal `12%`.
- `Corr(CSV APR, ordinal risk) = 0.0164` (`Low: 16.27%`, `Medium: 16.48%`, `High: 16.51%`).
- `Corr(EMI_csv, EMI_12) = 0.999542` and `Corr(DTI_csv, DTI_12) = 0.999535`.
- Risk correlation is preserved: EMI `0.3339 → 0.3318`, DTI `0.4314 → 0.4269`.
- **Limitation:** Fixed 12% slightly lowers EMI (`mean −₹767`, `−3.87%`, `MAE ₹868`) and DTI (`mean −0.0180`, `MAE 0.0204`), flipping `219` rows (2.19%) across `DTI=0.40`, `197` (1.97%) across `DTI=0.60`, and `105` (1.05%) across `DTI=1.00`. The downward shift is slightly larger on High-risk rows (`−0.0220`) than Low-risk rows (`−0.0085`), `Corr(dti_diff, risk) = −0.2313`, modestly compressing extreme high-DTI values relative to the original labels.

## Local Training & Verification

```sh
cd ai-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Train 3-class models + raw_12 vs predecision_17 ablation with fixed 12% APR
python train_model.py \
  --csv data/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv \
  --benchmark-apr 12.0

# Verify artifact, Low/Medium/High predictions, /health, /metrics, and HTTP 422 guards
python verify_model.py

# Run locally
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

## Deploy to Google Cloud Run (Recommended)

The `Dockerfile` installs dependencies, trains the actual 3-class pipeline from the bundled CSV with fixed `12.0%` APR during image build, runs `verify_model.py` (failing the build if any contract or prediction check fails), and serves FastAPI as a non-root user on `${PORT:-8080}`.

```sh
# 1. Authenticate & select your Google Cloud project
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

# 2. Enable Cloud Run & Cloud Build APIs (first time only)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

# 3. Build, train, verify, and deploy directly from ai-service/
gcloud run deploy smartlend-ai-service \
  --source ai-service \
  --region asia-east1 \
  --platform managed \
  --allow-unauthenticated \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 3 \
  --timeout 60 \
  --set-env-vars BENCHMARK_APR_PERCENT=12.0,MODEL_PATH=models/credit_risk_model.pkl
```

After deployment succeeds, Cloud Run prints a service URL such as `https://smartlend-ai-service-xxxxxxxxxx-de.a.run.app`.

### Wire into FinTrust Backend

1. Open **Google AI Studio → Settings → Secrets** (or `backend/.env` locally) and add:
   ```
   AI_SERVICE_URL=https://YOUR_CLOUD_RUN_SERVICE_URL
   ```
   Keep `AI_SERVICE_URL` backend-only (`scripts/dev.mjs` strips it from the frontend environment automatically).
2. Restart the FinTrust Preview / backend server.
3. Verify directly against Cloud Run:
   ```sh
   curl -sf https://YOUR_CLOUD_RUN_SERVICE_URL/health | python3 -m json.tool
   curl -sf https://YOUR_CLOUD_RUN_SERVICE_URL/metrics | python3 -m json.tool
   ```
4. Test a prediction end-to-end inside FinTrust:
   - Log in as a **Borrower**, submit a loan application, and confirm the saved 3-class probabilities (`Low`, `Medium`, `High`), `modelVersion`, and `datasetVersion` appear on the Assessment page.
   - Log in as a **Lender**, open Application Review, confirm the same probabilities and server-computed derived ratios appear, and open **Reports & Model Evaluation** to inspect the live `macro_f1`, `weighted_f1`, per-class precision/recall/F1, multiclass ROC-AUC, `3×3` confusion matrix, and `raw_12` vs `predecision_17` ablation table.

## Endpoints

- `GET /health` — Model load status, versions, class ordering, excluded features, and summary metrics.
- `GET /metrics` — Full held-out evaluation metrics, 3×3 confusion matrix, per-class metrics (`f1_score`), nested `ablation_results` (`raw_12` & `predecision_17`), global importances, and class distribution (`503` if model artifact is missing).
- `POST /predict` — Strictly accepts the 12 raw pre-decision inputs (`extra="forbid"` rejects client-submitted derived ratios & `annual_interest_rate_percent` with HTTP `422`), computes all 5 derived features server-side using the artifact's `benchmark_apr_percent`, and returns `risk`, `class_probabilities`, `confidence`, `high_risk_probability`, `model_version`, `dataset_version`, `derived_metrics`, and baseline-shift explanations.
