# Case 2：小智 ESP32-S3 AI 语音助手（已收口为 2 层 54×44 mm 单面贴装 0 DRC 原型）

## 测试目标

验证插件在多模块消费电子场景（ESP32-S3 Wi-Fi/BLE + MAX98357A I2S 功放 + INMP441 MEMS 麦克风 + 8P SPI 显示屏 + Type-C + 按键）下的确定性正交 A\* 布线、纯内存 Rip-up & Retry、混合单位通孔焊盘避让、丝印整理与 `hardware-reviewer` 独立预投板审计能力。

> **架构演进说明**：早期为 `40.0 × 34.0 mm` 4 层双面贴装原型（当时尚余 `8 飞线 / 61 DRC`）；后按实际打样与布局需求调整为 **2 层单面贴装（`54.0 × 44.0 mm`）**，所有 27 颗器件均位于顶层 `Layer 1`，实现 **0 飞线 / 0 DRC**。

## 实测验证结果（2026-12-31，如实记录）

- **板框与叠层**：`54.0 × 44.0 mm`（`2126 × 1732 mil`），**2 层** FR-4 1 oz，顶层单面贴装（27 颗元件全部位于 `Layer 1`，底层为 `GND` 铺铜与垂直走线通道）。
- **关键参数**：`12/24 mil`（`0.30/0.60 mm`）嘉立创 2L 免费过孔、`5.5 mil` 常规信号线、`4.0 mil` 细间距逃逸、`8.0 mil` `+5V`/`+3V3`/`SPK_P`/`SPK_N`、双面 `GND` 铺铜（`10 mil` 间距）。
- **布线引擎**：100% 确定性正交 A\* + 纯内存 Rip-up & Retry（`route_ortho_astar.js`，**0% 自动布线**），耗时 **`14.1 s`**。
- **DRC 与连通性（丝印整理 + 铺铜重建后复检）**：
  - `routedPairs`: **`56 / 56`**（`failedPairs: []`）
  - `planeViaCounts`: **`GND: 43`**（`planeViaFailed: []`，43/43 GND 焊盘连通）
  - `ratlineCount`: **`0`**
  - `drcTotal`: **`0`**（`drcState: "passed"`）

## 验证证据文件

- 2D 渲染图：[outputs/pcb_2d.png](outputs/pcb_2d.png)（无头模式下 `PCB_RayTracerEngine` 3D 光追 >90 s 超时，暂未生成 `pcb_3d.png`）
- DRC 复检报告：[outputs/drc_report.json](outputs/drc_report.json)
- 独立硬件总工预投板审计：[outputs/hardware_review.md](outputs/hardware_review.md)

## 独立审计结论（`hardware-reviewer`）

- **美学与紧凑度评分**：**`6.3 / 10`**（`1.2 + 1.5 + 1.5 + 1.2 + 0.9`）
- **问题计数**：**2 Blockers / 11 Warnings / 4 Info** — `VERDICT: FAIL (BLOCKERS PRESENT)`
- **待投板前收口项（下一步迭代目标）**：
  1. **`[RF-01]`（Blocker）**：复核并修复 `U1` 天线净空区（`Y ≈ 40.3–44.0 mm`）在双层铺铜中的实际挖空效果（确认天线馈电区域全层无铜）。
  2. **`[PWR-01]`（Blocker · 原理图级）**：在 `USB1` `VBUS` 入口补入 `500 mA – 1 A` SMD PTC 自恢复保险丝（`F1`）。
  3. **`[SLK-01]`（高优 Warning）**：将 `J1` 8P LCD 单行丝印拆分为 8 个与 `2.54 mm` 焊盘逐一居中的独立标签，消除 `GND` 偏移至 Pin 2 的误接风险。
  4. 其余 Warning（`AMS1117` 稳定性、`+5V` 音频大电容、`U3` 散热过孔阵列、UART 恢复测试点、丝印 `C1`/`U1`/`SW1-2`/极性标示、`Bottom` 缝合过孔栅栏、3D/STEP 核验）见 [outputs/hardware_review.md](outputs/hardware_review.md)。

## 复现命令

```powershell
# 1. 确定性正交 A* + 纯内存 Rip-up & Retry（2L 参数）
lceda-pro invoke --session <session-id> --timeout 180000 --code-file "skills/lceda-pcb-design/scripts/route_ortho_astar.js" --args '{"boardWidth":2126,"boardHeight":1732,"viaHole":12,"viaDia":24,"defaultSignalWidth":5.5,"fineEscapeWidth":4.0,"planeNets":["GND"]}' | Out-String

# 2. 丝印整理与 DRC 复检
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/silkscreen_tidy.js" --args '{"boardWidth":2126,"boardHeight":1732}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String
```

## 当前状态

- **0 飞线 / 0 DRC 已达成**（2L `54.0 × 44.0 mm` 原型 + 2D 渲染 + 独立审图已归档；待修复 `[RF-01]`、`[PWR-01]`、`[SLK-01]` 并导生产包）。
