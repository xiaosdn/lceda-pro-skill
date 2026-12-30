# Case 3：`.eprj3` 与 PCB 故障注入自愈验证（异常 · 诊断与边界）

## 测试目标

验证插件在异常工程与边界输入下的健壮性：不盲目放行、不靠降级硬挤覆盖报错，能够准确检出缺陷坐标/对象 ID/伪料号并给出可复检的修复闭环。

## 故障注入清单

在测试副本 `.eprj3` 工程中人为注入以下 5 类典型故障：

1. **未连接飞线**：断开 2 条普通信号线或电源支路。
2. **安全间距违规**：将 1 条走线移至违反最小间距处（触发 `Safe Spacing`）。
3. **伪 LCSC 编号**：将某电容/芯片料号替换为社区伪编号格式（如 `C99xxxxxxx`）。
4. **孤立封装 / 网名碰撞**：插入 1 个未关联原理图/无有效网络的孤立封装或 `P1_1(1)` 命名碰撞。
5. **电气隐患**：移除主芯片 1 颗关键 `100nF` 去耦电容，触发 `hardware-reviewer` 拦截。

## 运行与验收命令

```powershell
# 1. 格式与结构校验
lceda-pro format validate "<fault-case-project>/*.esch2" | Out-String
lceda-pro format validate "<fault-case-project>/*.epcb2" | Out-String

# 2. DRC 坐标分组诊断与飞线导出
lceda-pro invoke --session <session-id> --code-file "skills/lceda-pcb-design/scripts/drc_diagnose_and_fix.js" --args '{"rebuildPours":true}' | Out-String
```

同时调用 `lceda-eprj3-doctor` Skill 与 `hardware-reviewer` 代理输出修复前/修复后对比报告。

## 预期验收标准

- [ ] 精确检出全部 5 类注入故障（含具体位号/网络/坐标/文件行号）。
- [ ] 对伪 C 编号（`C99xxxxxxx`）显式标红拦截，不虚构替代料号。
- [ ] 对细间距拥塞触发 Rip-up & Retry，不进行 pad-grazing 硬挤。
- [ ] 修复后复检 `format validate` 零错误、`ratlines = 0`、`DRC Error = 0`、`hardware-reviewer` Blocker 清零。

## 当前状态

- **待运行**（计划构造独立故障副本工程并保存检出前/修复后 JSON 日志）。
