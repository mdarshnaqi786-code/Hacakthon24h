"""
FinTrust AI Service — Credit Risk Model Training Pipeline

Reads historical records (read-only) from MongoDB Atlas (`fintrust.credit_risk_training`),
validates and prepares financial & repayment-history features (excluding `age` and
`NumberOfDependents`), splits with stratification, trains and compares Logistic Regression
and Random Forest pipelines without data leakage, and saves the selected pipeline to
`models/credit_risk_model.pkl`.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from pymongo import MongoClient
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

FEATURE_COLUMNS: list[str] = [
    "RevolvingUtilizationOfUnsecuredLines",
    "NumberOfTime30-59DaysPastDueNotWorse",
    "DebtRatio",
    "MonthlyIncome",
    "NumberOfTimes90DaysLate",
    "NumberOfTime60-89DaysPastDueNotWorse",
    "NumberOfOpenCreditLinesAndLoans",
    "NumberRealEstateLoansOrLines",
]

EXCLUDED_FEATURES: list[str] = ["age", "NumberOfDependents"]
TARGET_COLUMN: str = "SeriousDlqin2yrs"

COUNT_FEATURES: list[str] = [
    "NumberOfTime30-59DaysPastDueNotWorse",
    "NumberOfTimes90DaysLate",
    "NumberOfTime60-89DaysPastDueNotWorse",
    "NumberOfOpenCreditLinesAndLoans",
    "NumberRealEstateLoansOrLines",
]


def load_training_dataframe(
    mongodb_uri: str,
    db_name: str,
    collection_name: str,
) -> pd.DataFrame:
    """Load training rows from MongoDB Atlas in read-only mode."""
    projection: dict[str, int] = {"_id": 0, TARGET_COLUMN: 1}
    for col in FEATURE_COLUMNS:
        projection[col] = 1

    client = MongoClient(mongodb_uri, serverSelectionTimeoutMS=10_000)
    try:
        db = client[db_name]
        collection = db[collection_name]
        cursor = collection.find({}, projection)
        rows = list(cursor)
    finally:
        client.close()

    if not rows:
        raise ValueError(
            f"No records found in '{db_name}.{collection_name}'. "
            "Verify that the training collection is populated."
        )

    return pd.DataFrame(rows)


def validate_and_clean(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    """
    Validate schema, drop excluded/sensitive fields if present, coerce types,
    and sanitize impossible values without computing dataset-wide imputation stats
    (to avoid any train/validation leakage).
    """
    df = df.drop(columns=[c for c in EXCLUDED_FEATURES if c in df.columns], errors="ignore")

    if TARGET_COLUMN not in df.columns:
        raise ValueError(f"Missing target column '{TARGET_COLUMN}' in training data.")

    for col in [*FEATURE_COLUMNS, TARGET_COLUMN]:
        if col not in df.columns:
            df[col] = np.nan
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.replace([np.inf, -np.inf], np.nan)

    # Keep only rows with valid binary target (0 or 1)
    valid_target = df[TARGET_COLUMN].isin([0, 1])
    dropped_target = int((~valid_target).sum())
    if dropped_target > 0:
        print(f"Dropped {dropped_target} row(s) with missing or non-binary {TARGET_COLUMN}.")
    df = df.loc[valid_target].copy()

    if df.empty:
        raise ValueError("No valid training rows remain after target validation.")

    # Row-local domain sanitization (no cross-row statistics computed here):
    # Negative income, debt ratio, utilization, or delinquency counts are treated as missing.
    for col in FEATURE_COLUMNS:
        df.loc[df[col] < 0, col] = np.nan

    # Kaggle Give Me Some Credit encodes missing/refused delinquency answers as 96 or 98.
    for col in [
        "NumberOfTime30-59DaysPastDueNotWorse",
        "NumberOfTimes90DaysLate",
        "NumberOfTime60-89DaysPastDueNotWorse",
    ]:
        df.loc[df[col].isin([96, 98]), col] = np.nan

    X = df[FEATURE_COLUMNS].copy()
    y = df[TARGET_COLUMN].astype(int)

    if y.nunique() < 2:
        raise ValueError("Target variable must contain both classes (0 and 1) to train.")

    return X, y


def build_pipelines() -> dict[str, Pipeline]:
    """Create preprocessing + classifier pipelines with class imbalance handling."""
    return {
        "Logistic Regression": Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                (
                    "classifier",
                    LogisticRegression(
                        max_iter=1000,
                        class_weight="balanced",
                        random_state=42,
                    ),
                ),
            ]
        ),
        "Random Forest": Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                (
                    "classifier",
                    RandomForestClassifier(
                        n_estimators=200,
                        max_depth=12,
                        min_samples_leaf=5,
                        class_weight="balanced",
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
    }


def evaluate_model(
    name: str,
    pipeline: Pipeline,
    X_val: pd.DataFrame,
    y_val: pd.Series,
) -> dict[str, Any]:
    """Evaluate a fitted pipeline on the held-out validation split."""
    y_pred = pipeline.predict(X_val)
    y_prob = pipeline.predict_proba(X_val)[:, 1]

    metrics = {
        "accuracy": float(accuracy_score(y_val, y_pred)),
        "precision": float(precision_score(y_val, y_pred, zero_division=0)),
        "recall": float(recall_score(y_val, y_pred, zero_division=0)),
        "f1_score": float(f1_score(y_val, y_pred, zero_division=0)),
        "roc_auc": float(roc_auc_score(y_val, y_prob)),
        "confusion_matrix": confusion_matrix(y_val, y_pred).tolist(),
    }

    print(f"\n=== {name} Validation Results ===")
    print(f"Accuracy : {metrics['accuracy']:.4f}")
    print(f"Precision: {metrics['precision']:.4f}")
    print(f"Recall   : {metrics['recall']:.4f}")
    print(f"F1-score : {metrics['f1_score']:.4f}")
    print(f"ROC-AUC  : {metrics['roc_auc']:.4f}")
    print("Confusion Matrix [[TN, FP], [FN, TP]]:", metrics["confusion_matrix"])
    print("\nClassification Report:")
    print(classification_report(y_val, y_pred, digits=4, zero_division=0))

    return metrics


def extract_global_importances(pipeline: Pipeline) -> dict[str, float]:
    """Extract normalized global feature importances from the fitted classifier."""
    clf = pipeline.named_steps["classifier"]
    if hasattr(clf, "feature_importances_"):
        raw = np.asarray(clf.feature_importances_, dtype=float)
    elif hasattr(clf, "coef_"):
        raw = np.abs(np.asarray(clf.coef_[0], dtype=float))
    else:
        raw = np.ones(len(FEATURE_COLUMNS), dtype=float)

    total = float(raw.sum()) or 1.0
    return {
        col: round(float(val / total), 6)
        for col, val in zip(FEATURE_COLUMNS, raw)
    }


def main() -> None:
    load_dotenv()

    mongodb_uri = os.getenv("MONGODB_URI", "").strip()
    if not mongodb_uri:
        raise RuntimeError(
            "MONGODB_URI is not set. Configure it in ai-service/.env before training."
        )

    db_name = os.getenv("DB_NAME", "fintrust").strip() or "fintrust"
    collection_name = (
        os.getenv("COLLECTION_NAME", "credit_risk_training").strip()
        or "credit_risk_training"
    )
    model_path = Path(os.getenv("MODEL_PATH", "models/credit_risk_model.pkl"))
    if not model_path.is_absolute():
        model_path = Path(__file__).resolve().parent / model_path

    print(f"Connecting to MongoDB Atlas ({db_name}.{collection_name})...")
    raw_df = load_training_dataframe(mongodb_uri, db_name, collection_name)
    print(f"Loaded {len(raw_df)} raw records.")

    X, y = validate_and_clean(raw_df)
    positive_rate = float(y.mean())
    print(
        f"Validated {len(X)} records | Excluded features: {', '.join(EXCLUDED_FEATURES)} | "
        f"Positive class rate: {positive_rate:.2%}"
    )

    # Stratified split BEFORE fitting any imputer or scaler to prevent data leakage
    X_train, X_val, y_train, y_val = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )
    print(f"Train split: {len(X_train)} rows | Validation split: {len(X_val)} rows")

    # Compute training-only medians for post-hoc baseline explanations
    training_medians = {
        col: float(X_train[col].median()) if pd.notna(X_train[col].median()) else 0.0
        for col in FEATURE_COLUMNS
    }

    pipelines = build_pipelines()
    results: dict[str, dict[str, Any]] = {}

    for name, pipeline in pipelines.items():
        print(f"\nTraining {name}...")
        pipeline.fit(X_train, y_train)
        results[name] = evaluate_model(name, pipeline, X_val, y_val)

    best_name = max(
        results.keys(),
        key=lambda n: (results[n]["roc_auc"], results[n]["f1_score"]),
    )
    best_pipeline = pipelines[best_name]
    best_metrics = results[best_name]

    artifact = {
        "pipeline": best_pipeline,
        "model_name": best_name,
        "feature_columns": FEATURE_COLUMNS,
        "excluded_features": EXCLUDED_FEATURES,
        "target_column": TARGET_COLUMN,
        "training_rows": int(len(X_train)),
        "validation_rows": int(len(X_val)),
        "positive_rate": round(positive_rate, 6),
        "metrics": best_metrics,
        "all_model_metrics": results,
        "global_importances": extract_global_importances(best_pipeline),
        "training_medians": training_medians,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, model_path)
    print(
        f"\nSelected model: {best_name} "
        f"(ROC-AUC={best_metrics['roc_auc']:.4f}, F1={best_metrics['f1_score']:.4f})"
    )
    print(f"Saved model artifact to: {model_path}")


if __name__ == "__main__":
    main()
