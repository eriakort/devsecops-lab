#!/usr/bin/env bash
# SIMULATION for ticket 02: a developer commits a cloud access key, then "removes" it
# in a second commit. The key is FAKE and generated randomly on your machine; it never
# leaves your codespace unless you push this branch (don't - see the ticket).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .lab

branch="feature/s3-export"
if git show-ref --quiet "refs/heads/$branch"; then
  echo "Branch $branch already exists - incident already started. Open tickets/02-leaked-key-incident.md"
  exit 0
fi

# AWS-style key ID: 'AKIA' + 16 chars from A-Z and 2-7 (the format real ones use)
key_id="$(python3 -c 'import secrets; print("AKIA" + "".join(secrets.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567") for _ in range(16)))')"
secret="$(python3 -c 'import secrets, string; print("".join(secrets.choice(string.ascii_letters + string.digits + "/+") for _ in range(40)))')"
echo "$key_id" > .lab/leaked-key-id

start="$(git rev-parse --abbrev-ref HEAD)"
git checkout -q -b "$branch"

cat > app/export.py <<EOF
"""Nightly export of orders to S3 (work in progress)."""
AWS_ACCESS_KEY_ID = "$key_id"
AWS_SECRET_ACCESS_KEY = "$secret"
BUCKET = "shopfast-order-exports"
EOF
git add app/export.py
git -c user.name="Sam Dev" -c user.email="sam.dev@shopfast.example" \
  commit -q -m "Add S3 export job"

sed -i 's/^AWS_ACCESS_KEY_ID = .*/AWS_ACCESS_KEY_ID = os.environ["AWS_ACCESS_KEY_ID"]/; s/^AWS_SECRET_ACCESS_KEY = .*/AWS_SECRET_ACCESS_KEY = os.environ["AWS_SECRET_ACCESS_KEY"]/' app/export.py
sed -i '1a import os' app/export.py
git add app/export.py
git -c user.name="Sam Dev" -c user.email="sam.dev@shopfast.example" \
  commit -q -m "Use env vars instead"

git checkout -q "$start"
echo
echo "INCIDENT STARTED."
echo "An alert says a cloud key may have been committed on branch '$branch'."
echo "Open tickets/02-leaked-key-incident.md to begin."
