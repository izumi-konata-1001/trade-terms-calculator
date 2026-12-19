#!/usr/bin/env bash
# Create or update the CloudFormation stack (S3 + CloudFront).
# Usage:
#   scripts/deploy-infra.sh                       # CloudFront default domain only
#   DOMAIN_NAME=calc.example.com \
#   CERTIFICATE_ARN=arn:aws:acm:us-east-1:...:certificate/... \
#   HOSTED_ZONE_ID=Z123... scripts/deploy-infra.sh # with a custom domain
# Environment variables: STACK_NAME (default trade-terms-calculator), AWS_REGION / AWS_PROFILE (standard AWS CLI),
#           PRICE_CLASS, DOMAIN_NAME、CERTIFICATE_ARN、HOSTED_ZONE_ID
set -euo pipefail

STACK_NAME="${STACK_NAME:-trade-terms-calculator}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

aws cloudformation deploy \
  --stack-name "$STACK_NAME" \
  --template-file "$ROOT_DIR/infra/static-site.yaml" \
  --no-fail-on-empty-changeset \
  --tags Project=trade-terms-calculator \
  --parameter-overrides \
    "PriceClass=${PRICE_CLASS:-PriceClass_200}" \
    "DomainName=${DOMAIN_NAME:-}" \
    "CertificateArn=${CERTIFICATE_ARN:-}" \
    "HostedZoneId=${HOSTED_ZONE_ID:-}"

aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
