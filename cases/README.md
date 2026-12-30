# 测试案例索引（3 个可运行验收案例）

为满足赛事复现要求，本仓库规划并持续归档 **3 个可运行测试案例**（覆盖基础正常场景、复杂 4 层实战场景、以及异常故障注入与自愈场景）。

| 案例目录 | 类型 | 核心验证能力 | 当前状态 |
| --- | --- | --- | --- |
| [case1-555-breathing-led](case1-555-breathing-led/README.md) | 正常 · 基础 | 锂电 Type-C 充电 555 呼吸灯板，验证需求 → 选型 → 布局 → 正交 A\* 布线 → 0 DRC 闭环 | **待运行** |
| [case2-xiaozhi-esp32s3-4layer](case2-xiaozhi-esp32s3-4layer/README.md) | 正常 · 复杂 4 层 | 小智 ESP32-S3 AI 语音助手（40×34mm 4L 双面贴装），验证 `JLC04161H`、天线/槽孔挖空、双审门禁 | **原型已建 / 待 0-DRC 收口** |
| [case3-fault-injection-doctor](case3-fault-injection-doctor/README.md) | 异常 · 自愈验证 | 故障注入（飞线/间距冲突/伪 C 号/孤立封装/缺去耦电容），验证 `lceda-eprj3-doctor` 与 `hardware-reviewer` 精准检出与修复 | **待运行** |

## 统一复现前置条件

1. 打开嘉立创 EDA 专业版桌面客户端（`v4.1.70+`，3D 光追导出需 `v4.1.79+`）。
2. 执行 `lceda-pro doctor | Out-String` 与 `lceda-pro session list | Out-String` 确认桥接在线。
3. 运行结果日志与截图统一保存在对应案例目录下的 `outputs/`（如需提交大文件或二进制，请确认符合 Git 体积要求）。
