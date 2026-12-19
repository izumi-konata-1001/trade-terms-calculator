# Rule table 2020.1: changes from the drafts and open questions

Rule file: `packages/rules/src/incoterms-2020.json`. The Excel draft "Incoterms 2020 cost and risk allocation" is the main source, with the 14-row matrix in the tech doc as a secondary source. Every rule must still be checked against ICC Publication No. 723 before going live.

## Changes made

| # | Where | Draft | Rule table 2020.1 | Why |
|---|---|---|---|---|
| 1 | C04 transit charges, C05 destination discharge/THC | Excel: buyer by default | "Pending" when not answered | The tech doc's principle is "don't guess when information is missing", and its benchmark "CFR not answered -> pending 280" is calculated that way |
| 2 | Import duty and VAT | One row | Split into "Import duty" and "Import VAT and other taxes" | C08 (DDP excluding VAT) moves only VAT to the buyer, which one row cannot express |
| 3 | Discharge and THC under DAP / DDP with a port destination | C06: buyer from when goods are ready for unloading | Check the carriage contract first (as C05): included -> seller, not included -> buyer, not answered -> pending | Liner freight usually includes discharge, so assigning it straight to the buyer risks double billing |
| 4 | FCA origin THC | Excel marks "buyer*" (C01) | Always buyer | Following C01, THC is the buyer's wherever delivery takes place, so no condition is needed |
| 5 | Risk: FCA / CPT / CIP at the origin terminal | Excel marks "buyer*" (R01) | Always buyer | R01 only changes the inland leg before delivery; the terminal leg is the buyer's risk in both cases |
| 6 | Risk: D terms with a port destination | R03 | DAP/DDP: buyer from the terminal leg; DPU: buyer once unloaded at the terminal | Applies the wording of R03 to each stage |

## Inconsistencies between the drafts (resolved in favour of Excel)

- Tech doc: CPT/CIP destination discharge and terminal charges are a condition ("does freight include destination charges"); Excel marks them "seller*" and checks the destination type (C06) first. The rule table follows Excel: seller for an inland destination, then C05 for a port destination.
- Tech doc: DAP/DPU/DDP destination terminal charges and on-carriage are always "seller"; Excel marks them "seller*", changing when the destination is a port. The rule table follows Excel.
- The tech doc has no rows for "booking, documentation and B/L fees" or "demurrage, detention and storage"; Excel does. The rule table follows Excel.

## For Jennie to confirm

1. **C02 China FOB practice**: defaults to "per the rules (buyer pays)", and users can switch to "China practice (shipper pays)". Under FCA in China the shipper also often pays origin local charges. Should C02 be extended to FCA?
2. **C07 unloading at destination**: when not answered it goes straight to the buyer (not "pending"), because the tech doc's DAP benchmark is calculated that way.
3. **Stage names for non-sea modes**: stages were labelled "port of loading / terminal" and "loading on board (onto the main means of transport)". Should air use airport wording?
4. **Liner terms for breakbulk (G04)**: the first version only shows a note and does not affect the calculation.
