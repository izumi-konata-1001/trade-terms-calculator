# Console export vs. `static-site.yaml`

`infra/console-site.yaml` is a cleaned-up version of the template that the CloudFormation IaC generator exported from the site built by hand in the AWS console. It is kept for learning and comparison. The live site is still deployed from `infra/static-site.yaml`.

Creating a stack from it makes **new** resources. It does not take over the hand-made ones; that would need a CloudFormation resource import.

## Hard-coded values that were replaced

| In the export | Now | Why |
| --- | --- | --- |
| Bucket name | Optional `BucketName` parameter; empty = generated | Bucket names are globally unique, so the old one is already taken |
| Bucket name and ARNs in the bucket policy | `!Ref SiteBucket`, `!GetAtt SiteBucket.Arn` | The policy must protect the new bucket |
| Distribution ID in the bucket policy | `${SiteDistribution}` | Otherwise the new distribution gets 403 from the bucket |
| Account ID | `${AWS::AccountId}` | Works in any account |
| Origin domain name | `!GetAtt SiteBucket.RegionalDomainName` | Otherwise the new distribution points at the old bucket |
| OAC ID | `!GetAtt SiteOAC.Id` | Uses the OAC created by this stack |
| OAC name | `${AWS::StackName}-oac` | Must be unique within the account |
| Web ACL ARN | Optional `WebACLArn` parameter; empty = no WAF | See below |

## Other clean-up

- Removed empty or default settings that the export spelled out (`Logging`, `OriginGroups`, `OriginShield`, `Staging`, and so on).
- Removed `SslSupportMethod: vip` and `MinimumProtocolVersion`. CloudFront's documentation says not to set the first with the default `*.cloudfront.net` certificate, and ignores the second.
- `DeletionPolicy: Retain` is kept on the bucket only. The export had it on every resource, so deleting the stack would have left everything behind.
- Added outputs with the same names as `static-site.yaml`, so `scripts/deploy-site.sh` works with either stack.

## The web ACL (WAF)

The export refers to a web ACL that CloudFront created for the original distribution, but does not include it. Do not reuse that ARN:

- If the original distribution is on a CloudFront flat-rate plan (including Free), its web ACL can only be used by that distribution.
- Without a plan, WAF is billed separately. Check [AWS WAF pricing](https://aws.amazon.com/waf/pricing); the pricing model changes on 1 February 2027.

A static site with no login or forms can run without WAF, so the parameter is empty by default.

## Differences from `static-site.yaml`

| | `console-site.yaml` | `static-site.yaml` |
| --- | --- | --- |
| Private bucket, OAC, HTTPS only, encryption, versioning | Yes | Yes |
| Old file versions | Kept forever | Deleted after 30 days |
| Security response headers | No | Yes (`SecurityHeadersPolicy`) |
| Unknown paths | S3 403 error page | Fall back to `index.html` |
| HTTP version | HTTP/2 | HTTP/2 and HTTP/3 |
| Edge locations | All | `PriceClass_200` by default, configurable |
| Custom domain | No | Optional parameters |
| Blocks SSE-C uploads | Explicit | Not set in the template |
| WAF | Optional parameter | No |

## Trying it (optional)

Use a different stack name from the live `trade-terms-calculator` stack:

```bash
aws cloudformation deploy \
  --stack-name trade-terms-console-copy \
  --template-file infra/console-site.yaml

STACK_NAME=trade-terms-console-copy scripts/deploy-site.sh
```

To remove it, run `aws cloudformation delete-stack --stack-name trade-terms-console-copy`, then empty and delete the retained bucket by hand.
