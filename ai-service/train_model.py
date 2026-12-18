"""
FinTrust / SmartLend AI Service — Multiclass Credit Risk Training Pipeline

Dataset: SmartLend_AI_Synthetic_Training_Dataset_10000.csv (synthetic INR loan data)
Target:  risk_category (ordered multiclass: Low=0, Medium=1, High=2)

Leakage & Fairness Safeguards:
- Strictly excludes `application_id`, `borrower_name`, and `annual_interest_rate_percent`
  (final offered APR is risk-based pricing unavailable before assessment).
- Recomputes `estimated_new_emi_inr` and `debt_to_income_ratio` from a fixed benchmark
  APR (default 12.0%, configurable via BENCHMARK_APR_PERCENT) plus the other 3 financial
  ratios deterministically so training and inference share identical pre-decision inputs.
- Splits stratified 80/20 BEFORE fitting any imputer, encoder, or scaler.
- Evaluates Logistic Regression, Random Forest, and Extra Trees with class balancing,
  plus explicit feature ablation comparing raw-only (12 features) vs. pre-decision with
  derived financial ratios (17 features).
"""

from __future__ import annotations

import argparse
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from pymongo import MongoClient
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import ExtraTreesClassifier, RandomForestClassifier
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
from sklearn.preprocessing import OrdinalEncoder, StandardScaler

DATASET_VERSION = "smartlend-synthetic-inr-v1-10000"
MODEL_VERSION = "smartlend-multiclass-v1"
DEFAULT_BENCHMARK_APR_PERCENT = 12.0

TARGET_COLUMN = "risk_category"
RISK_CLASSES: list[str] = ["Low", "Medium", "High"]
CLASS_TO_INDEX: dict[str, int] = {name: idx for idx, name in enumerate(RISK_CLASSES)}

EXCLUDED_FEATURES: list[str] = [
    "application_id",
    "borrower_name",
    "annual_interest_rate_percent",
]

REPAYMENT_HISTORY_ORDER: list[str] = ["Poor", "Fair", "Good", "Excellent"]
INCOME_STABILITY_ORDER: list[str] = ["Irregular", "Moderately Stable", "Stable"]
PREVIOUS_DEFAULT_ORDER: list[str] = ["No", "Yes"]

RAW_NUMERIC_FEATURES: list[str] = [
    "monthly_income_inr",
    "monthly_expenses_inr",
    "existing_monthly_emi_inr",
    "existing_loan_count",
    "late_payments_last_12_months",
    "employment_duration_months",
    "savings_balance_inr",
    "requested_loan_amount_inr",
    "loan_tenure_months",
]

CATEGORICAL_FEATURES: list[str] = [
    "repayment_history",
    "income_stability",
    "previous_default",
]

DERIVED_NUMERIC_FEATURES: list[str] = [
    "estimated_new_emi_inr",
    "debt_to_income_ratio",
    "expense_to_income_ratio",
    "loan_to_annual_income_ratio",
    "savings_to_loan_ratio",
]

RAW_12_FEATURES: list[str] = [*RAW_NUMERIC_FEATURES, *CATEGORICAL_FEATURES]
PREDECISION_17_FEATURES: list[str] = [
    *RAW_NUMERIC_FEATURES,
    *DERIVED_NUMERIC_FEATURES,
    *CATEGORICAL_FEATURES,
]

SYNTHETIC_DISCLAIMER = (
    "Prototype model trained exclusively on synthetic INR loan data "
    f"({DATASET_VERSION}). Outputs support review workflows only and are "
    "not independently validated for real-world lending decisions."
)


def compute_emi_vectorized(
    principal: pd.Series,
    annual_rate_percent: float,
    tenure_months: pd.Series,
) -> pd.Series:
    """Standard reducing-balance monthly EMI rounded to nearest rupee."""
    p = np.maximum(principal.astype(float), 0.0)
    n = np.maximum(tenure_months.astype(float), 1.0)
    r = float(annual_rate_percent) / 100.0 / 12.0
    if r <= 0.0:
        return np.round(p / n)
    factor = np.power(1.0 + r, n)
    return np.round(p * r * factor / (factor - 1.0))


