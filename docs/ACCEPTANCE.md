# 目标验收表（Acceptance Matrix）

本表逐项对应报名立项提交的 `项目目标简述`，所有状态以当前实际运行证据为准。

## 一、核心目标验收

| ID | 立项目标 | 验收标准 | 对应模块 / 文件 | 当前状态 | 备注 / 待办 |
| --- | --- | --- | --- | --- | --- |
| G1 | 硬编码 `JLC04161H` 4 层免费打样规则实现双面紧凑布局 | ≤ `100×100 mm`、`0.09 mm` 线宽间距、`0.20×0.45 mm` 过孔、免费过孔塞油、禁用 4L 收费盘中孔；4L 双面布局面积目标 `1.2×–1.6×` | `skills/lceda-pcb-design/scripts/apply_4layer_jlc_rules.js`、`skills/lceda-pcb-design/references/compact-aesthetics-playbook.md`、`rules/AGENTS.md` | **已实现** | 脚本通过 `AsyncFunction` 语法校验，需在 Case 1/2 中归档规则生效截图与 JSON 日志 |
| G2 | 禁用自动布线，确定性正交 A\* + Rip-up & Retry 实现 0 飞线 0 DRC | 不调用 `autoRouting` / `startAutoRouting`；交错 `4.0 mil` 扇出、`__NONET__` 避障、动态 `viaBlock` 保护、安全铺铜；最终 `ratlines = 0`、`DRC Error = 0` | `skills/lceda-pcb-design/scripts/route_ortho_astar.js`、`skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js` | **已达成（2L 0/0）** | 引擎已升级为纯内存 Rip-up & Retry + 混合单位 TH 焊盘修复；Case 2（2L `54.0×44.0 mm`）实测 `56/56`、`planeViaFailed: []`、`ratlineCount: 0`、`drcTotal: 0`（`passed`） |
| G3 | 真实 LCSC 基础/优选库料号校验与规格书建库，消除伪 C 号幻觉 | 禁止虚构 `Cxxxxxx`；识别并拦截 `/^C99\d{7,}$/` 等社区伪编号；缺失/未验证料号显式标红 | `skills/lceda-bom-sourcing/SKILL.md`、`skills/lceda-bom-sourcing/references/golden-blocks-bom.md`、`agents/datasheet-librarian.md` | **已实现** | 已固化 6 大黄金积木及 `batchSearchDevices` 模板；已实测锚点 `C165948` / `C2827654` / `C6186` |
| G4 | 独立 `hardware-reviewer` 预投板审计 + 2D/3D 美观度评分门禁（≥8.5/10）+ 多模型实测 | 导出 2D + 3D 光追渲染并经 `read_file` 检查；独立输出 Blocker/Warning 与 5 维评分；同一版本通过 ≥2–3 家模型厂商实测 | `agents/hardware-reviewer.md`、`skills/lceda-pcb-design/scripts/capture_2d_3d.js`、`benchmarks/README.md` | **审图已跑通 / 待打磨与多模型实测** | Case 2 已输出 2D 审图报告（`6.3/10`，2 Blockers `[RF-01, PWR-01]` / 11 Warnings / 4 Info）；无头 3D 光追超时，待修复审计项并补充多模型厂商验证 |

## 二、正常与异常场景验收样例

| 用例 | 场景类型 | 输入与操作 | 预期验收结果 | 当前状态 |
| --- | --- | --- | --- | --- |
| Case 1 | 正常 · 基础 | 锂电供电 Type-C 充电 555 呼吸灯板（需求 → 选型 → 布局 → 正交 A\* 布线） | 生成 `.eprj3` / 2D+3D 图，0 飞线 / 0 DRC，BOM 无伪 C 号 | **待运行** |
| Case 2 | 正常 · 复杂实战 | 小智 ESP32-S3 AI 语音助手板（ESP32-S3 + MAX98357A + 麦 + 屏 + Type-C；按需转 2L 单面 `54.0×44.0 mm`） | 天线净空挖空、0 飞线 / 0 DRC、`hardware-reviewer` 无 Blocker、输出 Gerber/BOM/CPL/STEP | **0 飞线 / 0 DRC 已达成**（证据见 `cases/case2-xiaozhi-esp32s3-4layer/outputs/`；待收口 `[RF-01, PWR-01, SLK-01]` 后导生产包） |
| Case 3 | 异常 · 故障注入自愈 | 在 `.eprj3` 与 PCB 中故意注入未连接飞线、安全间距违规、伪 C 号（`C99xxxxxxx`）、孤立封装及缺失去耦电容 | `lceda-eprj3-doctor` + `drc_diagnose_and_fix.js` + `hardware-reviewer` 逐项精确检出并输出坐标/对象 ID，修复后复检归零 | **待运行** |
| Case 4（边界） | 异常 · 拥塞与未验证料号 | 细间距高拥塞触发 Rip-up & Retry；输入未验证料号查询 | 不降级为 pad-grazing 硬挤，显式重试并输出未通对；未验证料号明确标红拦截，不静默放行 | **待归档日志**（逻辑已内置于 `route_ortho_astar.js` 与 `lceda-bom-sourcing`） |
