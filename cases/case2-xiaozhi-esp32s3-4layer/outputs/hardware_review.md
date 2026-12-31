# Case 2 硬件复审记录（2026-12-31）

## 结论

**PASS WITH WARNINGS**。未发现已证实的阻断项。完整网表 parity 通过，28 颗器件的 PCB/原理图引脚网络一致；复建两块铺铜后 DRC 为 0、ratlines 为 0。此结论不代表制造放行。

## 复核通过项

- **板框和布线**：2 层，`52.0 × 42.0 mm`（`2047 × 1654 mil`）；28 颗器件；连接 `57/57`；实板信号线宽 `5.0 mil`。
- **网表**：`verify_netlist_parity.js` 全量检查 `componentCount=28`、`passed=true`，所有器件无 pin mismatch、expected mismatch 或 issue。F1 Pin 1=`VBUS_RAW`、Pin 2=`+5V`；USB CC1/CC2 分开下拉；U1/U3、J1、SPK1 网络与原理图匹配。
- **规则检查**：铺铜重建 2 个区域；`drcTotal=0`、`ratlineCount=0`、`drcState="passed"`。
- **天线和丝印**：U1 天线区上下层禁布/禁铜规则沿用前次核查；U1 位号、SW1/SW2 位号及 SPK+/SPK− 极性字样已调整。2D 图可见 J1 八个逐脚标签和扬声器极性标识。
- **3D 预览**：交互式 3D 视图成功加载并目视检查。EDA PNG 导出流程已尝试，但没有在 Case 2 输出目录确认到 `pcb_3d.png`，因此不把截图归档或 STEP/外壳间隙核查记为通过。

## 五维评分

| 维度 | 得分 |
| --- | ---: |
| Compactness / Balance | 1.5 / 2 |
| Grid Alignment | 1.6 / 2 |
| Trace Flow & Bus Parallelism | 1.5 / 2 |
| Via Geometry | 1.4 / 2 |
| Silkscreen Polish | 1.7 / 2 |
| **总分** | **7.7 / 10** |

## 投板前警告

- 核实 U2（AMS1117 类稳压器）的输入/输出电容、ESR、负载和散热条件；DRC 与网表检查不能证明稳压器稳定性或热裕量。
- 核实 U3 功放本地储能、U1/U3 旁路电容和热设计；确认 C6 的 ESP_EN RC 参数及 LCD_BLK 驱动电流能力。
- 评估 UART TXD0/RXD0/GND 恢复测试点。
- 保存可归档 3D PNG，并导出 STEP 后检查连接器外伸和外壳间隙。

## 证据

- [2D PCB 渲染](pcb_2d.png)
- [DRC 报告](drc_report.json)
- [全量网表报告](netlist_report.json)

最近一轮 live 检查：全量网表 parity `passed=true`（28 颗）；DRC `passed`（0 DRC / 0 ratlines，重建 2 个铺铜区）。