def compute_derived_columns(
    df: pd.DataFrame,
    benchmark_apr_percent: float,
) -> pd.DataFrame:
    """Deterministically compute the 5 derived financial features server-side."""
    out = df.copy()
    income = out["monthly_income_inr"].astype(float).clip(lower=1.0)
    expenses = out["monthly_expenses_inr"].astype(float).clip(lower=0.0)
    existing_emi = out["existing_monthly_emi_inr"].astype(float).clip(lower=0.0)
    savings = out["savings_balance_inr"].astype(float).clip(lower=0.0)
    amount = out["requested_loan_amount_inr"].astype(float).clip(lower=1.0)
    tenure = out["loan_tenure_months"].astype(float).clip(lower=1.0)

    new_emi = compute_emi_vectorized(amount, benchmark_apr_percent, tenure)
    out["estimated_new_emi_inr"] = new_emi
    out["debt_to_income_ratio"] = np.round((existing_emi + new_emi) / income, 4)
    out["expense_to_income_ratio"] = np.round(expenses / income, 4)
    out["loan_to_annual_income_ratio"] = np.round(amount / (income * 12.0), 4)
    out["savings_to_loan_ratio"] = np.round(savings / amount, 4)
    return out


def load_from_mongodb(mongodb_uri: str, db_name: str, collection_name: str) -> pd.DataFrame:
    projection: dict[str, int] = {"_id": 0, TARGET_COLUMN: 1}
    for col in [*RAW_NUMERIC_FEATURES, *CATEGORICAL_FEATURES]:
        projection[col] = 1
    client = MongoClient(mongodb_uri, serverSelectionTimeoutMS=10_000)
    try:
        rows = list(client[db_name][collection_name].find({}, projection))
    finally:
        client.close()
    if not rows:
        raise ValueError(
            f"No records found in '{db_name}.{collection_name}'. "
            "Import the SmartLend synthetic dataset first or pass --csv."
        )
    return pd.DataFrame(rows)


def validate_and_prepare(
    raw_df: pd.DataFrame,
    benchmark_apr_percent: float,
) -> tuple[pd.DataFrame, pd.Series, dict[str, Any]]:
    """
    Drop excluded/leakage columns, validate raw inputs & target categories,
    and deterministically recompute derived ratios using the benchmark APR.
    """
    df = raw_df.drop(
        columns=[c for c in EXCLUDED_FEATURES if c in raw_df.columns],
        errors="ignore",
    ).copy()

    if TARGET_COLUMN not in df.columns:
        raise ValueError(f"Missing target column '{TARGET_COLUMN}' in training data.")

    df[TARGET_COLUMN] = df[TARGET_COLUMN].astype(str).str.strip()
    valid_target = df[TARGET_COLUMN].isin(RISK_CLASSES)
    dropped = int((~valid_target).sum())
    if dropped:
        print(f"Dropped {dropped} row(s) with invalid {TARGET_COLUMN}.")
    df = df.loc[valid_target].copy()

    for col in RAW_NUMERIC_FEATURES:
        if col not in df.columns:
            raise ValueError(f"Missing required numeric feature '{col}'.")
        df[col] = pd.to_numeric(df[col], errors="coerce")
        df.loc[df[col] < 0, col] = np.nan

    for col in CATEGORICAL_FEATURES:
        if col not in df.columns:
            raise ValueError(f"Missing required categorical feature '{col}'.")
        df[col] = df[col].astype(str).str.strip()
        df.loc[df[col].isin(["", "nan", "None", "NA", "null"]), col] = np.nan

    df = df.replace([np.inf, -np.inf], np.nan)
    df = compute_derived_columns(df, benchmark_apr_percent)

    y = df[TARGET_COLUMN].map(CLASS_TO_INDEX).astype(int)
    if y.nunique() < len(RISK_CLASSES):
        raise ValueError(f"Target variable must contain all classes: {RISK_CLASSES}.")

    class_distribution = {
        cls: {
            "count": int((y == idx).sum()),
            "pct": round(float((y == idx).mean() * 100.0), 2),
        }
        for idx, cls in enumerate(RISK_CLASSES)
    }

    zero_loans_with_emi = int(
        ((df["existing_loan_count"] == 0) & (df["existing_monthly_emi_inr"] > 0)).sum()
    )
    quality_notes = {
        "rows_total": int(len(df)),
        "missing_values_raw": int(df[RAW_12_FEATURES].isna().sum().sum()),
        "existing_loan_count_zero_with_positive_emi": zero_loans_with_emi,
        "excluded_for_leakage_or_id": EXCLUDED_FEATURES,
        "benchmark_apr_percent": float(benchmark_apr_percent),
    }

    return df[PREDECISION_17_FEATURES].copy(), y, {
        "class_distribution": class_distribution,
        "quality_notes": quality_notes,
    }


