#!/usr/bin/env bash
# Deletes the cluster completely. Your files are NOT touched.
# Run ./scripts/lab-up.sh afterwards for a fresh cluster.
set -euo pipefail
kind delete cluster --name lab
echo "Cluster deleted. Run ./scripts/lab-up.sh to start again."
