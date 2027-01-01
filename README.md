# lceda-pro 嘉立创 PCB 设计 Skill

> 参赛话题：**#嘉立创EDA AI生态热身赛**
>
> 参赛赛道：**AI Agent 赛道（Agent Skill / Workflow）** · 参赛项目名：`lceda-pro 嘉立创4层Skill` · 作者：王云

面向嘉立创 EDA 专业版（`lceda-pro`）的全流程 AI 硬件设计 Agent Skill 与确定性正交 A\* 布线工具链。基于官方原生 **MCP (`stdio`)** + CLI 脚本桥接 + `.eprj3` 结构诊断，按密度和制造需求选择 2 层或 4 层设计。

---

## 核心能力与架构

- **零第三方桥接**：直连官方 `lceda-pro --mcp stdio` 与 CLI（`doc api` / `doc format` 动态探测接口）。
- **显式 2L/4L 规则预设**：按层数和铜厚选择对应参数；4L 可选 `JLC04161H` 工艺，规则脚本只改白名单字段并在配置不兼容时失败关闭。
- **禁用自动布线**：内置参数化正交 A\* 布线引擎（交错 `4.0 mil` 细间距扇出、`__NONET__` 空脚避障、`viaBlock` 保护、Rip-up & Retry 拆线重试、天线与 USB 槽孔双挖空铺铜）。
- **双审闭环**：`lceda-eprj3-doctor` 体检 + DRC/ratline 诊断 + `hardware-reviewer` 独立审图；预投板门禁为零 Blocker、零 DRC、零飞线、评分 ≥ `7.5/10`，优秀目标 ≥ `8.5/10`。
- **防伪料号**：优先检索 LCSC 基础库/优选库真实 `Cxxxxxx` 编号，禁止虚构或将伪 C 号静默放行。

```text
lceda-pro-skill/
├── plugin.json                                             # 插件清单与快捷提示词 (v1.0.0)
├── mcp_config.json                                         # 通用 MCP stdio 配置（不硬编码本机路径）
├── rules/AGENTS.md                                         # 9 条常驻工程护栏规则
├── agents/
│   ├── datasheet-librarian.md                              # PDF 数据手册建库专员
│   └── hardware-reviewer.md                                # 独立总工预投板审计 + 美学评分
├── skills/
│   ├── lceda-pro/SKILL.md                                  # 总控闭环工作流
│   ├── lceda-eprj3-doctor/SKILL.md                         # .eprj3 格式校验与深度体检
│   ├── lceda-bom-sourcing/
│   │   ├── SKILL.md                                        # 基础库/紧凑封装选型与建库
│   │   └── references/golden-blocks-bom.md                 # 6 大黄金积木 + batchSearchDevices 模板
│   └── lceda-pcb-design/
│       ├── SKILL.md                                        # 原理图 -> 紧凑 4L/2L PCB -> 生产文件
│       ├── references/compact-aesthetics-playbook.md       # 紧凑美学 + JLC04161H + API 避坑
│       └── scripts/
│           ├── apply_4layer_jlc_rules.js                   # 4 层叠层与嘉立创免费工艺规则
│           ├── route_ortho_astar.js                        # Rip-up & Retry 正交 A* 布线引擎
│           ├── drc_diagnose_and_fix.js                     # DRC 分组坐标诊断与飞线导出
│           ├── verify_netlist_parity.js                    # 原理图/PCB 指定器件引脚网表对照
│           ├── silkscreen_tidy.js                          # 丝印自动归位与功能脚标
│           ├── capture_2d_3d.js                            # 2D 画布 + 可选 3D 光追渲染
│           └── export_fab_pack.js                          # 预检后导出 Gerber/BOM/CPL/STEP
├── scripts/validate_repo.mjs                                # JSON / JS / frontmatter / link checks
├── cases/                                                  # 3 个测试案例规范与验收记录
├── benchmarks/                                             # 多模型厂商兼容性实测模板与日志
└── docs/
    ├── ACCEPTANCE.md                                       # 立项目标逐项验收表
    └── MULTI_HOST_SETUP.md                                 # Antigravity / Claude Code / Codex 配置
```

