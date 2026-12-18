"""
FinTrust / SmartLend AI Service — FastAPI Multiclass Credit Risk Prediction API

Serves the trained 3-class Scikit-learn pipeline (`Low`, `Medium`, `High`) saved by
`train_model.py`. Never trusts client-submitted derived ratios or risk-priced APR:
all five derived financial features are computed deterministically server-side from
the 12 raw pre-decision borrower fields and the configured benchmark APR.
"""

from __future__ import annotations

import math
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import joblib
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

load_dotenv()

RISK_CLASSES: list[Literal["Low", "Medium", "High"]] = ["Low", "Medium", "High"]
DEFAULT_BENCHMARK_APR_PERCENT = float(os.getenv("BENCHMARK_APR_PERCENT", "12.0"))

FEATURE_LABELS: dict[str, str] = {
    "monthly_income_inr": "Monthly income",
    "monthly_expenses_inr": "Monthly expenses",
    "existing_monthly_emi_inr": "Existing monthly EMI",
    "existing_loan_count": "Existing loan count",
    "repayment_history": "Repayment history",
    "late_payments_last_12_months": "Late payments (12 mo)",
    "previous_default": "Previous default",
    "income_stability": "Income stability",
    "employment_duration_months": "Employment duration",
    "savings_balance_inr": "Savings balance",
    "requested_loan_amount_inr": "Requested loan amount",
    "loan_tenure_months": "Loan tenure (months)",
    "estimated_new_emi_inr": "Estimated new EMI",
    "debt_to_income_ratio": "Debt-to-income ratio",
    "expense_to_income_ratio": "Expense-to-income ratio",
    "loan_to_annual_income_ratio": "Loan-to-annual-income ratio",
    "savings_to_loan_ratio": "Savings-to-loan ratio",
}

DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / os.getenv(
    "MODEL_PATH", "models/credit_risk_model.pkl"
)


class ModelStore:
    artifact: dict[str, Any] | None = None
    load_error: str | None = None


store = ModelStore()


def load_model_artifact() -> None:
    model_path = Path(os.getenv("MODEL_PATH", str(DEFAULT_MODEL_PATH)))
    if not model_path.is_absolute():
        model_path = Path(__file__).resolve().parent / model_path

    if not model_path.exists():
        store.artifact = None
        store.load_error = (
            f"Trained model file not found at '{model_path}'. Run train_model.py first."
        )
        return

    try:
        artifact = joblib.load(model_path)
        if not isinstance(artifact, dict) or "pipeline" not in artifact:
            raise ValueError("Invalid model artifact structure.")
        store.artifact = artifact
        store.load_error = None
    except Exception as exc:  # pragma: no cover - defensive startup guard
        store.artifact = None
        store.load_error = f"Failed to load model artifact: {exc}"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_model_artifact()
    yield


app = FastAPI(
    title="SmartLend AI Credit Risk Service",
    description="Explainable 3-class credit-risk scoring service trained on synthetic INR loan data.",
    version="2.0.0",
    lifespan=lifespan,
)


class CreditFeaturesInput(BaseModel):
    """
    Strictly accepts only the 12 raw pre-decision features (plus optional benchmark APR).
    Client-submitted derived ratios, `annual_interest_rate_percent`, `application_id`,
    and `borrower_name` are rejected via `extra='forbid'`.
    """

    model_config = ConfigDict(extra="forbid")

    monthly_income_inr: float = Field(..., gt=0.0, le=100_000_000.0)
    monthly_expenses_inr: float = Field(..., ge=0.0, le=100_000_000.0)
    existing_monthly_emi_inr: float = Field(..., ge=0.0, le=100_000_000.0)
    existing_loan_count: int = Field(..., ge=0, le=50)
    repayment_history: Literal["Poor", "Fair", "Good", "Excellent"]
    late_payments_last_12_months: int = Field(..., ge=0, le=120)
    previous_default: Literal["No", "Yes"]
    income_stability: Literal["Irregular", "Moderately Stable", "Stable"]
    employment_duration_months: int = Field(..., ge=0, le=720)
    savings_balance_inr: float = Field(..., ge=0.0, le=500_000_000.0)
    requested_loan_amount_inr: float = Field(..., gt=0.0, le=100_000_000.0)
    loan_tenure_months: int = Field(..., ge=1, le=120)
    benchmark_apr_percent: float = Field(default=DEFAULT_BENCHMARK_APR_PERCENT, ge=0.0, le=60.0)

    @field_validator(
        "monthly_income_inr",
        "monthly_expenses_inr",
        "existing_monthly_emi_inr",
        "savings_balance_inr",
        "requested_loan_amount_inr",
        "benchmark_apr_percent",
    )
    @classmethod
    def check_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Numeric values must be finite.")
        return value


