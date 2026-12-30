# Case 1：锂电供电 Type-C 充电 555 呼吸灯板（正常 · 基础）

## 测试目标

验证插件在官方热身场景下，从自然语言需求到可打样 PCB 的端到端闭环能力（禁用自动布线、LCSC 真实料号、0 飞线 / 0 DRC、2D/3D 审图）。

## 推荐输入提示词

```text
请使用 lceda-pro 插件，设计一块锂电池供电的 555 呼吸灯板，支持 Type-C 充电。要求：
1. 器件优先使用立创基础库真实 C 编号（Type-C 含 CC1/CC2 5.1kΩ 下拉）；
2. 使用紧凑布局与确定性正交 A* 布线（禁用自动布线）；
3. 输出 DRC 诊断、丝印整理结果、2D/3D 渲染与 5 维美观度评分；
4. 收口至 0 飞线、0 DRC 错误。
```

## 运行与验收命令

```powershell
# 确认会话
lceda-pro session list | Out-String

# 正交 A* 布线（按实际板框尺寸传参）
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/route_ortho_astar.js" --args '{"boardWidth":35,"boardHeight":25}' | Out-String

# DRC 与飞线复检
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String

# 丝印整理与 2D/3D 渲染导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/silkscreen_tidy.js" --args '{"boardWidth":35,"boardHeight":25}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/capture_2d_3d.js" --args '{"include3D":true}' | Out-String
```

## 预期验收标准

- [ ] 原理图 ERC 无阻断错误，电源/GND 命名规范，Type-C CC1/CC2 含 5.1kΩ 下拉。
- [ ] BOM 器件均为可核验 LCSC `Cxxxxxx` 编号，无伪编号。
- [ ] 全程未调用 `autoRouting` / `startAutoRouting`。
- [ ] 最终 `ratlines = 0`，`DRC Error = 0`，2D/3D 视觉评分 ≥ `8.5/10`。

## 当前状态

- **待运行**（计划作为第 1 个完整闭环验证并留存运行日志、`.eprj3` 及截图）。
