# 测试案例索引（3 个验收案例）

本目录包含基础正常场景（4 层）、复杂实板场景（2 层）和异常故障注入场景，**3 个案例均已实际运行并归档原始证据**。

| 案例目录 | 类型 | 核心验证能力 | 当前状态 |
| --- | --- | --- | --- |
| [case1-555-breathing-led](case1-555-breathing-led/README.md) | 正常 · 基础（4L） | 锂电 Type-C 充电 555 呼吸灯板（Rev 1.1），本地 `.eprj3`、**4 层 `JLC04161H` `30.0×20.0 mm`**、`20` 颗真实 LCSC 器件、`4.00 s` 达成 0 DRC 并导出 Gerber/BOM/CPL/STEP | **已通过：0 DRC / 0 飞线 / 20/20 parity；独立复审 `PASS WITH WARNINGS`（0 Blocker、`8.3/10`）+ 完整制造包** |
| [case2-xiaozhi-esp32s3-4layer](case2-xiaozhi-esp32s3-4layer/README.md) | 正常 · 复杂实战（2L） | 小智 ESP32-S3 AI 语音助手（2 层 `52.0 × 42.0 mm / 2047 × 1654 mil`、28 颗、`57/57`） | **已实测 0 DRC / 0 飞线 / 28/28 parity；正式复审 `PASS WITH WARNINGS`（0 Blocker、`7.7/10`）** |
| [case3-fault-injection-doctor](case3-fault-injection-doctor/README.md) | 异常 · 自愈验证 | 克隆 Case 1 基线 `.eprj3`，注入 5 类故障（飞线/间距违规/伪 C 号/网表错配/缺去耦电容）并修复复检 | **已完成：5/5 故障精确检出，恢复后 `0 DRC / 0 飞线 / 19/19 parity` 通过** |

## 统一复现前置条件

1. 安装嘉立创 EDA 专业版桌面客户端（实测版本 `4.1.148.7025a4ca`）。
2. 执行 `lceda-pro doctor | Out-String` 与 `lceda-pro session list | Out-String` 确认桥接在线。
3. Case 1 与 Case 3 已内置离线 `.eprj3` 工程目录，可直接通过 `lceda-pro open --path <project.eprj3> --mode offline` 打开复现；原始输出均保存在对应 `outputs/`。
