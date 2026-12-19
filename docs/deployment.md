# 部署到 AWS（S3 + CloudFront）

分两部分：

| 部分 | 工具 | 什么时候运行 |
| --- | --- | --- |
| 基础设施：S3 桶、CloudFront、OAC、桶策略、（可选）域名 | CloudFormation：`infra/static-site.yaml` | 第一次部署，或改了模板时 |
| 网站文件：打包、上传、清缓存 | AWS CLI：`scripts/deploy-site.sh` | 每次发布新版本 |

## 架构

```
浏览器 ──HTTPS──▶ CloudFront（缓存、压缩、安全响应头）
                     │  OAC 签名请求（SigV4）
                     ▼
                  S3 私有桶（阻止所有公开访问，只有这个 CloudFront 分配能读）
```

模板创建的资源：

- **SiteBucket**：私有 S3 桶。阻止公开访问、默认加密、开启版本控制（旧版本 30 天后自动删除，误删可以恢复）。删除栈时保留桶，避免误删网站文件。
- **SiteBucketPolicy**：只允许本栈的 CloudFront 分配读取对象，并拒绝非 HTTPS 请求。
- **OriginAccessControl**：CloudFront 访问私有桶用的 OAC（取代旧的 OAI）。
- **Distribution**：CloudFront 分配。HTTP 自动跳转 HTTPS、HTTP/2 和 HTTP/3、gzip/brotli 压缩，使用 AWS 托管的 `CachingOptimized` 缓存策略和 `SecurityHeadersPolicy` 安全响应头。403/404 回到 `index.html`。
- **DnsRecordA / DnsRecordAAAA**（可选）：填写域名和 Route 53 托管区时创建。

## 准备

1. 安装并配置 [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)：`aws configure`（或 `aws configure sso`）。
2. 该账号需要 CloudFormation、S3、CloudFront 权限（用自定义域名还需要 Route 53）。
3. 安装 Node.js 20 以上。

## 第一次部署

```bash
# 1. 创建基础设施（CloudFront 第一次创建大约需要 5～10 分钟）
export AWS_REGION=ap-southeast-2   # 桶所在区域，可换成离用户近的区域
scripts/deploy-infra.sh

# 2. 打包并上传网站
scripts/deploy-site.sh
```

脚本最后会打印网站地址，形如 `https://dxxxxxxxxxxxx.cloudfront.net`。

## 日常发布

```bash
scripts/deploy-site.sh
```

脚本会依次：安装依赖 → 跑测试 → 打包 → 上传 `assets/`（带哈希文件名，缓存一年）→ 上传 `index.html`（`no-cache`，每次都向 CloudFront 确认）→ 删除桶里的旧文件 → 清除 CloudFront 缓存。

## 绑定自定义域名（可选）

1. 在 **us-east-1** 区域的 ACM 申请证书（CloudFront 只认这个区域的证书），完成 DNS 验证。
2. 重新运行基础设施脚本：

```bash
DOMAIN_NAME=calc.example.com \
CERTIFICATE_ARN=arn:aws:acm:us-east-1:123456789012:certificate/xxxx \
HOSTED_ZONE_ID=Z0123456789ABC \
scripts/deploy-infra.sh
```

域名不在 Route 53 的话，`HOSTED_ZONE_ID` 留空，到自己的 DNS 服务商把域名 CNAME 到输出里的 `DistributionDomainName`。

## 常用参数

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `STACK_NAME` | `trade-terms-calculator` | CloudFormation 栈名，两个脚本要一致 |
| `PRICE_CLASS` | `PriceClass_200` | 边缘节点范围；`PriceClass_100` 更便宜但不含亚洲 |
| `SKIP_BUILD` | 空 | 设为 `1` 时直接上传现有 `apps/web/dist` |

## 校验模板

```bash
pip install cfn-lint
cfn-lint infra/static-site.yaml
```

## 费用估算

作品集级别的访问量下，S3 存储几乎为零，CloudFront 每月有 1 TB 流量和 1000 万次请求的永久免费额度，通常每月花费在 1 美元以内（自定义域名的 Route 53 托管区每月 0.5 美元）。

## 删除

```bash
aws cloudformation delete-stack --stack-name trade-terms-calculator
```

S3 桶设置了保留，删除栈后需要先清空再手动删除桶。
