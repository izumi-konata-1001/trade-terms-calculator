#!/usr/bin/env bash
# Build the site, upload it to the S3 bucket created by the CloudFormation stack,
# then invalidate the CloudFront cache.
# Usage: scripts/deploy-site.sh              (build first)
#        SKIP_BUILD=1 scripts/deploy-site.sh (upload the existing apps/web/dist)
set -euo pipefail

STACK_NAME="${STACK_NAME:-trade-terms-calculator}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/apps/web/dist"

output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

BUCKET="$(output BucketName)"
DISTRIBUTION_ID="$(output DistributionId)"
SITE_URL="$(output SiteUrl)"

if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  (cd "$ROOT_DIR" && npm ci && npm test && npm run build)
fi
for page in index.html zh.html; do
  [[ -f "$DIST_DIR/$page" ]] || { echo "Missing $DIST_DIR/$page, run the build first" >&2; exit 1; }
done

# 1. Hashed assets: cache for a long time
aws s3 sync "$DIST_DIR" "s3://$BUCKET" \
  --exclude "*.html" \
  --cache-control "public, max-age=31536000, immutable"

# 2. HTML pages (index.html = English, zh.html = Chinese): always revalidate,
#    so a new release shows up straight away
for page in index.html zh.html; do
  aws s3 cp "$DIST_DIR/$page" "s3://$BUCKET/$page" \
    --cache-control "no-cache" --content-type "text/html; charset=utf-8"
done

# 3. Delete old files that are no longer in this build
aws s3 sync "$DIST_DIR" "s3://$BUCKET" --delete --exclude "*.html" >/dev/null

# 4. Invalidate the CloudFront cache
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
  --paths "/" "/index.html" "/zh.html" --query 'Invalidation.Id' --output text

echo "Published: $SITE_URL (English)  ${SITE_URL%/}/zh.html (Chinese)"