---

## 环境要求与安装

### 前置依赖

- **嘉立创 EDA 专业版桌面客户端**：`v4.1.70+`（`PCB_RayTracerEngine` 3D 光追导出需 `v4.1.79+`）
- **Node.js**：用于校验 `scripts/*.js` 语法
- **Git**：用于拉取与提交记录

### 配置步骤

1. 克隆仓库并检查 `lceda-pro` 可执行文件路径：
   ```powershell
   git clone https://github.com/xiaosdn/lceda-pro-skill.git
   cd lceda-pro-skill
   ```
2. 默认 `mcp_config.json` 使用通用命令 `"lceda-pro"`（依赖系统 `PATH`）：
   - **Windows 指定绝对路径**：复制为本地 `mcp_config.local.json`（已 `.gitignore`），或在你使用的宿主配置中把 `command` 改为本机实际路径（例如 `C:/Program Files/lceda-pro/lceda-pro.exe` 或 `D:/lceda-pro/lceda-pro.exe`），统一使用正斜杠 `/`。
   - 宿主平台差异配置见 [docs/MULTI_HOST_SETUP.md](docs/MULTI_HOST_SETUP.md)。
3. 校验桥接健康与脚本语法：
   ```powershell
   # 校验 JSON、全部 EDA async 脚本、Skill frontmatter 与相对 Markdown 链接
   node scripts/validate_repo.mjs

   # 检查嘉立创 CLI / MCP 连接（Windows PowerShell 需加 | Out-String 捕获标准输出）
   lceda-pro doctor | Out-String
   lceda-pro session list | Out-String
   ```

### 常用运行命令（示例）

```powershell
# 1. 对 .eprj3 工程目录执行格式校验
lceda-pro format validate "<path-to-project>/*.esch2" | Out-String
lceda-pro format validate "<path-to-project>/*.epcb2" | Out-String

# 2. 切换 4 层叠层并应用嘉立创 1oz 免费规则
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/apply_4layer_jlc_rules.js" --args '{"layers":4,"copperThicknessOz":1}' | Out-String

# 3. 执行 Rip-up & Retry 确定性正交 A* 布线（禁用自动布线）
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/route_ortho_astar.js" --args '{"layers":4,"boardWidth":1575,"boardHeight":1340}' | Out-String

# 4. DRC 分组坐标诊断与飞线导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String

# 5. 对照指定器件的原理图/PCB 引脚网络
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/verify_netlist_parity.js" --args '{"boardName":"Board1","componentRefs":["F1"],"expectedNets":{"F1":{"1":"VBUS_RAW","2":"+5V"}}}' | Out-String

# 6. 丝印整理与 2D/3D 审图导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/silkscreen_tidy.js" --args '{"boardWidth":1575,"boardHeight":1340}' | Out-String
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/capture_2d_3d.js" --args '{"include3D":true}' | Out-String

# 7. 制造文件导出（独立审图和预检通过后；outputDir 必须位于项目目录内）
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/export_fab_pack.js" --args '{"boardName":"Board1","outputDir":"C:/Users/<user>/Documents/LCEDA-Pro/projects/Board1/fab"}' | Out-String
```

> 参数完整说明见 [skills/lceda-pcb-design/SKILL.md](skills/lceda-pcb-design/SKILL.md)。

---

## 目标验收表（概要）

完整逐项映射见 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

