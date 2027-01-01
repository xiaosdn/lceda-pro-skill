# 多模型厂商兼容性实测记录（Benchmarks）

依据赛事规则，本目录用于记录**同一插件版本**与**同一组 3 个测试案例**在不同模型厂商下的真实运行结果。只统计实测过的厂商，同一家厂商只计一次，严禁填入未实测结果。

## 厂商实测矩阵

| 厂商 | 宿主 / 客户端 | 模型名称与用途 | 测试插件版本 | Case 1 (555 4L) | Case 2 (ESP32-S3 2L) | Case 3 (故障注入) | 证据目录 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Google** | Google Antigravity | Gemini（已有运行记录） | `v1.0.0` (Rev 1.1 + `fb6e2ed` 硬化脚本) | **0 DRC / 0 飞线 / 20/20 parity / 0 Blocker (`8.3/10`) + Gerber/BOM/CPL/STEP**（`4.00 s`，`30×20 mm` 4L） | **0 DRC / 0 飞线 / 28/28 parity**（`52×42 mm` 2L） | **5/5 faults detected + recovery 0/0** | `cases/case1-555-breathing-led/outputs/`, `cases/case2-xiaozhi-esp32s3-4layer/outputs/`, `cases/case3-fault-injection-doctor/outputs/` |
| **OpenAI** | Codex / GPT | GPT（已有 Case 2 复核记录） | `v1.0.0` (commit `f83a380`) | _not run on the board_ | **28/28 pin-net parity + 0 DRC + independent review `PASS WITH WARNINGS` (`7.7/10`)** | _not rerun on the committed baseline_ | `cases/case2-xiaozhi-esp32s3-4layer/outputs/` |

> Case 2 的目录名保留历史 `4layer` 字样；该样例当前是 **2L**，见它自己的 README。Case 1/3 项目文件已归档，但这不代表 GPT 或 Claude Code 已在这些案例上完成实测。只给有可追溯记录的 provider 填结果；每次新跑应补 OS、精确模型/宿主版本与对应 Git commit。

## 单次实测归档格式

后续补充 `benchmarks/<vendor>/REPORT.md` 时包含：

1. **环境信息**：操作系统、嘉立创 EDA 专业版版本号（当前实测 `4.1.148.7025a4ca`）、宿主版本、模型精确版本、插件 Git Commit Hash。
2. **运行命令**：完整 CLI / MCP 调用命令与参数（去除个人密钥或敏感路径）。
3. **结果汇总**：Case 1–3 通过状态、`ratlines`、`DRC Error` 数、检出故障命中率、耗时。
4. **原始证据**：关键输出 JSON、DRC 诊断日志、2D/3D 导出截图。
