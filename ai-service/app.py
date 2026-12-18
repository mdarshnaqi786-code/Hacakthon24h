"""
FinTrust AI Service — FastAPI Credit Risk Prediction API

Loads the Scikit-learn pipeline saved by `train_model.py` and serves `/health`
and `/predict` endpoints without hard-coded predictions or explanations.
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

FEATURE_LABELS: dict[str, str] = {
    "RevolvingUtilizationOfUnsecuredLines": "Revolving credit utilization",
    "NumberOfTime30-59DaysPastDueNotWorse": "30–59 days past due",
    "DebtRatio": "Debt ratio",
    "MonthlyIncome": "Monthly income",
    "NumberOfTimes90DaysLate": "90+ days past due",
    "NumberOfTime60-89DaysPastDueNotWorse": "60–89 days past due",
    "NumberOfOpenCreditLinesAndLoans": "Open credit lines and loans",
    "NumberRealEstateLoansOrLines": "Real estate loans or lines",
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
    title="FinTrust AI Credit Risk Service",
    description="Explainable credit-risk scoring service powered by Scikit-learn.",
    version="1.0.0",
    lifespan=lifespan,
)


class CreditFeaturesInput(BaseModel):
    """
    Validated borrower financial & repayment-history inputs.
    Sensitive attributes (`age`, `NumberOfDependents`) are strictly excluded.
    """

    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    revolving_utilization: float = Field(
        ...,
        alias="RevolvingUtilizationOfUnsecuredLines",
        ge=0.0,
        le=100.0,
        description="Unsecured revolving balance divided by total credit limits.",
    )
    past_due_30_59: int = Field(
        ...,
        alias="NumberOfTime30-59DaysPastDueNotWorse",
        ge=0,
        le=95,
        description="Count of 30–59 day delinquencies in the previous two years.",
    )
    debt_ratio: float = Field(
        ...,
        alias="DebtRatio",
        ge=0.0,
        le=1000.0,
        description="Monthly debt payments, alimony and living costs divided by gross income.",
    )
    monthly_income: float = Field(
        ...,
        alias="MonthlyIncome",
        ge=0.0,
        le=100_000_000.0,
        description="Gross monthly income.",
    )
    past_due_90_plus: int = Field(
        ...,
        alias="NumberOfTimes90DaysLate",
        ge=0,
        le=95,
        description="Count of delinquencies of 90+ days in the previous two years.",
    )
    past_due_60_89: int = Field(
        ...,
        alias="NumberOfTime60-89DaysPastDueNotWorse",
        ge=0,
        le=95,
        description="Count of 60–89 day delinquencies in the previous two years.",
    )
    open_credit_lines: int = Field(
        ...,
        alias="NumberOfOpenCreditLinesAndLoans",
        ge=0,
        le=200,
        description="Count of open installment loans and credit lines.",
    )
    real_estate_loans: int = Field(
        ...,
        alias="NumberRealEstateLoansOrLines",
        ge=0,
        le=100,
        description="Count of mortgages and real estate credit lines.",
    )

    @field_validator("revolving_utilization", "debt_ratio", "monthly_income")
    @classmethod
    def check_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Numeric values must be finite.")
        return value


class FeatureExplanation(BaseModel):
    feature: str
    label: str
    value: float
    effect_pp: float
    importance: float
    direction: Literal["increases_risk", "decreases_risk", "neutral"]


class PredictResponse(BaseModel):
    probability: float
    probability_percent: float
    risk: Literal["Low", "Medium", "High"]
    prediction: int
    model: str
    explanations: list[FeatureExplanation]
    note: str


def classify_risk(probability: float) -> Literal["Low", "Medium", "High"]:
    if probability < 0.20:
        return "Low"
    if probability < 0.45:
        return "Medium"
    return "High"


def compute_explanations(
    artifact: dict[str, Any],
    row_dict: dict[str, float],
    full_probability: float,
) -> list[FeatureExplanation]:
    """
    Compute per-feature explanations directly from the loaded Scikit-learn pipeline
    by comparing the model's predicted probability with each feature individually set
    to the training-set median baseline, paired with global feature importance.
    """
    pipeline = artifact["pipeline"]
    feature_columns: list[str] = artifact["feature_columns"]
    medians: dict[str, float] = artifact.get("training_medians", {})
    global_importances: dict[str, float] = artifact.get("global_importances", {})

    baseline_rows: list[dict[str, float]] = []
    for col in feature_columns:
        perturbed = dict(row_dict)
        perturbed[col] = float(medians.get(col, row_dict[col]))
        baseline_rows.append(perturbed)

    baseline_df = pd.DataFrame(baseline_rows, columns=feature_columns)
    baseline_probs = pipeline.predict_proba(baseline_df)[:, 1]

    explanations: list[FeatureExplanation] = []
    for col, base_prob in zip(feature_columns, baseline_probs):
        effect_pp = round((full_probability - float(base_prob)) * 100.0, 2)
        if effect_pp > 0.05:
            direction: Literal["increases_risk", "decreases_risk", "neutral"] = (
                "increases_risk"
            )
        elif effect_pp < -0.05:
            direction = "decreases_risk"
        else:
            direction = "neutral"

        explanations.append(
            FeatureExplanation(
                feature=col,
                label=FEATURE_LABELS.get(col, col),
                value=float(row_dict[col]),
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
            "error": store.load_error or "Model not loaded.",
        }

    return {
        "status": "ok",
        "model_loaded": True,
        "model_name": store.artifact.get("model_name"),
        "features": store.artifact.get("feature_columns", []),
        "excluded_features": store.artifact.get("excluded_features", []),
        "metrics": store.artifact.get("metrics"),
        "trained_at": store.artifact.get("trained_at"),
    }


@app.post("/predict", response_model=PredictResponse)
def predict(payload: CreditFeaturesInput) -> PredictResponse:
    if store.artifact is None:
        raise HTTPException(
            status_code=503,
            detail=store.load_error or "Trained model is unavailable.",
        )

    feature_columns: list[str] = store.artifact["feature_columns"]
    pipeline = store.artifact["pipeline"]

    row_dict: dict[str, float] = {
        "RevolvingUtilizationOfUnsecuredLines": float(payload.revolving_utilization),
        "NumberOfTime30-59DaysPastDueNotWorse": float(payload.past_due_30_59),
        "DebtRatio": float(payload.debt_ratio),
        "MonthlyIncome": float(payload.monthly_income),
        "NumberOfTimes90DaysLate": float(payload.past_due_90_plus),
        "NumberOfTime60-89DaysPastDueNotWorse": float(payload.past_due_60_89),
        "NumberOfOpenCreditLinesAndLoans": float(payload.open_credit_lines),
        "NumberRealEstateLoansOrLines": float(payload.real_estate_loans),
    }

    input_df = pd.DataFrame([row_dict], columns=feature_columns)

    try:
        probability = float(pipeline.predict_proba(input_df)[0, 1])
        prediction = int(pipeline.predict(input_df)[0])
        explanations = compute_explanations(store.artifact, row_dict, probability)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Model inference failed: {exc}",
        ) from exc

    return PredictResponse(
        probability=round(probability, 4),
        probability_percent=round(probability * 100.0, 2),
        risk=classify_risk(probability),
        prediction=prediction,
        model=str(store.artifact.get("model_name", "Scikit-learn Classifier")),
        explanations=explanations,
        note=(
            "Model-derived statistical risk estimate based on historical training data; "
            "not a binding lending or financial decision."
        ),
    )
