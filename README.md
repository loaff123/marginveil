# Marginveil

[Try Marginveil · 在线体验](https://loaff123.github.io/marginveil/)

Every row and column in the Bridge example hides at least two counts. Yet C2 has to be 2. One more hidden cell lets C2 take any integer from 0 through 9 while all totals stay fixed.

Marginveil is a local review tool for a small community survey or service-count table. Choose which cells need protection, the range each should retain and the cost of hiding other counts. Inspect the resulting mask, replay alternate tables at both endpoints, then see which requirements fail if a count is put back.

**Keep reports and screenshots internal.** Only the draft replaces hidden counts with null. A draft still needs disclosure review. The program checks one set of exact totals and supplied bounds. It cannot assess people, other releases, knowledge of how the mask was chosen or legal compliance.

## Run offline

Node 22.12+ is sufficient for the CLI. Start with a public aggregate, worldwide earthquakes by year and magnitude, and an illustrative request to keep each largest-magnitude count compatible with 0 through 3.

```sh
node cli.mjs --demo quakes
node cli.mjs --json quakes > internal.json
node cli.mjs --verify internal.json
node cli.mjs --draft quakes > draft.json
```

```text
optimal | nodes 1
Extra loss 6 vs reverse deletion 6 | extra cells 6
A1   1..1 -> 0..6   requested 0..3
A2   1..1 -> 0..6   requested 0..3
A3   0..0 -> 0..6   requested 0..3
A4   1..1 -> 0..6   requested 0..3
A5   2..2 -> 0..6   requested 0..3
A6   1..1 -> 0..6   requested 0..3
```

The counts come from [USGS](NOTICE.md), 2000–05 in ascending order. Columns A through D are M8+, 7–7.9, 6–6.9 and 5–5.9. The policy is invented for this exercise. Other presets are library (default), bridge and blocked.

## Inspect a decision

For a local website, serve only the static directory. Keep data files outside it.

```sh
mkdir preview
sh tests/static.sh preview/marginveil
python3 -m http.server 3100 --bind 127.0.0.1 --directory preview
```

Open http://127.0.0.1:3100/marginveil/ in a modern browser. No runtime packages or remote APIs are needed.

1. Choose the library table. With only the four targets masked, the totals reveal each count. Five additional cells give all four their requested ranges at minimum loss 11. Greedy deletion costs 12.
2. Select A1. Compare the complete tables with A1 equal to 0 and 6. Signed differences cancel in every row and column. Each endpoint has its own table.
3. Restore C1 alone in the explanation panel's example. A1, C3 and D4 would become fixed. Click C1 in the worksheet to force its publication and search again. Minimum loss rises to 15. Click it again to unlock.
4. Use **Edit cell** to change a count, role, weight or interval. Paste JSON to replace the entire table. Keyboard users can Tab to the worksheet buttons and press Enter. **Preview draft** masks the worksheet only. Other panels still contain internal information.

## Bring a table

Save this example as `table.json` and run `node cli.mjs --demo table.json`.

```json
{"counts":[[1,8],[5,4]],"targets":[[0,0,0,2]],"costs":[[1,2],[3,4]],"locked":[],"bounds":[[0,0,0,4]]}
```

- Use a UTF-8 JSON object with unique field names, up to 32,000 bytes in the editor or CLI. All entries are integers. Rows and columns each number 2–10. Counts and endpoints are in 0…1,000,000.
- `targets` contains 1–10 unique [row, column, low, high] entries. Coordinates start at zero. Labels A1 and C2 mean [0,0] and [1,2]. Low and high must be distinct and enclose the true count. These requests are separate from the public bounds.
- Optional `bounds` entries use the same shape and specify already known limits. Default 0…1,000,000. Use [r,c,0,0] for a structural zero. Optional `locked` pairs must remain visible. Neither list may repeat a cell. Targets cannot be locked.
- Optional `costs` is a matching matrix of 1…1,000,000, default 1. Minimize the sum for extra hidden cells. Targets are always hidden. Tied solutions may have different cell counts.

A final CLI argument gives the search node limit from 1 to 100,000, default 30,000. Try `node cli.mjs --demo library 1`. **limited** returns a feasible incumbent with unknown optimality. **optimal** proves minimum loss under this model. **infeasible** shows the broadest ranges with all eligible cells hidden and refuses draft export. CLI errors exit nonzero. Report verification checks reproducibility, with no authentication of the input.

## Reproduce the checks

```sh
npm test
FULL=1 sh tests/run.sh
npm ci --ignore-scripts --no-audit --no-fund
FULL=1 BROWSER_TESTS=1 sh tests/run.sh
```

The first two commands work offline with Node and a POSIX shell. FULL adds Python 3.12 (standard library). Browser tests use the locked development packages and Chromium at /usr/bin/chromium or the path in CHROMIUM. Output goes to preview/ or CAPTURE. Use a separate directory for private reports.

[Algorithm, independent checks and negative results](REPORT.md) · [Sources](NOTICE.md) · [MIT](LICENSE)

## 简体中文

遮住小计数后，行列合计仍可能泄露原值。桥接示例的每行每列都至少遮住两格，但 C2 只能等于 2。再遮住一个格子，C2 才能在 0 到 9 之间变化。

Marginveil 用于小型二维统计表的内部审核。选择目标格、希望保留的可能范围和额外遮盖成本，程序会寻找低代价方案。图书馆示例中，四个目标格都能被合计反推。额外遮盖五格后，最低代价为 11。点击 C1 强制公开该格，重新优化后的最低代价为 15。

- 离线运行 `node cli.mjs --demo quakes`，使用美国地质调查局公布的六年地震计数。遮盖要求为演示假设。另可将上面的 JSON 保存为 table.json，运行 `node cli.mjs --demo table.json`。
- 按上方静态服务命令启动网页，右上角切换中文。用“编辑格子”修改计数、角色、成本和上下限。JSON 行列索引从 0 开始。选择目标格后，对照两端的完整表，检查行列合计是否一致。各格的端点分别验证，未必能同时取到。
- optimal 表示已证明代价最小。limited 表示有可行解，但搜索达到上限。infeasible 表示即使遮盖全部可选格仍无法满足要求，此时不导出草稿。
- **报告和屏幕含原始数据，仅供内部使用。** 草稿仅包含遮盖后的计数和合计。外部知识、历史表格和选择遮盖位置的方式都可能进一步泄露信息。该模型无法认证匿名性，正式发布前仍须审核。