class DerivedMetrics(BaseModel):
    estimated_new_emi_inr: float
    debt_to_income_ratio: float
    expense_to_income_ratio: float
    loan_to_annual_income_ratio: float
    savings_to_loan_ratio: float
    benchmark_apr_percent: float


class FeatureExplanation(BaseModel):
    feature: str
    label: str
    value: float | str
    effect_pp: float
    importance: float
    direction: Literal["increases_risk", "decreases_risk", "neutral"]


class PredictResponse(BaseModel):
    risk: Literal["Low", "Medium", "High"]
    predicted_class: int
    class_order: list[Literal["Low", "Medium", "High"]]
    class_probabilities: dict[Literal["Low", "Medium", "High"], float]
    confidence: float
    high_risk_probability: float
    probability: float
    probability_percent: float
    prediction: int
    model: str
    model_version: str
    dataset_version: str
    derived_metrics: DerivedMetrics
    explanations: list[FeatureExplanation]
    note: str


def compute_derived_metrics(payload: CreditFeaturesInput, benchmark_apr: float) -> DerivedMetrics:
    income = max(float(payload.monthly_income_inr), 1.0)
    amount = max(float(payload.requested_loan_amount_inr), 1.0)
    tenure = max(int(payload.loan_tenure_months), 1)
    r = benchmark_apr / 100.0 / 12.0
    if r <= 0.0:
        new_emi = round(amount / tenure)
    else:
        factor = (1.0 + r) ** tenure
        new_emi = round(amount * r * factor / (factor - 1.0))

    return DerivedMetrics(
        estimated_new_emi_inr=float(new_emi),
        debt_to_income_ratio=round((float(payload.existing_monthly_emi_inr) + new_emi) / income, 4),
        expense_to_income_ratio=round(float(payload.monthly_expenses_inr) / income, 4),
        loan_to_annual_income_ratio=round(amount / (income * 12.0), 4),
        savings_to_loan_ratio=round(float(payload.savings_balance_inr) / amount, 4),
        benchmark_apr_percent=float(benchmark_apr),
    )


def compute_explanations(
    artifact: dict[str, Any],
    row_dict: dict[str, Any],
    high_risk_prob: float,
) -> list[FeatureExplanation]:
    """
    Compute per-feature impact on High-risk probability relative to the training-set
    median/mode baseline, ordered by absolute effect size.
    """
    pipeline = artifact["pipeline"]
    feature_columns: list[str] = artifact["feature_columns"]
    baselines: dict[str, Any] = artifact.get("training_baselines", {})
    global_importances: dict[str, float] = artifact.get("global_importances", {})

    baseline_rows: list[dict[str, Any]] = []
    for col in feature_columns:
        perturbed = dict(row_dict)
        if col in baselines:
            perturbed[col] = baselines[col]
        baseline_rows.append(perturbed)

    baseline_df = pd.DataFrame(baseline_rows, columns=feature_columns)
    baseline_high_probs = pipeline.predict_proba(baseline_df)[:, 2]

    explanations: list[FeatureExplanation] = []
    for col, base_prob in zip(feature_columns, baseline_high_probs):
        effect_pp = round((high_risk_prob - float(base_prob)) * 100.0, 2)
        if effect_pp > 0.05:
            direction: Literal["increases_risk", "decreases_risk", "neutral"] = "increases_risk"
        elif effect_pp < -0.05:
            direction = "decreases_risk"
        else:
            direction = "neutral"

        explanations.append(
            FeatureExplanation(
                feature=col,
                label=FEATURE_LABELS.get(col, col),
                value=row_dict[col],
                effect_pp=effect_pp,
                importance=float(global_importances.get(col, 0.0)),
                direction=direction,
            )
        )

    explanations.sort(key=lambda item: abs(item.effect_pp), reverse=True)
    return explanations


@app.get("/health")
def health() -> dict[str, Any]:
    if store.artifact is None:
        return {
            "status": "degraded",
            "model_loaded": False,
            "class_order": RISK_CLASSES,
            "error": store.load_error or "Model not loaded.",
        }

    return {
        "status": "ok",
        "model_loaded": True,
        "model_name": store.artifact.get("model_name"),
        "model_version": store.artifact.get("model_version"),
        "dataset_version": store.artifact.get("dataset_version"),
        "class_order": store.artifact.get("class_names", RISK_CLASSES),
        "feature_set": store.artifact.get("feature_set"),
        "features": store.artifact.get("feature_columns", []),
        "excluded_features": store.artifact.get("excluded_features", []),
        "metrics": store.artifact.get("metrics"),
        "trained_at": store.artifact.get("trained_at"),
    }


