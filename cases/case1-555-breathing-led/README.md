# Case 1：锂电供电 Type-C 充电 555 呼吸灯板（Rev 1.1 · 4 层 `JLC04161H` 完整制造闭环）

## 测试目标

验证插件在官方热身场景下，从空白工程创建本地 `.eprj3`、检索真实 LCSC 基础库/优选库料号、绘制原理图、应用 **4 层 `JLC04161H`** 免费工艺规则、确定性正交 A\* 布线至 0 DRC、经 `hardware-reviewer` 独立总工审图闭环修复电气缺陷（Rev 1.0 `FAIL 6.4/10` → Rev 1.1 `PASS WITH WARNINGS 8.3/10`），并最终通过 `export_fab_pack.js` 导出完整制造包（Gerber / BOM / CPL / STEP）的端到端能力。

## 可离线复现工程

- [project.eprj3/Case1_555_Breathing_LED.eprj3](project.eprj3/Case1_555_Breathing_LED.eprj3)（`HALF_OFFLINE` 维护的本地 `.eprj3` 目录工程，含 `P1.esch2` 与 `PCB1.epcb2`）

## Rev 1.1 实测验证结果（2027-01-01，如实记录）

- **环境**：`JLCEDA Pro 4.1.148.7025a4ca`（`HALF_OFFLINE` 模式）
- **板框与叠层**：`30.0 × 20.0 mm`（`1181 × 787 mil`，`600 mm²`，较 Rev 1.0 缩减 `31.4%`），**4 层 `JLC04161H`**（`Top=1`, `In1_GND=15`, `In2_GND=16`, `Bot_GND=2`），顶层单面贴装，20 颗真实 LCSC 器件（14 个 BOM 料号，其中 9 项为基础库）。
- **Rev 1.0 → Rev 1.1 电气 Blocker 全闭环**：
  - `[B-01]` `U2` 由 `NE555DR`（`4.5 V` 起步）替换为 TI CMOS 555 `LMC555CMX/NOPB`（`C90760`，`1.5–15 V`，`150 µA`）。
  - `[B-02]` `Q1` 由 `S8050` 替换为低阈值基础库 N-MOS `AO3400A`（`C20917`）+ 源极负反馈 `R6=150 Ω`（`C22808`）+ 红灯 `LED2=KT-0603R`（`C2286`），消除 RC 节点基极分流并在 `3.3–4.2 V` 锂电全区间保持正 $V_{DS}$ 裕量。
  - `[B-03]` `R3` 由 `2 kΩ`（`600 mA`）改为基础库 `3.9 kΩ`（`C23018`，`I_CHG = 308 mA < 500 mA` PTC 保持电流，并将 `TP4056` 最坏功耗压至 `≤ 0.52 W`）。
  - `[B-04]` 直接从 `PCB1.epcb2` 封装定义、网表与 `CPL.csv` 核验 `LED0603-R-RD`（`C2286`）`Pad 1 = A(+)`、`Pad 2 = K(-)` 极性一致。
  - 同步补齐 `C6` `100 nF`（`C14663`）`U1.4` 退耦、加宽 `+5V`/`VBAT` 至 `15 mil`、重命名 `$1N32 → CHRG_LED_A`、显式标注全部 20 颗位号与正负极丝印。
- **布线结果**：`route_ortho_astar.js`（**0% 自动布线**，`layers: 4`，4L 免费 `8/18 mil` 过孔，`5.0 mil` 信号 / `15.0 mil` 电源主干），耗时 **`4.00 s`**，**`28/28` 连通**、`GND` 过孔 **`18/18`**、`ripupCount: 0`、`ratlineCount: 0`、`drcTotal: 0`（`rebuiltPours: 4`, `drcState: "passed"`, `routeClean: true`）。
- **原理图 ERC 与全量网表**：ERC = `0` 错误；`verify_netlist_parity.js` **20/20 通过**（0 引脚不匹配）。
- **制造包实机导出（`export_fab_pack.js`，耗时 `3.04 s`）**：
  - `Gerber.zip`（`70,706 B`，17 个 Gerber/钻孔/飞针文件，含 `GTL`/`G1`/`G2`/`GBL`/`GKO`/`DRL`）
  - `BOM.csv`（`2,284 B`，14 行 / 20 颗，全实库 LCSC C 号）
  - `CPL.csv`（`9,778 B`，`mm` 单位，20 颗顶层坐标）
  - `STEP`（`1,293,754 B`，AP214 `ISO-10303-21` 3D 装配体）
- **独立审图结论**：[outputs/hardware_review.md](outputs/hardware_review.md) 给出 **`PASS WITH WARNINGS`（0 Blocker / 4 Warnings / `8.3 / 10`）**，通过 `7.5/10` 预投板门禁。

## 2D 渲染预览

![Case 1 Rev 1.1 30x20mm 4L PCB 2D 渲染图](outputs/pcb_2d.png)

## 原始证据文件

- 2D 渲染图：[outputs/pcb_2d.png](outputs/pcb_2d.png)
- DRC 复检报告：[outputs/drc_report.json](outputs/drc_report.json)
- 全量网表对照：[outputs/netlist_report.json](outputs/netlist_report.json)
- 制造包导出报告：[outputs/fab_export_report.json](outputs/fab_export_report.json)
- 制造交付文件：[outputs/fab/Case1_555_Rev1_1_Gerber.zip](outputs/fab/Case1_555_Rev1_1_Gerber.zip) · [outputs/fab/Case1_555_Rev1_1_BOM.csv](outputs/fab/Case1_555_Rev1_1_BOM.csv) · [outputs/fab/Case1_555_Rev1_1_CPL.csv](outputs/fab/Case1_555_Rev1_1_CPL.csv) · [outputs/fab/Case1_555_Rev1_1.step](outputs/fab/Case1_555_Rev1_1.step)
- 独立总工审图报告：[outputs/hardware_review.md](outputs/hardware_review.md)
- 结构化运行记录：[outputs/run_record.json](outputs/run_record.json)
- 格式校验原始输出：[outputs/format_validate.txt](outputs/format_validate.txt)（记录了 `v4.1.148` 导出器与 `format validate` 的 schema 差异）
