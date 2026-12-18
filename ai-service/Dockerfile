# SmartLend AI Service — Google Cloud Run Dockerfile
#
# Builds self-contained 3-class credit risk microservice (`Low`, `Medium`, `High`).
# Trains the actual Scikit-learn pipeline from the bundled SmartLend CSV using the
# fixed 12.0% benchmark APR, verifies Low/Medium/High inference & API contracts at
# build time, and serves FastAPI via uvicorn on $PORT (Cloud Run default: 8080).

FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080 \
    MODEL_PATH=models/credit_risk_model.pkl \
    BENCHMARK_APR_PERCENT=12.0 \
    DATASET_CSV=data/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv

WORKDIR /app

# Install Python ML & API dependencies first for layer caching
COPY requirements.txt ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# Copy service code and synthetic training dataset
COPY app.py train_model.py verify_model.py ./
COPY data/ ./data/

# Train model with fixed 12.0% benchmark APR & run strict build-time verification
# so an invalid or mismatched artifact can never be deployed to Cloud Run.
RUN python train_model.py --csv "${DATASET_CSV}" --benchmark-apr "${BENCHMARK_APR_PERCENT}" \
    && python verify_model.py

# Run as non-root user in production
RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8080

CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080}"]
