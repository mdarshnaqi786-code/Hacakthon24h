"""
Build-time and post-training verification for SmartLend AI Service.

Loads the exact saved model artifact (`MODEL_PATH`), verifies metadata and the
fixed 12.0% benchmark APR ratio math, exercises FastAPI `/health`, `/metrics`,
and `/predict` across Low, Medium, and High borrower profiles, and confirms
that client-submitted derived ratios or `annual_interest_rate_percent` are
strictly rejected (HTTP 422).
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

import app as service_app

EXPECTED_CLASS_ORDER = ["Low", "Medium", "High"]
EXPECTED_APR = float(os.getenv("BENCHMARK_APR_PERCENT", "12.0"))


def expected_emi(principal: float, apr: float, tenure_months: int) -> float:
    r = apr / 100.0 / 12.0
    if r <= 0:
        return round(principal / tenure_months)
    factor = (1.0 + r) ** tenure_months
    return round(principal * r * factor / (factor - 1.0))


def main() -> None:
    model_path = Path(os.getenv("MODEL_PATH", "models/credit_risk_model.pkl"))
    if not model_path.is_absolute():
        model_path = Path(__file__).resolve().parent / model_path
    assert model_path.exists(), f"Missing model artifact at {model_path}"

    with TestClient(service_app.app) as client:
        # 1. /health
        health_res = client.get("/health")
        assert health_res.status_code == 200, f"/health failed: {health_res.text}"
        health = health_res.json()
        assert health["status"] == "ok", f"Unexpected health status: {health}"
        assert health["model_loaded"] is True
        assert health["class_order"] == EXPECTED_CLASS_ORDER
        assert "annual_interest_rate_percent" in health["excluded_features"]

        # 2. /metrics
        metrics_res = client.get("/metrics")
        assert metrics_res.status_code == 200, f"/metrics failed: {metrics_res.text}"
        metrics = metrics_res.json()
        assert metrics["benchmark_apr_percent"] == EXPECTED_APR, (
            f"Expected benchmark_apr_percent={EXPECTED_APR}, got {metrics['benchmark_apr_percent']}"
        )
        m = metrics["metrics"]
        assert isinstance(m["confusion_matrix"], list) and len(m["confusion_matrix"]) == 3
        assert all(len(row) == 3 for row in m["confusion_matrix"])
        assert set(m["per_class"].keys()) == set(EXPECTED_CLASS_ORDER)
        assert "raw_12" in metrics["ablation_results"]
        assert "predecision_17" in metrics["ablation_results"]

        print(
            f"[verify] Loaded {metrics['model_name']} ({metrics['model_version']}) "
            f"on '{metrics['feature_set']}' | dataset={metrics['dataset_version']}"
        )
        print(
            f"[verify] macro_f1={m['macro_f1']} weighted_f1={m['weighted_f1']} "
            f"roc_auc_ovr_macro={m['roc_auc_ovr_macro']}"
        )

        # 3. Verify Low, Medium, High profile predictions & derived ratio parity
        profiles = {
            "Low": {
                "monthly_income_inr": 120000,
                "monthly_expenses_inr": 25000,
                "existing_monthly_emi_inr": 0,
                "existing_loan_count": 0,
                "repayment_history": "Excellent",
                "late_payments_last_12_months": 0,
                "previous_default": "No",
                "income_stability": "Stable",
                "employment_duration_months": 72,
                "savings_balance_inr": 450000,
                "requested_loan_amount_inr": 100000,
                "loan_tenure_months": 24,
            },
            "Medium": {
                "monthly_income_inr": 52000,
                "monthly_expenses_inr": 27000,
                "existing_monthly_emi_inr": 7500,
                "existing_loan_count": 2,
                "repayment_history": "Fair",
                "late_payments_last_12_months": 1,
                "previous_default": "No",
                "income_stability": "Moderately Stable",
                "employment_duration_months": 24,
                "savings_balance_inr": 45000,
                "requested_loan_amount_inr": 220000,
                "loan_tenure_months": 24,
            },
            "High": {
                "monthly_income_inr": 28000,
                "monthly_expenses_inr": 20000,
                "existing_monthly_emi_inr": 11000,
                "existing_loan_count": 4,
                "repayment_history": "Poor",
                "late_payments_last_12_months": 5,
                "previous_default": "Yes",
                "income_stability": "Irregular",
                "employment_duration_months": 6,
                "savings_balance_inr": 2000,
                "requested_loan_amount_inr": 450000,
                "loan_tenure_months": 12,
            },
        }

        for expected_band, payload in profiles.items():
            res = client.post("/predict", json=payload)
            assert res.status_code == 200, f"/predict ({expected_band}) failed: {res.text}"
            body = res.json()
            assert body["class_order"] == EXPECTED_CLASS_ORDER
            assert body["risk"] in EXPECTED_CLASS_ORDER
            prob_sum = sum(body["class_probabilities"].values())
            assert math.isclose(prob_sum, 1.0, abs_tol=0.01), (
                f"Probabilities do not sum to ~1.0: {body['class_probabilities']}"
            )
            assert body["derived_metrics"]["benchmark_apr_percent"] == EXPECTED_APR
            calc_emi = expected_emi(
                payload["requested_loan_amount_inr"],
                EXPECTED_APR,
                payload["loan_tenure_months"],
            )
            assert body["derived_metrics"]["estimated_new_emi_inr"] == calc_emi, (
                f"EMI mismatch: got {body['derived_metrics']['estimated_new_emi_inr']}, expected {calc_emi}"
            )
            print(
                f"[verify] {expected_band:6s} profile -> predicted={body['risk']:6s} "
                f"probs={body['class_probabilities']} emi={calc_emi}"
            )

        # 4. Reject client-submitted derived ratios & post-decision APR
        bad_derived = {**profiles["Low"], "debt_to_income_ratio": 0.1}
        assert client.post("/predict", json=bad_derived).status_code == 422, (
            "Expected HTTP 422 when client submits debt_to_income_ratio"
        )
        bad_apr = {**profiles["Low"], "annual_interest_rate_percent": 15.0}
        assert client.post("/predict", json=bad_apr).status_code == 422, (
            "Expected HTTP 422 when client submits annual_interest_rate_percent"
        )
        print("[verify] Confirmed HTTP 422 rejection of client-submitted derived ratios and annual_interest_rate_percent.")


if __name__ == "__main__":
    main()
    sys.exit(0)
