# Case 1：锂电供电 Type-C 充电 555 呼吸灯板（4 层 `JLC04161H` 实测原型）

## 测试目标

验证插件在官方热身场景下，从空白工程创建本地 `.eprj3`、检索真实 LCSC 基础库/优选库料号、绘制原理图、应用 **4 层 `JLC04161H`** 免费工艺规则、确定性正交 A\* 布线至 0 DRC，并经 `hardware-reviewer` 独立总工审图拦截真实电气缺陷的完整闭环能力。

## 可离线复现工程

- [project.eprj3/Case1_555_Breathing_LED.eprj3](project.eprj3/Case1_555_Breathing_LED.eprj3)（`HALF_OFFLINE` 创建的本地 `.eprj3` 目录工程，含 `P1.esch2` 与 `PCB1.epcb2`）

## 实测验证结果（2026-12-31，如实记录）

- **环境**：`JLCEDA Pro 4.1.148.7025a4ca`（`HALF_OFFLINE` 模式）
- **板框与叠层**：`35.0 × 25.0 mm`（`1378 × 984 mil`），**4 层 `JLC04161H`**（`Top=1`, `In1_GND=15`, `In2_GND=16`, `Bot_GND=2`），顶层单面贴装，19 颗真实 LCSC 器件、14 个网络（含 `USB1 C165948`、`F1 C207022`、`U1 TP4056 C16581` 基础库、`U2 NE555DR C7593` 基础库、`Q1 S8050 C727135`、`J1 C131337`、`LED1 C2286`、`LED2 C72041` 及全基础库阻容）。
- **布线结果**：`route_ortho_astar.js`（**0% 自动布线**，4L 免费 `8/18 mil` 过孔，`5.0 mil` 信号 / `10.0 mil` 电源），耗时 **`5.05 s`**，**`27/27` 连通**、`GND` 过孔 **`17/17`**、四周缝合过孔 **`14` 颗**、`ripupCount: 0`、`ratlineCount: 0`、`drcTotal: 0`（`rebuiltPours: 4`, `drcState: "passed"`）。
- **原理图 ERC 与全量网表**：ERC = `0` 错误；`verify_netlist_parity.js` **19/19 通过**（0 引脚不匹配）。
- **独立审图结论（重要价值演示）**：[outputs/hardware_review.md](outputs/hardware_review.md) 如实给出 **`FAIL (BLOCKERS PRESENT)` / `6.4 / 10`**——尽管 ERC/DRC/网表全部为 0，独立总工代理精准拦截了 4 项真实电气隐患：`[B-01]` `NE555DR` 最低工作电压 `4.5 V` 高于单节锂电 `3.0–4.2 V`；`[B-02]` 蓝光 `LED2` $V_f$ 与 `Q1` 射极跟随压降裕量不足及 `R5=100kΩ` 基极电流分流；`[B-03]` `F1` `500 mA` 保持电流低于 `R3=2kΩ` 设定的 `600 mA` 充电电流；`[B-04]` `LED1`/`LED2` 实际封装 Pin 1/2 极性需复核。投板前需按报告升版 Rev 1.1。

## 原始证据文件

- 2D 渲染图：[outputs/pcb_2d.png](outputs/pcb_2d.png)
- DRC 复检报告：[outputs/drc_report.json](outputs/drc_report.json)
- 全量网表对照：[outputs/netlist_report.json](outputs/netlist_report.json)
- 独立总工审图报告：[outputs/hardware_review.md](outputs/hardware_review.md)
- 结构化运行记录：[outputs/run_record.json](outputs/run_record.json)
- 格式校验原始输出：[outputs/format_validate.txt](outputs/format_validate.txt)（记录了 `v4.1.148` 导出器与 `format validate` 的 schema 差异）

## 当前状态

- **已跑通并归档（4L `JLC04161H` 0 DRC / 0 飞线 / 19/19 网表 parity）**；独立复审识别出 4 项真实电气 Blocker（待 Rev 1.1 替换 CMOS 555、改驱动与充电电阻、复核 LED 极性并导出 Gerber/BOM/CPL/3D/STEP）。
