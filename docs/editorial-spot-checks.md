# Reproducible editorial checks

Run `npm run data:spot-check`. Independently compared 11,948 recognized raw candidate records against normalized records using source labels/parties. No count differences. Source denominator includes every candidate. Full unrounded values, displayed shares and exact map colors are in [editorial-spot-checks.json](editorial-spot-checks.json).

| County | Precinct | Contest | Candidate votes | State | Color |
| --- | --- | --- | ---: | --- | --- |
| BLAINE | BIG FLAT 1 | us-senate | 209 | result | #a50f15 |
| MISSOULA | BONNER 92 | us-senate | 734 | result | #c6bee2 |
| YELLOWSTONE | 1 | ci-132 | 134 | result | #fd8d3c |
| GALLATIN | 57A | supreme-court-4 | 694 | result | #6a51a3 |
| LINCOLN | TOWN OF REXFORD 3 | us-senate | 32 | result | #a50f15 |
| FLATHEAD | PCT 56 | us-senate | 0 | zero | #b9c3ca |
| PONDERA | 35_VALIER RURAL | us-house-west | 181 | result | #a50f15 |
| PONDERA | 35_VALIER RURAL | us-house-east | 34 | result | #a50f15 |
| CARBON | P 8 RED LODGE WARD 1 | us-senate | 470 | unmatched | #d4d4d4 |
| MADISON | BIG SKY HD69 | us-senate | 19 | result | #fb6a4a |
| GALLATIN | 59A | us-senate | 1930 | result | #6e5cb6 |

Includes urban/rural, very small/largest totals, independent four-way Senate, Supreme Court, ballot measure, zero votes, new Rexford geometry, split congressional eligibility and unmatched Carbon labels. County totals retain Carbon votes. No geographical reassignment or proportional scaling is applied. Automated equality checks supplement, and do not claim to replace, newsroom source review.
