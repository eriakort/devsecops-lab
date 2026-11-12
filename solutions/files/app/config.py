# Application configuration - values come from the environment (a Kubernetes
# Secret in the cluster), never from source code.
import os

DB_HOST = os.environ.get("DB_HOST", "db.shopfast.internal")
DB_USER = os.environ.get("DB_USER", "shopfast_app")
DB_PASSWORD = os.environ.get("DB_PASSWORD")

# Token for the /admin endpoint. If unset, /admin is disabled (fail closed).
API_TOKEN = os.environ.get("API_TOKEN")
