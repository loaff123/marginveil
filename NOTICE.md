# Sources and licensing

The original code and illustrations here are MIT licensed. No external scripts or assets are loaded by the interface. Read this as a demonstration of what one table permits under specific assumptions.

- The Australian Bureau of Statistics [Data confidentiality guide, glossary](https://www.abs.gov.au/statistics/understanding-statistics/data-confidentiality-guide/glossary) defines primary and secondary suppression. The UK Office for National Statistics gives a worked example in [SRS Output Checking Guidance, §6.3.2](https://www.ons.gov.uk/file?uri=%2Faboutus%2Fwhatwedo%2Fstatistics%2Frequestingstatistics%2Fsecureresearchservice%2Fgettingyourresearchoutputsapproved%2Fsrsoutputcheckingguidance.february2025.pdf#page=17).
- [sdcTable](https://rdrr.io/cran/sdcTable/f/inst/doc/sdcTable.rmd) documents existing secondary suppression methods, including exact optimization. Marginveil uses its own implementation of maximum flow and branching on deficient cuts. No third-party solver is embedded.
- The quakes table transcribes **counts only** from [US Geological Survey, Earthquake Hazards Program, Lists, Maps, and Statistics](https://www.usgs.gov/programs/earthquake-hazards/lists-maps-and-statistics), Worldwide Earthquakes 2000–2021, first six rows, first four magnitude columns. Public-domain US government data. No damage or death estimates are included. The scenario rules are fictional and unrelated to USGS release policy. The other examples and random experiments are synthetic.
- Test-only packages are installed separately using package-lock.json. Playwright and playwright-core 1.62.1 are Apache-2.0, optional fsevents 2.3.2 is MIT and axe-core 4.11.0 is MPL-2.0. Python tests use the standard library.

## 中文

地震示例采用美国地质调查局公布的 2000–2005 年全球地震次数，仅取四个震级段。审核规则为演示假设。其他示例均为模拟数据。工具不提供匿名性或合规性保证。
