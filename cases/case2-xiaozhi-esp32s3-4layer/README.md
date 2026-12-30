# Case 2：小智 ESP32-S3 AI 语音助手 4 层双面板（正常 · 复杂 4 层）

## 测试目标

验证插件在多模块高密度消费电子场景（Wi-Fi/BLE + I2S 音频功放 + MEMS 麦克风 + 显示屏 + Type-C + 按键）下的 4 层 `JLC04161H` 免费工艺规则、双面微收纳布局、天线/槽孔双挖空安全铺铜、确定性正交 A\* 布线与 `hardware-reviewer` 预投板审计能力。

## 硬件规格与原型现状（如实记录）

- **板框与叠层**：`40.0 × 34.0 mm`，4 层 `JLC04161H`（`Top`: `U1` ESP32-S3、`USB1`、`MK1`、`SPK1`、`J1`；`Inner1`: GND；`Inner2`: `+3V3`；`Bottom`: `U2`、`U3`、`U4`、`SW1-3` 与阻容件）
- **当前原型进度**：已走通 `44/44` 对正交 A\* 布线（含最终 `AMP_SD_MODE` 走线），`Track/Via/Other/Diff` 错误清零。
- **尚未收口指标（待下一步清零）**：
  - `ratlines`: `8`
  - `drcTotal`: `61`（`Safe Spacing: 45`、`No Connection: 15`、`Netlist Error: 1`）

> 注：以上数值来自桌面客户端实测原型工程，**尚未达到 0 DRC**，待后续收口并归档完整 Gerber / BOM / CPL / STEP 证据。

## 运行与复现命令

```powershell
# 1. 应用 4 层叠层与嘉立创 1oz 免费工艺规则
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/apply_4layer_jlc_rules.js" --args '{}' | Out-String

# 2. 确定性正交 A* + Rip-up & Retry 布线
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/route_ortho_astar.js" --args '{"boardWidth":40,"boardHeight":34}' | Out-String

# 3. DRC 分组坐标诊断与飞线导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String

# 4. 丝印整理与 2D/3D 光追导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/silkscreen_tidy.js" --args '{"boardWidth":40,"boardHeight":34}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/capture_2d_3d.js" --args '{"include3D":true}' | Out-String
```

## 预期验收标准

- [ ] `JLC04161H` 4 层免费工艺合规（≤ `100×100 mm`、无 4L 收费盘中孔、免费过孔塞油）。
- [ ] 天线区域全层净空，USB-C 槽孔区域铺铜挖空，麦克风与喇叭功放对角隔离。
- [ ] `ratlines = 0`、`DRC Error = 0`（清除剩余 `Safe Spacing: 45` / `No Connection: 15` / `Netlist Error: 1`）。
- [ ] `hardware-reviewer` 无 Blocker，2D/3D 评分 ≥ `8.5/10`。
- [ ] 导出并核验 Gerber / BOM / CPL / STEP 生产包。

## 当前状态

- **原型已建 / 待 0-DRC 收口与生产包归档**。
