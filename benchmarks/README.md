# 多模型厂商兼容性实测记录（Benchmarks）

依据赛事规则，本目录用于记录**同一插件版本**与**同一组 3 个测试案例**在不同模型厂商下的真实运行结果。只统计实测过的厂商，同一家厂商只计一次，严禁填入未实测结果。

## 厂商实测矩阵

| 厂商 | 宿主 / 客户端 | 模型名称与用途 | 测试插件版本 | Case 1 (555 4L) | Case 2 (ESP32-S3 2L) | Case 3 (故障注入) | 证据目录 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Google** | Google Antigravity | Gemini（本会话实测） | `v1.0.0` + `f83a380` 后的 `route_ortho_astar.js` | **0 DRC / 0 飞线 / 19/19 parity**（`5.05 s`，复审拦截 4 电气 Blocker） | **0 DRC / 0 飞线 / 28/28 parity**（`52×42 mm` 2L、`ANT_KEEPOUT`、`F1` PTC） | **5/5 故障精确检出 + 恢复 0/0** | `cases/case{1,2,3}/outputs/` |
| **OpenAI** | Codex / GPT | GPT（用户实测复核与收口） | `v1.0.0`（commit `f83a380`） | _已做脚本语法校验，待跑实板_ | **28/28 全量网表 parity + 0 DRC 复检 + 正式复审 `PASS WITH WARNINGS`（`7.7/10`）** | _待在新增基线 `.eprj3` 上复跑_ | `cases/case2-xiaozhi-esp32s3-4layer/outputs/` |
| Anthropic | Claude Code | _待实测_ | `v1.0.0` | 待测 | 待测 | 待测 | `benchmarks/anthropic/` |

> 说明：2026-12-31 前 OpenAI/GPT 曾因仓库缺少 Case 1/3 的本地 `.eprj3` 工程无法实跑；现已将 `cases/case1-555-breathing-led/project.eprj3` 与 `cases/case3-fault-injection-doctor/baseline.eprj3` 纳入仓库，GPT/Codex 与 Claude Code 均可在同一离线基线上完整复跑。

## 单次实测归档格式

后续补充 `benchmarks/<vendor>/REPORT.md` 时包含：

1. **环境信息**：操作系统、嘉立创 EDA 专业版版本号（当前实测 `4.1.148.7025a4ca`）、宿主版本、模型精确版本、插件 Git Commit Hash。
2. **运行命令**：完整 CLI / MCP 调用命令与参数（去除个人密钥或敏感路径）。
3. **结果汇总**：Case 1–3 通过状态、`ratlines`、`DRC Error` 数、检出故障命中率、耗时。
4. **原始证据**：关键输出 JSON、DRC 诊断日志、2D/3D 导出截图。