@app.get("/metrics")
def metrics() -> dict[str, Any]:
    if store.artifact is None:
        raise HTTPException(
            status_code=503,
            detail=store.load_error or "Trained model metrics are unavailable.",
        )

    return {
        "model_name": store.artifact.get("model_name"),
        "model_version": store.artifact.get("model_version"),
        "dataset_version": store.artifact.get("dataset_version"),
        "feature_set": store.artifact.get("feature_set"),
        "class_order": store.artifact.get("class_names", RISK_CLASSES),
        "features": store.artifact.get("feature_columns", []),
        "excluded_features": store.artifact.get("excluded_features", []),
        "benchmark_apr_percent": store.artifact.get("benchmark_apr_percent"),
        "training_rows": store.artifact.get("training_rows"),
        "validation_rows": store.artifact.get("validation_rows"),
        "class_distribution": store.artifact.get("class_distribution"),
        "quality_notes": store.artifact.get("quality_notes"),
        "metrics": store.artifact.get("metrics"),
        "ablation_results": store.artifact.get("ablation_results"),
        "global_importances": store.artifact.get("global_importances"),
        "synthetic_disclaimer": store.artifact.get("synthetic_disclaimer"),
        "trained_at": store.artifact.get("trained_at"),
    }


@app.post("/predict", response_model=PredictResponse)
def predict(payload: CreditFeaturesInput) -> PredictResponse:
    if store.artifact is None:
        raise HTTPException(
            status_code=503,
            detail=store.load_error or "Trained model is unavailable.",
        )

    artifact = store.artifact
    pipeline = artifact["pipeline"]
    feature_columns: list[str] = artifact["feature_columns"]
    benchmark_apr = float(artifact.get("benchmark_apr_percent", payload.benchmark_apr_percent))
    derived = compute_derived_metrics(payload, benchmark_apr)

    full_row: dict[str, Any] = {
        "monthly_income_inr": float(payload.monthly_income_inr),
        "monthly_expenses_inr": float(payload.monthly_expenses_inr),
        "existing_monthly_emi_inr": float(payload.existing_monthly_emi_inr),
        "existing_loan_count": int(payload.existing_loan_count),
        "repayment_history": payload.repayment_history,
        "late_payments_last_12_months": int(payload.late_payments_last_12_months),
        "previous_default": payload.previous_default,
        "income_stability": payload.income_stability,
        "employment_duration_months": int(payload.employment_duration_months),
        "savings_balance_inr": float(payload.savings_balance_inr),
        "requested_loan_amount_inr": float(payload.requested_loan_amount_inr),
        "loan_tenure_months": int(payload.loan_tenure_months),
        "estimated_new_emi_inr": derived.estimated_new_emi_inr,
        "debt_to_income_ratio": derived.debt_to_income_ratio,
        "expense_to_income_ratio": derived.expense_to_income_ratio,
        "loan_to_annual_income_ratio": derived.loan_to_annual_income_ratio,
        "savings_to_loan_ratio": derived.savings_to_loan_ratio,
    }

    input_df = pd.DataFrame([{c: full_row[c] for c in feature_columns}], columns=feature_columns)

    try:
        probs_arr = pipeline.predict_proba(input_df)[0]
        pred_idx = int(probs_arr.argmax())
        predicted_risk = RISK_CLASSES[pred_idx]
        class_probs: dict[Literal["Low", "Medium", "High"], float] = {
            "Low": round(float(probs_arr[0]), 4),
            "Medium": round(float(probs_arr[1]), 4),
            "High": round(float(probs_arr[2]), 4),
        }
        high_prob = float(probs_arr[2])
        confidence = float(probs_arr[pred_idx])
        explanations = compute_explanations(artifact, {c: full_row[c] for c in feature_columns}, high_prob)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model inference failed: {exc}") from exc

    return PredictResponse(
        risk=predicted_risk,
        predicted_class=pred_idx,
        class_order=RISK_CLASSES,
        class_probabilities=class_probs,
        confidence=round(confidence, 4),
        high_risk_probability=round(high_prob, 4),
        probability=round(high_prob, 4),
        probability_percent=round(high_prob * 100.0, 2),
        prediction=pred_idx,
        model=str(artifact.get("model_name", "Scikit-learn Multiclass Classifier")),
        model_version=str(artifact.get("model_version", "smartlend-multiclass-v1")),
        dataset_version=str(artifact.get("dataset_version", "smartlend-synthetic-inr-v1-10000")),
        derived_metrics=derived,
        explanations=explanations,
        note=str(
            artifact.get(
                "synthetic_disclaimer",
                "Prototype estimate trained on synthetic data; not a binding lending decision.",
            )
        ),
    )
