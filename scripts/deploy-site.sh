#!/usr/bin/env bash
# 打包网页并发布到 CloudFormation 栈创建的 S3 桶，然后清除 CloudFront 缓存。
# 用法：scripts/deploy-site.sh            （先打包）
#       SKIP_BUILD=1 scripts/deploy-site.sh （直接上传现有 apps/web/dist）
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
[[ -f "$DIST_DIR/index.html" ]] || { echo "找不到 $DIST_DIR/index.html，请先打包" >&2; exit 1; }

# 1. 带哈希的静态资源：长期缓存
aws s3 sync "$DIST_DIR" "s3://$BUCKET" \
  --exclude "index.html" \
  --cache-control "public, max-age=31536000, immutable"

# 2. index.html：每次都向 CloudFront 重新确认，保证发布后马上看到新版本
aws s3 cp "$DIST_DIR/index.html" "s3://$BUCKET/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8"

# 3. 删除桶里已经不在本次打包结果中的旧文件
aws s3 sync "$DIST_DIR" "s3://$BUCKET" --delete --exclude "index.html" >/dev/null

# 4. 清除 CloudFront 缓存
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
  --paths "/" "/index.html" --query 'Invalidation.Id' --output text

echo "已发布：$SITE_URL"