| 编号 | 立项核心目标 | 当前状态 | 关键证据 / 缺口 |
| --- | --- | --- | --- |
| G1 | 硬编码 `JLC04161H` 4 层免费打样规则实现双面紧凑布局 | **已达成（4L 实板闭环）** | Case 1 Rev 1.1 在 **4L `JLC04161H`（`30×20 mm`、`8/18 mil` 免费过孔、4 层铺铜）** 达成 `0 DRC / 0 ratlines` 并导出 Gerber/BOM/CPL/STEP |
| G2 | 禁用自动布线，确定性正交 A\* + Rip-up & Retry 实现 0 飞线 0 DRC | **已达成（4L + 2L 双实测 0/0）** | Case 1 Rev 1.1（4L `30×20 mm`）：`4.00 s`、`28/28`、`0/0`；Case 2（2L `52×42 mm`）：`57/57`、`43/43 GND`、`0/0` |
| G3 | 真实 LCSC 基础/优选库料号校验与规格书建库，防伪 C 号 | **已达成（拦截 + 实单 BOM）** | Case 1 Rev 1.1 20 颗均为真实 C 号；Case 3 注入 `C9900012345` 后精准标红拦截 |
| G4 | 独立 `hardware-reviewer` 预投板审计 + 2D/3D 评分门禁 + 多模型实测 | **基本达成（双案例 0 Blocker）** | Case 1 Rev 1.1（0 Blocker / `8.3/10` + Gerber/BOM/CPL/STEP）与 Case 2（0 Blocker / `7.7/10`）均已通过；Gemini + GPT 已实测（Claude Code 待补） |

---

## 3 个测试案例

说明与验收标准见 [cases/README.md](cases/README.md)：

| 案例 | 类型 | 说明 | 当前状态 |
| --- | --- | --- | --- |
| [case1-555-breathing-led](cases/case1-555-breathing-led/README.md) | 正常 · 基础（4L） | 锂电供电 Type-C 充电 555 呼吸灯板（Rev 1.1、`project.eprj3`、**4L `JLC04161H` `30.0×20.0 mm`**） | **20 颗、`28/28`、`0/0`、`20/20 parity`（`4.00 s`）；复审 `PASS WITH WARNINGS`（0 Blocker、`8.3/10`）+ 完整 Gerber/BOM/CPL/STEP** |
| [case2-xiaozhi-esp32s3-4layer](cases/case2-xiaozhi-esp32s3-4layer/README.md) | 正常 · 复杂实战（2L） | 小智 ESP32-S3 AI 语音助手（2L `52.0×42.0 mm / 2047×1654 mil` 单面贴装） | **28 颗、`57/57`、`0/0`、`28/28 parity`；正式复审 `PASS WITH WARNINGS`（0 Blocker、`7.7/10`）** |
| [case3-fault-injection-doctor](cases/case3-fault-injection-doctor/README.md) | 异常 · 自愈验证 | 基于 `baseline.eprj3` 注入 5 类故障（飞线/间距违规/伪 C 号/网表错配/缺去耦电容）并复检 | **已完成：5/5 精确检出，恢复后 `0 DRC / 0 飞线 / 19/19 parity` 通过** |

### PCB 图片预览

下图是 **Case 1 Rev 1.1（`30.0 × 20.0 mm` 4 层 `JLC04161H`，0 DRC / 0 Blocker / `8.3/10`）** 实测 2D 渲染图：

![Case 1 Rev 1.1 30x20mm 4L PCB 2D 渲染图](cases/case1-555-breathing-led/outputs/pcb_2d.png)

---

## 多模型厂商兼容性实测

当前已使用同一套工具链在 2 家模型厂商完成实测（详情见 [benchmarks/README.md](benchmarks/README.md)）：

- **Google**（Google Antigravity / Gemini）— Case 1 / Case 2 / Case 3 全部跑通并归档原始证据
- **OpenAI**（Codex / GPT）— 完成 Case 2 `28/28` 全量网表 parity、0 DRC 复检与 `f83a380` 正式复审收口
- **Anthropic**（Claude Code）— 待实测归档

---

## License

[MIT](LICENSE) © 2026 Wang Yun
