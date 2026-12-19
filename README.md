# 贸易术语费用计算器 · Trade Terms Cost Calculator

选择贸易术语，查看每一段运输由谁负责、风险在哪里转移，输入费用后自动汇总买卖双方成本。规则基于 Incoterms® 2020 的 11 个术语，以带版本号的 JSON 存放，不写进代码。

## 目录

```
packages/rules   规则表 JSON 与格式校验
packages/engine  计算引擎（无框架依赖）
apps/web         React 网页
infra            CloudFormation 模板（S3 + CloudFront）
scripts          部署脚本
```

## 开发

```bash
npm install
npm run dev     # 本地预览
npm test        # 引擎测试
npm run build   # 打包静态文件到 apps/web/dist
```

## 部署

托管在 AWS：私有 S3 桶 + CloudFront（OAC），基础设施用 CloudFormation 管理，发布用 AWS CLI。

```bash
scripts/deploy-infra.sh   # 第一次：创建 S3 + CloudFront
scripts/deploy-site.sh    # 每次发布：打包、上传、清缓存
```

详见 [docs/deployment.md](docs/deployment.md)。

## 声明

Incoterms® 是国际商会（ICC）的注册商标。本项目与 ICC 无关联，规则为作者自行归纳，不构成法律意见。
