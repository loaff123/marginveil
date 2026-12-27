# Exact ranges and the cost of hiding cells

## Decision and scope

A small organization publishes a two-way count table with exact row and column totals. Reviewers know some cells must be hidden, and need to explain to colleagues why more cells have to disappear. Secondary suppression is an established practice. The [ABS, ONS and sdcTable references](NOTICE.md) describe the problem and existing tools. The value of a small browser-based workflow with editable costs and replayable tables is a product hypothesis. No user study was conducted.

Given the true integer table, keep all published entries fixed. Every hidden count has a known interval, default [0,1000000]. For each target, some compatible table must reach its requested low endpoint and some compatible table must reach its high endpoint. Different targets can use different tables. Minimize the positive integer cost of additional hidden cells.

A counterexample is built into the Bridge preset. With the nine primary cells masked, add the first two row totals and subtract the first two column totals. The upper-left block cancels out. All remaining terms except C2 are visible, fixing C2 at 2. Counting the blanks in each line misses this disclosure.

## Design

The CLI and module worker call the same pure solver in engine.mjs. The editor invalidates downloads and terminates stale work when inputs change. The browser loads static files with relative URLs. It uses no remote computations or persistent store. The downloadable draft is constructed from a rechecked mask and an allowlist of three fields. Private JSON reports include the full input, row-major zero-based hidden IDs, the baseline, node budget, candidate ranges, endpoint witnesses and consequences of restoring each extra cell alone. In infeasible reports, the hidden list is empty and the final ranges are diagnostic under maximal suppression.

### Range calculation

Represent rows and columns by vertices. For a hidden entry x with bounds [l,u], give the row-to-column arc capacity u−x and the opposite arc capacity x−l. A directed change raises or lowers the count. Zero imbalance at every vertex preserves the margins.

Remove both arcs of the target. To raise it by d, route d back from its column to its row, capped by the target's own upper slack. To lower it, reverse the terminals and use the lower slack. Any table change decomposes into these flows, and the net flows of any feasible solution give a compatible table. Integral capacities and breadth-first augmentations yield integer witnesses. Stopping at any intermediate integer demand also works. The resulting extrema therefore cover the entire integer interval. An audit costs at most two maximum flows per target, each with O(V E) breadth-first augmentations scanning up to V² matrix entries per search, giving a conservative O(V³ E) bound for V vertices and E arcs. V ≤ 20. Individual residual capacities are bounded by one million. All cost and capacity arithmetic fits exactly in the integer range of JavaScript numbers.

### Search

Start by hiding all eligible cells. If any endpoint is unreachable, no subset can work. Otherwise restore cells in descending cost order, keeping each restoration only if all goals survive. This reverse deletion pass supplies the initial upper bound.

Search from primary cells alone. If a requested endpoint fails, the reachable vertices of the residual graph define a deficient cut. A feasible extension has to buy enough extra capacity across that cut. Sort available crossing cells by price per unit of useful capacity. Cap each contribution at the deficit and allow fractional purchases for a lower bound, rounded up because actual costs are integers. Branch by the first selected crossing cell, excluding earlier candidates in later branches. This partitions all feasible extensions. A secondary bound checks each target's row and column for insufficient compensating capacity. When a line needs another cell, charge at least the cheapest capable purchase. Take the maximum requirement within each line, sum disjoint rows or disjoint columns, and take the larger of those sums to avoid double counting.

Branches that cannot beat the incumbent are discarded. Equal-cost masks need no tie-breaking for the objective. Complexity remains exponential, so search is node-limited. A cutoff keeps a checked feasible incumbent and reports limited. The search limit excludes initialization, final witnesses and explanation checks. No elapsed time guarantee follows from it.

## Evidence

Reproduce with [the README commands](README.md). Linux x86-64, Node 24.22.3, Python 3.12.14 standard library, Chromium 156.0.8078.79. [Acceptance gates](ACCEPTANCE.md).

- [Direct enumeration](oracle.json), seed 401873. 326 tables, 12520 complete integer assignments and 9796 masks. The independent Python oracle found 96 feasible cases and 230 infeasible cases. All statuses and optimum costs agreed. For feasible results both extrema and every supplied final witness were checked against actual enumerations. Five corrupted responses failed the oracle.
- [Large counts](cuts.json), seed 134923. Independent Python enumeration over vertex subsets and candidate masks with random bounds, weights and counts through one million. 120 instances, 38928 masks, 12000 inequalities, 61 infeasible. All costs and statuses agreed. This test shares the mathematical cut condition with the solver. The first oracle relies only on table enumeration.
- [Budget comparison](comparison.json), seeds 623941 and 7. Four examples and 156 generated layouts, 30 infeasible. For the 130 feasible cases both methods start with the same reverse deletion pass. For m eligible cells, five shuffled deletion passes each check m+1 masks. The capped search gets at most 5(m+1) additional nodes, counting even nodes pruned without a flow. This matches a candidate budget, not CPU time. Some methods stop early or perform more flows per candidate. No speed advantage is inferred.

| Method | Sum of extra costs | Search cutoffs |
| --- | ---: | ---: |
| One descending-cost deletion | 2714 | n/a |
| Best including five shuffled orders | 2546 | n/a |
| Capped search without line bound | 2548 | 47 |
| Capped search with line bound | 2535 | 20 |
| Default search, 30000 nodes | 2509 | 0 |

Capped search beat the multi-order result 8 times, tied 116 and lost 6. In the recorded loss, an 80-node search cost 21 versus 18 for multiple orders. The default run reached 18. These pooled sums reflect the generated weights. They cannot predict gains on production data. The real USGS count example tied at 6. The library fixture improved from 12 to 11 and needed 63 search nodes.

- [Stress and rejection](timing.json). A single 10 × 10 case with 10 targets took 45.1 ms through solve at 1000 nodes and used 40.8 MiB peak process RSS through that point. Cost 45 was feasible. Optimality was **unproved**. Timing varies. 29 bad inputs, 7 damaged draft requests and 9 further corrupted reports were rejected.
- Browser tests check 1280 × 940 and 390 × 844 CSS pixels in Chromium with simulated touch and keyboard, both languages, all examples, custom data, editor validation, locking, stale downloads, JSON contents, reload, resource allowlist, console and axe WCAG A/AA rules through 2.1. Automated checks cannot certify accessibility.

## Review and limits

Review exposed an unsafe draft API that trusted a caller's hidden list, and missing JavaScript array elements that could shift cell indices. Both have regression tests. The export function now checks the proposed mask against the supplied data without repeating the optimization. Use full verification for report consistency. Neither operation proves authenticity. Supply ordinary JSON data with unique keys. Native JSON parsing retains the last duplicate key.

The feasible set conditions on explicit counts, totals, bounds and an observed mask treated as fixed. A viewer who knows the selection policy may infer additional constraints from the pattern. The program ignores linked tables, overlapping populations, earlier releases, frequencies of alternative tables and background knowledge beyond stated limits. A wide range can still be concentrated near one likely value. No automatic target identification, formal privacy guarantee or release approval is provided. Avoid confidential data on shared machines.
