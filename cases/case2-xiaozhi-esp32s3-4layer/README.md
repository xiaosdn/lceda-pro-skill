# Case 2：小智 ESP32-S3 AI 语音助手（已收口为 2 层 52×42 mm 单面贴装 0 DRC 原型）

## 测试目标

验证插件在多模块消费电子场景（ESP32-S3 Wi-Fi/BLE + MAX98357A I2S 功放 + INMP441 MEMS 麦克风 + 8P SPI 显示屏 + Type-C + 按键）下的确定性正交 A\* 布线、纯内存 Rip-up & Retry、混合单位通孔焊盘避让、丝印整理与 `hardware-reviewer` 独立预投板审计能力。

> **架构演进说明**：早期为 `40.0 × 34.0 mm` 4 层双面贴装原型（当时尚余 `8 飞线 / 61 DRC`）；后按实际打样与布局需求调整为 **2 层单面贴装（`52.0 × 42.0 mm / 2047 × 1654 mil`）**，所有 28 颗器件均位于顶层 `Layer 1`，实现 **0 飞线 / 0 DRC**。

## 实测验证结果（2026-12-31，如实记录）

- **板框与叠层**：`52.0 × 42.0 mm`（`2047 × 1654 mil`），**2 层** FR-4 1 oz，顶层单面贴装（28 颗元件全部位于 `Layer 1`，底层为 `GND` 铺铜与垂直走线通道）。
- **关键参数**：`12/24 mil`（`0.30/0.60 mm`）嘉立创 2L 免费过孔、`5.0 mil` 实测信号线、`8.0 mil` `+5V`/`+3V3`/`SPK_P`/`SPK_N`、双面 `GND` 铺铜（`10 mil` 间距）。
- **布线引擎**：100% 确定性正交 A\* + 纯内存 Rip-up & Retry（`route_ortho_astar.js`，**0% 自动布线**），耗时 **`14.1 s`**。
- **DRC 与连通性（丝印整理 + 铺铜重建后复检）**：
  - `routedPairs`: **`57 / 57`**（`failedPairs: []`）
  - `planeViaCounts`: **`GND: 43`**（`planeViaFailed: []`，43/43 GND 焊盘连通）
  - `ratlineCount`: **`0`**
  - `drcTotal`: **`0`**（`drcState: "passed"`）

## 验证证据文件

- 2D 渲染图：[outputs/pcb_2d.png](outputs/pcb_2d.png)
- 交互式 3D 预览已在嘉立创 EDA 中加载并目视检查；批处理 `PCB_RayTracerEngine` 光追仍超时，暂未生成 `pcb_3d.png` 文件。
- DRC 复检报告：[outputs/drc_report.json](outputs/drc_report.json)
- 原理图/PCB 网表对照：[outputs/netlist_report.json](outputs/netlist_report.json)
- 修复后预投板复核记录：[outputs/hardware_review.md](outputs/hardware_review.md)

## 修复后复核结论

- **已修复**：U1 天线区上下层禁铺铜/禁布线区域；USB `VBUS_RAW` 到 `+5V` 的 F1（LCSC `C7472568`，500 mA hold / 1 A trip）；J1 八个逐焊盘居中标签。
- **实时复检**：`0` DRC、`0` ratlines，状态 `passed`；最新 2D 图和 JSON 记录已归档。
- **后续投板前检查**：F1 原理图与 PCB 网表已确认 Pin 1=`VBUS_RAW`、Pin 2=`+5V`；器件高度、连接器外伸与外壳干涉的 STEP 核查、AMS1117 稳定性/热设计、功放储能与去耦、UART 测试点仍需复核。三处丝印已修正并经正式复审。

## 复现命令

```powershell
# 1. 确定性正交 A* + 纯内存 Rip-up & Retry（2L 参数）
lceda-pro invoke --session <session-id> --timeout 180000 --code-file "skills/lceda-pcb-design/scripts/route_ortho_astar.js" --args '{"layers":2,"boardWidth":2047,"boardHeight":1654,"viaHole":12,"viaDia":24,"defaultSignalWidth":5.0,"fineEscapeWidth":5.0,"planeNets":["GND"]}' | Out-String

# 2. 丝印整理与 DRC 复检
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/silkscreen_tidy.js" --args '{"boardWidth":2047,"boardHeight":1654}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String
```

## 当前状态

- **0 飞线 / 0 DRC 已达成**；`[RF-01]`、`[PWR-01]`、`[SLK-01]` 已修复并复检。剩余投板前检查见上文和 [outputs/hardware_review.md](outputs/hardware_review.md)。
