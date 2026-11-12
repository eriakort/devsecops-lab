# Hardened ShopFast image (see solutions/04)
# Slim, supported base image. For production, also pin by digest: python:3.12-slim@sha256:...
FROM python:3.12-slim

# Only what the app needs: ping for /ping. No editors, no netcat.
RUN apt-get update \
 && apt-get install -y --no-install-recommends iputils-ping \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py config.py ./

# Dedicated unprivileged user (numeric UID so Kubernetes can verify runAsNonRoot)
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin appuser
USER 10001

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOST=0.0.0.0
EXPOSE 5000
CMD ["python", "app.py"]
