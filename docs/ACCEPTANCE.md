# 目标验收表（Acceptance Matrix）

本表逐项对应报名立项提交的 `项目目标简述`，所有状态以当前实际运行证据为准。

## 一、核心目标验收

| ID | 立项目标 | 验收标准 | 对应模块 / 文件 | 当前状态 | 备注 / 待办 |
| --- | --- | --- | --- | --- | --- |
| G1 | 硬编码 `JLC04161H` 4 层免费打样规则实现双面紧凑布局 | ≤ `100×100 mm`、`0.09 mm` 线宽间距、`0.20×0.45 mm` 过孔、免费过孔塞油、禁用 4L 收费盘中孔 | `skills/lceda-pcb-design/scripts/apply_4layer_jlc_rules.js`、`compact-aesthetics-playbook.md`、`rules/AGENTS.md` | **已达成（4L 实板闭环）** | Case 1 Rev 1.1 已在 **4 层 `JLC04161H`（`30.0×20.0 mm`、`8/18 mil` 免费过孔、4 层铺铜）** 实测 `0 DRC / 0 ratlines` 并导出 Gerber/BOM/CPL/STEP |
| G2 | 禁用自动布线，确定性正交 A\* + Rip-up & Retry 实现真实多层布线、0 飞线和 0 DRC | 不调用 `autoRouting` / `startAutoRouting`；`__NONET__` 避障、动态 `viaBlock` 保护、安全铺铜；4L 搜索四个铜层并要求内层信号线；最终 `ratlines = 0`、`DRC Error = 0` | `skills/lceda-pcb-design/scripts/route_ortho_astar.js`、`drc_diagnose_and_fix.js`、`verify_netlist_parity.js` | **2L 已达成；新 4L 多层路由器待实板复测** | Case 1 旧版 `4.00 s / 28/28 / 0/0` 记录早于内层信号路由升级，不能证明 Inner1/Inner2 有信号线。Case 2（2L `52×42 mm`）`57/57`、`43/43 GND`、`0/0`（末段 `USB_DP`/`USB_DN` 曾用单次脚本过桥闭合）。 |
| G3 | 真实 LCSC 基础/优选库料号校验与规格书建库，防伪 C 号 | 禁止虚构 `Cxxxxxx`；识别并拦截 `/^C99\d{7,}$/` 等社区伪编号；缺失/未验证料号显式标红 | `skills/lceda-bom-sourcing/SKILL.md`、`golden-blocks-bom.md`、`agents/datasheet-librarian.md` | **已达成（拦截 + 实单 BOM 通过）** | Case 1 Rev 1.1 全部 20 颗器件（14 BOM 行，9 基础库）均为实库 LCSC C 号；Case 3 注入 `C9900012345` 后被精准标红拦截 |
| G4 | 独立 `hardware-reviewer` 预投板审计 + 2D/3D 评分门禁（≥7.5/10；≥8.5/10 为优秀目标）+ 多模型实测 | 零已确认 Blocker、零 DRC、零 ratlines、评分 ≥7.5/10；独立输出 Blocker/Warning 与 5 维评分；兼容性测试使用同一版本与同一组案例 | `agents/hardware-reviewer.md`、`capture_2d_3d.js`、`export_fab_pack.js`、`benchmarks/README.md` | **基本达成（双案例 0 Blocker 通过）** | Case 1 Rev 1.1 0 Blocker / `8.3/10` + 真实 Gerber/BOM/CPL/STEP 归档；Case 2 0 Blocker / `7.7/10`；Gemini + GPT 已实测，Claude Code 待测 |

## 二、正常与异常场景验收样例

| 用例 | 场景类型 | 输入与操作 | 预期验收结果 | 当前状态 |
| --- | --- | --- | --- | --- |
| Case 1 | 正常 · 基础（4L） | 锂电供电 Type-C 充电 555 呼吸灯板（Rev 1.1，`project.eprj3`、4L `JLC04161H` `30.0×20.0 mm`） | 生成 `.eprj3` / 2D 图 / Gerber / BOM / CPL / STEP，0 飞线 / 0 DRC，BOM 无伪 C 号，审图无 Blocker，且 Inner1/Inner2 都有信号线 | **旧版电气/制造证据已归档；新路由器重布与全层信号线证据待补，旧 `0/0` 不计为多层路由验收。** |
| Case 2 | 正常 · 复杂实战（2L） | 小智 ESP32-S3 AI 语音助手板（2L 单面 `52.0×42.0 mm / 2047×1654 mil`、28 颗、`57/57`） | 天线净空挖空、0 飞线 / 0 DRC、`hardware-reviewer` 无 Blocker、输出生产包 | **0/0 与 28/28 parity 通过，0 Blocker（`7.7/10`），交互式 3D 已查**（3D PNG/STEP/Gerber 待补） |
| Case 3 | 异常 · 故障注入自愈 | 基于 `baseline.eprj3` 注入未连接飞线、安全间距违规、伪 C 号（`C9900012345`）、网表错配、缺 `C4` 去耦电容 | 逐项精确检出并输出坐标/对象 ID，修复后复检归零 | **已完成（5/5 检出 + 恢复后 `0 DRC / 0 ratlines / 19/19 parity`）** |
| Case 4（边界） | 异常 · `format validate` schema 差异 | 对 `v4.1.148` 原生保存的 `.esch2`/`.epcb2` 执行 `lceda-pro format validate` | 如实记录校验输出与原因 | **已归档**（`P1.esch2` 47 条 / `PCB1.epcb2` 132 条，属客户端导出器与 validator schema 版本差异，见 Case 1 `outputs/format_validate.txt`） |
