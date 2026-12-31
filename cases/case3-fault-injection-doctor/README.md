# Case 3：`.eprj3` 与 PCB 故障注入自愈验证（已完成 5/5 检出与复检）

## 测试目标

验证插件在异常工程与边界输入下的健壮性：不盲目放行、不靠降级硬挤覆盖报错，能够准确检出缺陷坐标/对象 ID/伪料号并完成修复复检闭环。

## 基线工程（仓库内可离线复现）

- [baseline.eprj3/Case1_555_Breathing_LED.eprj3](baseline.eprj3/Case1_555_Breathing_LED.eprj3)（克隆自 Case 1 4 层 `JLC04161H` 0 DRC 工程；注入测试请在临时副本上运行）

## 实测验证结果（2026-12-31，5/5 全部命中）

- **环境**：`JLCEDA Pro 4.1.148.7025a4ca`（`OFFLINE` 模式）
- **故障态检出**：`drcTotal = 29`（`Safe Spacing = 22`、`No Connection = 6`、`Netlist Error = 1`）、`ratlineCount = 3`、`verify_netlist_parity.js` `passed = false`（精准命中 `C1` 伪料号 / `C3` 网表错配 / `C4` 缺失）、`fakeLcscCount = 1`（`C9900012345`）、`missingDecoupling = [U2/C4]`。
- **修复/恢复后复检**：`rebuiltPours = 4`、`drcTotal = 0`、`ratlineCount = 0`、`drcState = "passed"`、`verify_netlist_parity.js` `passed = true`（`19/19`）、`fakeLcscCount = 0`、`u2Vbat100nFCaps = ["C4"]`。

## 原始证据文件

### 基线 PCB 2D 图

下图展示故障注入前的基线板，与 Case 1 的 `PCB1.epcb2` 源文件 SHA-256 完全一致。它不代表注入故障后的板图。

![Case 3 故障注入前的基线 PCB 2D 图](outputs/pcb_2d.png)

- 完整对照报告：[outputs/fault_injection_report.md](outputs/fault_injection_report.md)
- 故障态 DRC + BOM 体检：[outputs/fault_drc_and_doctor.json](outputs/fault_drc_and_doctor.json)
- 故障态网表对照：[outputs/fault_netlist_report.json](outputs/fault_netlist_report.json)
- 修复态 DRC + BOM 体检：[outputs/repaired_drc_and_doctor.json](outputs/repaired_drc_and_doctor.json)
- 修复态网表对照：[outputs/repaired_netlist_report.json](outputs/repaired_netlist_report.json)
- 运行记录：[outputs/run_record.json](outputs/run_record.json)

## 复现命令

```powershell
# 1. 复制基线到临时目录（避免污染 baseline.eprj3）
Copy-Item -Recurse -Force "cases/case3-fault-injection-doctor/baseline.eprj3" "<temp>/case3_faulty.eprj3"
lceda-pro open --path "<temp>/case3_faulty.eprj3/Case1_555_Breathing_LED.eprj3" --headless true --mode offline | Out-String

# 2. 注入故障后执行 DRC 与全量网表对照
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/verify_netlist_parity.js" --args '{"boardName":"Board1"}' | Out-String
```

## 当前状态

- **已完成（5/5 故障精确检出 + 修复复检 0 DRC / 0 飞线 / 19/19 parity）**。
- 附带记录：`lceda-pro format validate` 对 `v4.1.148` 原生保存的 `.esch2`/`.epcb2` 报告导出器与 validator schema 版本差异（详见 [outputs/fault_injection_report.md](outputs/fault_injection_report.md)）。
