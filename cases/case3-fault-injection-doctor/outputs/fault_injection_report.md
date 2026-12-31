# Case 3：5 类故障注入检出与修复复检报告

- **验证日期**：`2026-12-31`
- **环境**：`JLCEDA Pro 4.1.148.7025a4ca`（`OFFLINE` 模式）
- **基线工程**：[../baseline.eprj3/Case1_555_Breathing_LED.eprj3](../baseline.eprj3/Case1_555_Breathing_LED.eprj3)（克隆自 Case 1 4 层 `JLC04161H` 0 DRC 工程，故障注入仅在临时副本上执行，基线零污染）

## 一、注入故障 → 检出 → 修复复检对照表

| 编号 | 故障类型 | 注入操作 | 检出结果（坐标 / 对象 ID / 证据） | 修复后复检 |
| --- | --- | --- | --- | --- |
| F-01 | 未连接飞线 | 删除 PCB 上 `TIMING` 与 `NE_OUT` 各 1 条布线段 | **已检出**：`ratlineCount: 3`，`TIMING` `(970,619.15)↔(970,685)`（`550154e64ccd8ec1e11`/`190c80ce6cbee0c8`）、`NE_OUT` `(970,335)↔(970,400.85)`（`015d36456076af93`/`550154e64ccd8ec1e7`）；`No Connection` 共 6 项 | **通过**：`ratlineCount: 0`、`No Connection: 0` |
| F-02 | 安全间距违规 | 在顶层插入冲突导线 `CHRG_N` `(450,680)→(750,680)`、`w=8 mil`（`5473dd6ef96f1c31`） | **已检出**：`Safe Spacing` 共 **22 项**（`Track↔Track: 11`、`Track↔SMD Pad: 3`、`Copper Region↔Track: 5`、`Copper Region↔SMD Pad: 3`），如 `(470,680) minDist=0`、`(457.3,680) minDist=0` | **通过**：`Safe Spacing: 0` |
| F-03 | 伪 LCSC 编号 | 将原理图 `C1`（`a2c3f4b6d94106dd`）料号由 `C19702` 改为 `C9900012345` | **已检出**：BOM 体检标红 `fakeLcscCount: 1`（`C1: C9900012345`）；`verify_netlist_parity.js` 报 `supplier-mismatch:C9900012345/C19702` | **通过**：`fakeLcscCount: 0`、`C1` 恢复 `C19702` |
| F-04 | 孤立网络 / 网表不一致 | 将 `C3` Pin 1 的 PCB 焊盘网络由 `TIMING` 改为 `ORPHAN_NET` | **已检出**：`Netlist Error: 1` + `C3 (1110,222.6)` 处 `Safe Spacing`（`minDist: 0`）；`verify_netlist_parity.js` 报 `C3` `pin-net-mismatch` | **通过**：`Netlist Error: 0`、`verify_netlist_parity.js` `19/19 passed=true` |
| F-05 | 缺失关键去耦电容 | 从原理图删除 `U2`（`NE555DR`）的 `100nF` `VBAT` 去耦电容 `C4` | **已检出**：器件总数 `19 → 18`；`u2Vbat100nFCaps: []`，`missingDecoupling` 精确报警 `U2 (NE555DR) / VBAT / C4 removed`；`verify_netlist_parity.js` 报 `C4 missing-from-schematic` | **通过**：`totalSchParts: 19`、`u2Vbat100nFCaps: ["C4"]`、`missingDecoupling: []` |

## 二、汇总对比

| 指标 | 故障注入态（Faulty） | 恢复/修复复检态（Repaired） |
| --- | :---: | :---: |
| `drcTotal` | `29`（`failed`） | **`0`（`passed`）** |
| `ratlineCount` | `3` | **`0`** |
| `verify_netlist_parity.js` | `false`（拦截 `C1` / `C3` / `C4`） | **`true`（`19/19`）** |
| `fakeLcscCount` | `1`（`C9900012345`） | **`0`** |
| `missingDecoupling` | `1`（`U2` 缺 `C4`） | **`0`（`["C4"]` 在位）** |
| `rebuiltPours` | — | **`4`（4 层覆铜重建）** |

## 三、原始证据文件

- 故障态 DRC + BOM 体检：[fault_drc_and_doctor.json](fault_drc_and_doctor.json)
- 故障态全量网表对照：[fault_netlist_report.json](fault_netlist_report.json)
- 修复态 DRC + BOM 体检：[repaired_drc_and_doctor.json](repaired_drc_and_doctor.json)
- 修复态全量网表对照：[repaired_netlist_report.json](repaired_netlist_report.json)
- 结构化运行记录：[run_record.json](run_record.json)

## 四、附带真实发现：`lceda-pro format validate`（v4.1.148）

对 JLCEDA Pro `4.1.148.7025a4ca` 原生保存/导出的 Case 1 `.eprj3` 执行 `lceda-pro format validate` 时，验证器报告了导出的 schema 差异（例如 `PCB1.epcb2` 中 `RULE_SELECTOR.parent = null` 而 schema 要求 `array`，共 `P1.esch2` 47 条、`PCB1.epcb2` 132 条），详见 [../../case1-555-breathing-led/outputs/format_validate.txt](../../case1-555-breathing-led/outputs/format_validate.txt)。该现象属客户端导出器与 `format validate` 校验 schema 的版本差异，不影响工程在桌面端正常打开、DRC 与网表检查。
