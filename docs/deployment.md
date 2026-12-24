# Deploying to AWS (S3 + CloudFront)

There are two parts:

| Part | Tool | When to run |
| --- | --- | --- |
| Infrastructure: S3 bucket, CloudFront, OAC, bucket policy, (optional) domain | CloudFormation: `infra/static-site.yaml` | First deployment, or after changing the template |
| Site files: build, upload, invalidate cache | AWS CLI: `scripts/deploy-site.sh` | Every release |

## Architecture

```
Browser ──HTTPS──▶ CloudFront (caching, compression, security headers)
                     │  OAC-signed requests (SigV4)
                     ▼
                  Private S3 bucket (all public access blocked; only this distribution can read it)
```

Resources created by the template:

- **SiteBucket**: private S3 bucket. Public access blocked, default encryption, versioning on (old versions are deleted after 30 days, so accidental deletes can be recovered). The bucket is retained when the stack is deleted, so site files are never lost by accident.
- **SiteBucketPolicy**: only this stack's CloudFront distribution can read objects, and non-HTTPS requests are denied.
- **OriginAccessControl**: the OAC CloudFront uses to reach the private bucket (replaces the older OAI).
- **Distribution**: the CloudFront distribution. HTTP redirects to HTTPS, HTTP/2 and HTTP/3, gzip/brotli compression, the AWS managed `CachingOptimized` cache policy and `SecurityHeadersPolicy` response headers. 403/404 fall back to `index.html`.
- **DnsRecordA / DnsRecordAAAA** (optional): created when a domain name and Route 53 hosted zone are given.

## Site pages

| Language | File | URL |
| --- | --- | --- |
| English (default) | `index.html` | `https://<site>/` |
| Chinese | `zh.html` | `https://<site>/zh.html` |

Both pages share the same hashed files under `assets/`.

## Prerequisites

1. Install and configure [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html): `aws configure` (or `aws configure sso`).
2. The account needs CloudFormation, S3 and CloudFront permissions (plus Route 53 for a custom domain).
3. Install Node.js 20 or later.

## First deployment

```bash
# 1. Create the infrastructure (the first CloudFront deployment takes about 5-10 minutes)
export AWS_REGION=us-east-1   # bucket region; pick one close to your users if you like
scripts/deploy-infra.sh

# 2. Build and upload the site
scripts/deploy-site.sh
```

The script prints the site URLs at the end, such as `https://dxxxxxxxxxxxx.cloudfront.net` and `https://dxxxxxxxxxxxx.cloudfront.net/zh.html`.

## Regular releases

```bash
scripts/deploy-site.sh
```

The script will: install dependencies, run the tests, build, upload `assets/` (hashed file names, cached for a year), upload `index.html` and `zh.html` (`no-cache`, revalidated with CloudFront every time), delete old files from the bucket, and invalidate the CloudFront cache.

## Custom domain (optional)

1. Request a certificate in ACM in **us-east-1** (CloudFront only accepts certificates from that region) and complete DNS validation.
2. Run the infrastructure script again:

```bash
DOMAIN_NAME=calc.example.com \
CERTIFICATE_ARN=arn:aws:acm:us-east-1:123456789012:certificate/xxxx \
HOSTED_ZONE_ID=Z0123456789ABC \
scripts/deploy-infra.sh
```

If the domain is not in Route 53, leave `HOSTED_ZONE_ID` empty and add a CNAME at your DNS provider pointing to the `DistributionDomainName` output.

## Common settings

| Environment variable | Default | Description |
| --- | --- | --- |
| `STACK_NAME` | `trade-terms-calculator` | CloudFormation stack name; must match in both scripts |
| `PRICE_CLASS` | `PriceClass_200` | Edge location coverage; `PriceClass_100` is cheaper but excludes Asia |
| `SKIP_BUILD` | empty | Set to `1` to upload the existing `apps/web/dist` |

## Validating the template

```bash
pip install cfn-lint
cfn-lint infra/*.yaml
```

`infra/console-site.yaml` is a cleaned-up export of the hand-made console site, kept for comparison. See [console-template.md](console-template.md).

## Cost estimate

At portfolio-level traffic, S3 storage is close to zero and CloudFront has an always-free tier of 1 TB of transfer and 10 million requests a month, so the bill is usually under USD 1 a month (a Route 53 hosted zone for a custom domain adds USD 0.50 a month).

## Tearing down

```bash
aws cloudformation delete-stack --stack-name trade-terms-calculator
```

The S3 bucket is retained, so after deleting the stack you need to empty and delete the bucket by hand.
