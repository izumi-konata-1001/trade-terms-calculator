# Trade Terms Cost Calculator

Pick a trade term to see who is responsible for each leg of the journey and where risk transfers, then enter the charges to get the seller's and buyer's totals. The rules cover the 11 Incoterms® 2020 terms and live in a versioned JSON file, not in code.

The site comes in two languages:

| Language | Page |
| --- | --- |
| English (default) | `index.html` (`/`) |
| Chinese (中文) | `zh.html` |

The language button in the header switches between the two pages. Inputs are kept in the browser's local storage, so switching language keeps the current shipment.

## Layout

```
packages/rules   rule table JSON and schema validation
packages/engine  calculation engine (no framework dependencies)
apps/web         React web app (index.html = English, zh.html = Chinese)
infra            CloudFormation template (S3 + CloudFront)
scripts          deploy scripts
```

## Development

```bash
npm install
npm run dev     # local preview: http://localhost:5173/ and /zh.html
npm test        # engine and rule tests
npm run build   # build static files into apps/web/dist
```

All user-facing text is bilingual: UI strings are in `apps/web/src/i18n.ts`, and rule labels and messages carry `{ zh, en }` pairs in `packages/rules/src/incoterms-2020.json`.

## Deployment

Hosted on AWS: a private S3 bucket behind CloudFront (OAC). Infrastructure is managed with CloudFormation and releases go out with the AWS CLI.

```bash
scripts/deploy-infra.sh   # first time: create S3 + CloudFront
scripts/deploy-site.sh    # every release: build, upload, invalidate cache
```

See [docs/deployment.md](docs/deployment.md).

## Disclaimer

Incoterms® is a registered trademark of the International Chamber of Commerce (ICC). This project is not affiliated with the ICC. The rules are the author's own summary and are not legal advice.
