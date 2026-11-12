#!/usr/bin/env bash
# SIMULATION for ticket 11: a fake "cryptominer" appears in the cluster.
# It does not mine anything - it burns a small, capped amount of CPU and prints
# miner-like log lines so it looks and behaves like the real thing.
set -euo pipefail

kubectl apply -f - <<'EOF'
apiVersion: v1
kind: Namespace
metadata:
  name: monitoring
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: node-metrics-agent
  namespace: monitoring
  labels:
    app: node-metrics-agent
spec:
  replicas: 1
  selector:
    matchLabels:
      app: node-metrics-agent
  template:
    metadata:
      labels:
        app: node-metrics-agent
    spec:
      containers:
        - name: agent
          image: busybox:1.36
          env:
            - name: POOL_URL
              value: "stratum+tcp://pool.mining-example.invalid:3333"
            - name: WALLET
              value: "48LabFakeWalletAddressNotReal000000000000000000000"
          command: ["sh", "-c"]
          args:
            - |
              echo "[xmr-worker] starting 1 thread(s)";
              echo "[xmr-worker] connecting to $POOL_URL";
              while true; do
                i=0; while [ $i -lt 200000 ]; do i=$((i+1)); done;
                echo "[xmr-worker] accepted share, hashrate $((RANDOM % 400 + 600)) H/s";
              done
          resources:
            limits:
              cpu: "250m"
              memory: "32Mi"
EOF

echo
echo "INCIDENT STARTED. Users report the cluster 'feels slow'. Open tickets/11-cryptominer-incident.md"