def make_preprocessor(
    numeric_cols: list[str],
    scale_numeric: bool,
) -> ColumnTransformer:
    num_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scaler", StandardScaler()))

    cat_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            (
                "encoder",
                OrdinalEncoder(
                    categories=[
                        REPAYMENT_HISTORY_ORDER,
                        INCOME_STABILITY_ORDER,
                        PREVIOUS_DEFAULT_ORDER,
                    ],
                    handle_unknown="use_encoded_value",
                    unknown_value=-1,
                ),
            ),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", Pipeline(steps=num_steps), numeric_cols),
            ("cat", cat_pipe, CATEGORICAL_FEATURES),
        ],
        remainder="drop",
    )


def build_candidate_pipelines(numeric_cols: list[str]) -> dict[str, Pipeline]:
    return {
        "Logistic Regression": Pipeline(
            steps=[
                ("preprocessor", make_preprocessor(numeric_cols, scale_numeric=True)),
                (
                    "classifier",
                    LogisticRegression(
                        max_iter=1500,
                        class_weight="balanced",
                        random_state=42,
                    ),
                ),
            ]
        ),
        "Random Forest": Pipeline(
            steps=[
                ("preprocessor", make_preprocessor(numeric_cols, scale_numeric=False)),
                (
                    "classifier",
                    RandomForestClassifier(
                        n_estimators=300,
                        max_depth=14,
                        min_samples_leaf=4,
                        class_weight="balanced",
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
        "Extra Trees": Pipeline(
            steps=[
                ("preprocessor", make_preprocessor(numeric_cols, scale_numeric=False)),
                (
                    "classifier",
                    ExtraTreesClassifier(
                        n_estimators=300,
                        max_depth=16,
                        min_samples_leaf=3,
                        class_weight="balanced",
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
    }


def evaluate_multiclass(
    pipeline: Pipeline,
    X_val: pd.DataFrame,
    y_val: pd.Series,
) -> dict[str, Any]:
    y_pred = pipeline.predict(X_val)
    y_prob = pipeline.predict_proba(X_val)

    per_class: dict[str, dict[str, float | int]] = {}
    prec_list = precision_score(y_val, y_pred, labels=[0, 1, 2], average=None, zero_division=0)
    rec_list = recall_score(y_val, y_pred, labels=[0, 1, 2], average=None, zero_division=0)
    f1_list = f1_score(y_val, y_pred, labels=[0, 1, 2], average=None, zero_division=0)
    for idx, cls in enumerate(RISK_CLASSES):
        per_class[cls] = {
            "precision": round(float(prec_list[idx]), 4),
            "recall": round(float(rec_list[idx]), 4),
            "f1_score": round(float(f1_list[idx]), 4),
            "support": int((y_val == idx).sum()),
        }

    return {
        "accuracy": round(float(accuracy_score(y_val, y_pred)), 4),
        "macro_precision": round(float(precision_score(y_val, y_pred, average="macro", zero_division=0)), 4),
        "macro_recall": round(float(recall_score(y_val, y_pred, average="macro", zero_division=0)), 4),
        "macro_f1": round(float(f1_score(y_val, y_pred, average="macro", zero_division=0)), 4),
        "weighted_f1": round(float(f1_score(y_val, y_pred, average="weighted", zero_division=0)), 4),
        "roc_auc_ovr_macro": round(
            float(roc_auc_score(y_val, y_prob, multi_class="ovr", average="macro")), 4
        ),
        "roc_auc_ovr_weighted": round(
            float(roc_auc_score(y_val, y_prob, multi_class="ovr", average="weighted")), 4
        ),
        "per_class": per_class,
        "confusion_matrix": confusion_matrix(y_val, y_pred, labels=[0, 1, 2]).tolist(),
        "classification_report": classification_report(
            y_val,
            y_pred,
            labels=[0, 1, 2],
            target_names=RISK_CLASSES,
            digits=4,
            zero_division=0,
        ),
    }


def extract_global_importances(
    pipeline: Pipeline,
    feature_columns: list[str],
    numeric_cols: list[str],
) -> dict[str, float]:
    ordered_cols = [*numeric_cols, *CATEGORICAL_FEATURES]
    clf = pipeline.named_steps["classifier"]
    if hasattr(clf, "feature_importances_"):
        raw = np.asarray(clf.feature_importances_, dtype=float)
    elif hasattr(clf, "coef_"):
        raw = np.mean(np.abs(np.asarray(clf.coef_, dtype=float)), axis=0)
    else:
        raw = np.ones(len(ordered_cols), dtype=float)

    total = float(raw.sum()) or 1.0
    mapped = {col: round(float(val / total), 6) for col, val in zip(ordered_cols, raw)}
    return {col: mapped.get(col, 0.0) for col in feature_columns}


def compute_training_baselines(X_train: pd.DataFrame, feature_columns: list[str]) -> dict[str, Any]:
    baselines: dict[str, Any] = {}
    for col in feature_columns:
        if col in CATEGORICAL_FEATURES:
            mode_vals = X_train[col].dropna().mode()
            baselines[col] = str(mode_vals.iloc[0]) if not mode_vals.empty else (
                "Good" if col == "repayment_history" else "Stable" if col == "income_stability" else "No"
            )
        else:
            med = X_train[col].median()
            baselines[col] = float(med) if pd.notna(med) else 0.0
    return baselines


def main() -> None:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Train SmartLend multiclass credit risk model.")
    parser.add_argument("--csv", type=str, default="", help="Optional path to training CSV file.")
    parser.add_argument(
        "--benchmark-apr",
        type=float,
        default=float(os.getenv("BENCHMARK_APR_PERCENT", str(DEFAULT_BENCHMARK_APR_PERCENT))),
        help="Fixed pre-decision benchmark APR used to compute derived EMI & DTI (default: 12.0).",
    )
    args = parser.parse_args()

    model_path = Path(os.getenv("MODEL_PATH", "models/credit_risk_model.pkl"))
    if not model_path.is_absolute():
        model_path = Path(__file__).resolve().parent / model_path

    if args.csv:
        csv_path = Path(args.csv)
        print(f"Loading training dataset from CSV: {csv_path}...")
        raw_df = pd.read_csv(csv_path)
        source_label = f"csv:{csv_path.name}"
    else:
        mongodb_uri = os.getenv("MONGODB_URI", "").strip()
        if not mongodb_uri:
            raise RuntimeError("Set MONGODB_URI in ai-service/.env or pass --csv <path>.")
        db_name = os.getenv("DB_NAME", "fintrust").strip() or "fintrust"
        collection_name = os.getenv("COLLECTION_NAME", "credit_risk_training").strip() or "credit_risk_training"
        print(f"Loading training dataset from MongoDB Atlas ({db_name}.{collection_name})...")
        raw_df = load_from_mongodb(mongodb_uri, db_name, collection_name)
        source_label = f"mongodb:{db_name}.{collection_name}"

    X_full, y, dataset_summary = validate_and_prepare(raw_df, args.benchmark_apr)
    print(f"Validated {len(X_full)} rows | Excluded: {', '.join(EXCLUDED_FEATURES)}")
    print(f"Class distribution (Low, Medium, High): {dataset_summary['class_distribution']}")

    # Stratified split BEFORE fitting any preprocessor/imputation/scaler
    X_train_full, X_val_full, y_train, y_val = train_test_split(
        X_full,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    feature_sets: dict[str, tuple[list[str], list[str]]] = {
        "raw_12": (RAW_12_FEATURES, RAW_NUMERIC_FEATURES),
        "predecision_17": (PREDECISION_17_FEATURES, [*RAW_NUMERIC_FEATURES, *DERIVED_NUMERIC_FEATURES]),
    }

    ablation_results: dict[str, dict[str, Any]] = {}
    all_candidates: list[tuple[str, str, Pipeline, dict[str, Any], list[str], list[str]]] = []

    for set_name, (cols, num_cols) in feature_sets.items():
        print(f"\n=== Feature Set: {set_name} ({len(cols)} features) ===")
        pipelines = build_candidate_pipelines(num_cols)
        set_results: dict[str, Any] = {}
        for model_name, pipeline in pipelines.items():
            pipeline.fit(X_train_full[cols], y_train)
            metrics = evaluate_multiclass(pipeline, X_val_full[cols], y_val)
            set_results[model_name] = {k: v for k, v in metrics.items() if k != "classification_report"}
            all_candidates.append((set_name, model_name, pipeline, metrics, cols, num_cols))
            print(
                f"  {model_name:20s} | macro-F1={metrics['macro_f1']:.4f} | "
                f"weighted-F1={metrics['weighted_f1']:.4f} | "
                f"OVR-ROC-AUC={metrics['roc_auc_ovr_macro']:.4f}"
            )
        ablation_results[set_name] = set_results

    # Select best model & feature set by macro-F1 then multiclass OVR ROC-AUC
    best_set, best_name, best_pipeline, best_metrics, best_cols, best_num_cols = max(
        all_candidates,
        key=lambda item: (item[3]["macro_f1"], item[3]["roc_auc_ovr_macro"]),
    )

    print(f"\nSelected: {best_name} on '{best_set}' ({len(best_cols)} features)")
    print(best_metrics["classification_report"])
    print("Confusion Matrix (rows=actual [Low,Medium,High], cols=pred [Low,Medium,High]):")
    print(best_metrics["confusion_matrix"])

    artifact = {
        "pipeline": best_pipeline,
        "model_name": best_name,
        "model_version": MODEL_VERSION,
        "dataset_version": DATASET_VERSION,
        "data_source": source_label,
        "feature_set": best_set,
        "feature_columns": best_cols,
        "numeric_features": best_num_cols,
        "categorical_features": CATEGORICAL_FEATURES,
        "derived_features": DERIVED_NUMERIC_FEATURES if best_set == "predecision_17" else [],
        "excluded_features": EXCLUDED_FEATURES,
        "target_column": TARGET_COLUMN,
        "class_names": RISK_CLASSES,
        "benchmark_apr_percent": float(args.benchmark_apr),
        "training_rows": int(len(X_train_full)),
        "validation_rows": int(len(X_val_full)),
        "class_distribution": dataset_summary["class_distribution"],
        "quality_notes": dataset_summary["quality_notes"],
        "metrics": {k: v for k, v in best_metrics.items() if k != "classification_report"},
        "ablation_results": ablation_results,
        "global_importances": extract_global_importances(best_pipeline, best_cols, best_num_cols),
        "training_baselines": compute_training_baselines(X_train_full, best_cols),
        "synthetic_disclaimer": SYNTHETIC_DISCLAIMER,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, model_path)
    print(f"Saved artifact to: {model_path}")


if __name__ == "__main__":
    main()
