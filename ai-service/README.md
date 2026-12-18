# FinTrust AI Service (FastAPI + Scikit-learn)

Python microservice providing credit-risk model training and inference for FinTrust using the Kaggle **Give Me Some Credit** dataset stored in MongoDB Atlas (`fintrust.credit_risk_training`).

## Features & Fairness Safeguards

- Uses **only** financial and repayment-history features:
  - `RevolvingUtilizationOfUnsecuredLines`
  - `NumberOfTime30-59DaysPastDueNotWorse`
  - `DebtRatio`
  - `MonthlyIncome`
  - `NumberOfTimes90DaysLate`
  - `NumberOfTime60-89DaysPastDueNotWorse`
  - `NumberOfOpenCreditLinesAndLoans`
  - `NumberRealEstateLoansOrLines`
- Strictly excludes `age` and `NumberOfDependents`.
- Fits median imputation (`SimpleImputer`) and feature scaling (`StandardScaler`) inside a Scikit-learn `Pipeline` on the stratified training split only, preventing data leakage.
- Compares **Logistic Regression** and **Random Forest** (`class_weight="balanced"`) using Accuracy, Precision, Recall, F1-score, ROC-AUC, and a full classification report.

## Setup

```sh
cd ai-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set `MONGODB_URI` in `ai-service/.env` (never commit `.env` to Git).

## Train the Model

```sh
python train_model.py
```

This reads `fintrust.credit_risk_training` in read-only mode, evaluates both models, and writes the best pipeline to `models/credit_risk_model.pkl`.

## Run the Service

```sh
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

## Endpoints

- `GET /health` — Reports model load status, feature list, and validation metrics.
- `POST /predict` — Validates input JSON, runs the saved pipeline, and returns probability, risk band (`Low` / `Medium` / `High`), and model-computed feature explanations.
