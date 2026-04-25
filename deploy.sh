#!/usr/bin/env bash
set -euo pipefail

PROJECT="hack2skill-promptwar"
REGION="us-central1"
S1_SVC="neuropilot-s1"
S2_SVC="neuropilot-s2"
SA_NAME="neuropilot-sa"
SA_EMAIL="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"
REPO="us-central1-docker.pkg.dev/${PROJECT}/neuropilot"
SECRET_NAME="neuropilot-internal-secret"
INTERNAL_SECRET=$(python3 -c "import secrets; print(secrets.token_hex(32))")

echo "▶ Project: ${PROJECT}"
gcloud config set project "${PROJECT}"

echo "▶ Enabling APIs…"
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  firestore.googleapis.com \
  bigquery.googleapis.com \
  language.googleapis.com \
  translate.googleapis.com \
  aiplatform.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  --quiet

echo "▶ Creating Artifact Registry repo…"
gcloud artifacts repositories create neuropilot \
  --repository-format=docker \
  --location="${REGION}" \
  --quiet 2>/dev/null || true

echo "▶ Creating service account…"
gcloud iam service-accounts create "${SA_NAME}" \
  --display-name="NeuroPilot Service Account" \
  --quiet 2>/dev/null || true

for ROLE in \
  roles/datastore.user \
  roles/bigquery.dataEditor \
  roles/bigquery.jobUser \
  roles/aiplatform.user \
  roles/cloudtranslate.user \
  roles/cloudlanguage.user \
  roles/secretmanager.secretAccessor; do
  gcloud projects add-iam-policy-binding "${PROJECT}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" \
    --quiet
done

echo "▶ Storing internal secret…"
echo -n "${INTERNAL_SECRET}" | gcloud secrets create "${SECRET_NAME}" \
  --data-file=- --quiet 2>/dev/null || \
echo -n "${INTERNAL_SECRET}" | gcloud secrets versions add "${SECRET_NAME}" \
  --data-file=- --quiet

echo "▶ Building frontend…"
cd frontend
npm ci --silent
NEXT_PUBLIC_API_URL="https://${S1_SVC}-$(gcloud projects describe ${PROJECT} --format='value(projectNumber)')-uc.a.run.app" \
  npm run build
cd ..

echo "▶ Copying frontend static export into service1/static…"
rm -rf service1/static
cp -r frontend/out service1/static

echo "▶ Building Service 2 image…"
gcloud builds submit ./service2 \
  --tag="${REPO}/${S2_SVC}:latest" \
  --quiet

echo "▶ Deploying Service 2…"
gcloud run deploy "${S2_SVC}" \
  --image="${REPO}/${S2_SVC}:latest" \
  --region="${REGION}" \
  --service-account="${SA_EMAIL}" \
  --memory=1Gi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=3 \
  --no-allow-unauthenticated \
  --set-env-vars="GOOGLE_CLOUD_PROJECT=${PROJECT},VERTEX_LOCATION=${REGION}" \
  --set-secrets="INTERNAL_SECRET=${SECRET_NAME}:latest" \
  --quiet

S2_URL=$(gcloud run services describe "${S2_SVC}" --region="${REGION}" --format="value(status.url)")
echo "✓ Service 2: ${S2_URL}"

echo "▶ Building Service 1 image…"
gcloud builds submit ./service1 \
  --tag="${REPO}/${S1_SVC}:latest" \
  --quiet

echo "▶ Deploying Service 1…"
gcloud run deploy "${S1_SVC}" \
  --image="${REPO}/${S1_SVC}:latest" \
  --region="${REGION}" \
  --service-account="${SA_EMAIL}" \
  --memory=2Gi \
  --cpu=2 \
  --min-instances=1 \
  --max-instances=5 \
  --allow-unauthenticated \
  --set-env-vars="GOOGLE_CLOUD_PROJECT=${PROJECT},VERTEX_LOCATION=${REGION},SERVICE2_URL=${S2_URL}" \
  --set-secrets="INTERNAL_SECRET=${SECRET_NAME}:latest" \
  --quiet

S1_URL=$(gcloud run services describe "${S1_SVC}" --region="${REGION}" --format="value(status.url)")
echo ""
echo "✅ Deployment complete!"
echo "   NeuroPilot → ${S1_URL}"
