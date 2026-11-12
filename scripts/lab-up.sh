#!/usr/bin/env bash
# Creates the local Kubernetes cluster (if needed), builds the ShopFast image,
# loads it into the cluster and deploys everything in k8s/.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! kind get clusters 2>/dev/null | grep -qx lab; then
  echo ">> Creating kind cluster 'lab' (takes 1-3 minutes)"
  kind create cluster --config kind-config.yaml
fi

echo ">> Building image (tagged shopfast:latest and shopfast:1.0)"
docker build -t shopfast:latest -t shopfast:1.0 app/

echo ">> Loading image into the cluster"
kind load docker-image shopfast:latest shopfast:1.0 --name lab

echo ">> Deploying manifests"
kubectl apply -f k8s/
if ls policies/*.yaml >/dev/null 2>&1 && kubectl get crd clusterpolicies.kyverno.io >/dev/null 2>&1; then
  kubectl apply -f policies/
fi

# Restart so a rebuilt image is picked up
kubectl -n shopfast rollout restart deployment/shopfast >/dev/null
kubectl -n shopfast rollout status deployment/shopfast --timeout=180s
kubectl -n shopfast rollout status deployment/payments --timeout=180s

echo
echo "Lab is up. Try:"
echo "  kubectl get pods -A"
echo "  kubectl -n shopfast port-forward svc/shopfast 8080:80   (then: curl localhost:8080/health)"
