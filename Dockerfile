FROM python:3.13.18-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN /usr/local/bin/python -m pip install --no-cache-dir -r backend/requirements.txt \
    && groupadd --gid 10001 docflow \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin docflow

COPY backend/app/ backend/app/
COPY frontend/public/samples/*.pdf frontend/public/samples/

USER docflow:docflow
CMD ["/bin/sh", "-c", "exec /usr/local/bin/python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port \"${PORT:-8000}\" --workers 1 --no-proxy-headers --no-access-log"]
