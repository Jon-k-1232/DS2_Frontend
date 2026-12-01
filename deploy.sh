#!/bin/bash
set -e
# a failing `git archive | docker build` must stop the deploy, not just a failing docker
set -o pipefail

AWS_REGION="us-west-2"
AWS_PROFILE="JKA_JonKimmel_Admin"
CLUSTER="ds2-prod-ecs-cluster"
SERVICE="ds2-prod-frontend-service"
ECR_REPO="ds2-prod-frontend"

echo "=== DS2 Frontend Deploy ==="

# Work from this checkout's root, whatever directory the script was started from, and pin the commit once.
# The gate verifies exactly this SHA and the image is built from an archive of exactly this SHA, so an edit,
# checkout or new commit after this point cannot change what ships.
cd "$(dirname "$0")"
# Ignore local replace refs (refs/replace/*) for every git call below: the gate, the tag and git archive must all
# see the original objects of $SHA, not substitutes that a replace ref can swap in.
export GIT_NO_REPLACE_OBJECTS=1
SHA=$(git rev-parse HEAD)

bash scripts/release/require-deploy-gate.sh --sha "$SHA" || { echo "Refusing to deploy: CI must pass for this exact commit."; exit 1; }

# Get account ID
ACCOUNT_ID=$(/usr/local/aws-cli/aws sts get-caller-identity --query Account --output text --profile $AWS_PROFILE)
ECR_URI="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"

echo "  Account:  $ACCOUNT_ID"
echo "  ECR:      $ECR_URI"
echo "  Cluster:  $CLUSTER"
echo "  Service:  $SERVICE"
echo ""

# Login to ECR
echo "[1/4] Logging into ECR..."
/usr/local/aws-cli/aws ecr get-login-password --region $AWS_REGION --profile $AWS_PROFILE | \
  docker login --username AWS --password-stdin ${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com

# Determine version tag — git SHA + UTC timestamp so we can revert by retargeting
# the ECS task def to a prior tag. Both `:<version>` and `:latest` get pushed; ECS
# tracks `:latest` but the immutable version tag stays in ECR for rollback.
GIT_SHA=$(git rev-parse --short "$SHA")
TIMESTAMP=$(date -u +%Y%m%d-%H%M%S)
VERSION_TAG="${TIMESTAMP}-${GIT_SHA}"
echo "  Version:  $VERSION_TAG"
echo ""

# Build from an immutable snapshot of the gated commit, not from the working tree: git archive contains
# only tracked files of $SHA (no git-ignored files such as public/env, no later edits). docker reads the
# tar from stdin as the build context; the Dockerfile at the repo root is used.
echo "[2/4] Building image..."
git archive --format=tar "$SHA" | docker build --platform linux/amd64 --no-cache \
  --build-arg REACT_APP_ENV=production \
  --build-arg REACT_APP_API_PROD_ENDPOINT=https://ds2.kimmeloffice.com/ds2_backend \
  --build-arg REACT_APP_GOOGLE_CLIENT_ID=416134646597-hbvabo1pq1e2g92c4edm22altec6pmt3.apps.googleusercontent.com \
  -t "${ECR_REPO}:${VERSION_TAG}" -
docker tag ${ECR_REPO}:${VERSION_TAG} ${ECR_REPO}:latest

# Push (both tags so ECR keeps a versioned history for rollback)
echo "[3/4] Pushing to ECR..."
docker tag ${ECR_REPO}:${VERSION_TAG} ${ECR_URI}:${VERSION_TAG}
docker tag ${ECR_REPO}:latest ${ECR_URI}:latest
docker push ${ECR_URI}:${VERSION_TAG}
docker push ${ECR_URI}:latest

# Deploy
echo "[4/4] Deploying to ECS..."
TASK_ARN=$(/usr/local/aws-cli/aws ecs list-tasks --cluster $CLUSTER --service-name $SERVICE \
  --region $AWS_REGION --profile $AWS_PROFILE --query 'taskArns[0]' --output text 2>/dev/null)

if [ "$TASK_ARN" != "None" ] && [ -n "$TASK_ARN" ]; then
  /usr/local/aws-cli/aws ecs stop-task --cluster $CLUSTER --task $TASK_ARN \
    --reason "Deploy new image" --region $AWS_REGION --profile $AWS_PROFILE > /dev/null 2>&1
fi

/usr/local/aws-cli/aws ecs update-service --cluster $CLUSTER --service $SERVICE \
  --force-new-deployment --region $AWS_REGION --profile $AWS_PROFILE > /dev/null

echo ""
echo "Deployed. Waiting for service to stabilize..."
/usr/local/aws-cli/aws ecs wait services-stable --cluster $CLUSTER --services $SERVICE \
  --region $AWS_REGION --profile $AWS_PROFILE 2>/dev/null && echo "Frontend is live." || echo "Check AWS console for status."
