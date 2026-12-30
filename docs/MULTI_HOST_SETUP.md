# 多宿主平台与多模型配置指南

同一套 `lceda-pro-skill` 仓库可在 **Google Antigravity**、**Anthropic Claude Code** 与 **OpenAI Codex** 上通过官方原生 `lceda-pro --mcp stdio` 复用，对比实测时保持**同一插件版本与同一组 3 个测试用例**。

> **Windows 注意事项**：
> 1. `lceda-pro.exe` 属于 GUI 子系统程序，在 Windows PowerShell 中直接调用 CLI 时务必加 `| Out-String` 捕获标准输出。
> 2. 所有传给 `lceda-pro` 的文件路径统一使用正斜杠 `/`（例如 `C:/path/to/file.js`）。
> 3. 如果 `lceda-pro` 不在系统 `PATH` 中，把下方配置中的 `"lceda-pro"` 替换为本机实际路径（如 `"D:/lceda-pro/lceda-pro.exe"`），切勿把个人绝对路径提交到公开仓库的 `mcp_config.json`。

---

## 1. Google Antigravity

- 将本仓库作为插件目录挂载或复制到插件配置目录，在本地覆盖 `mcp_config.json` 的 `command`（如需绝对路径）。
- 仓库内已包含 `plugin.json`、`mcp_config.json`、`rules/AGENTS.md`、`agents/*.md`、`skills/*/SKILL.md`。
- 快捷验证：
  ```powershell
  lceda-pro doctor | Out-String
  lceda-pro session list | Out-String
  ```

## 2. Anthropic Claude Code

在项目根目录或用户级 `.mcp.json` 中注册 MCP Server：

```json
{
  "mcpServers": {
    "lceda-pro": {
      "command": "lceda-pro",
      "args": ["--mcp", "stdio"]
    }
  }
}
```

Windows 指定绝对路径时可将 `"command"` 改为 `"D:/lceda-pro/lceda-pro.exe"`，并通过项目 `CLAUDE.md` 引用 `rules/AGENTS.md` 与对应 `skills/*/SKILL.md`。

## 3. OpenAI Codex

在 `~/.codex/config.toml`（或项目级配置）中注册 MCP Server：

```toml
[mcp_servers.lceda-pro]
command = "lceda-pro"
args = ["--mcp", "stdio"]
```

Windows 指定绝对路径时设置 `command = "D:/lceda-pro/lceda-pro.exe"`，并在会话指令中加载 `rules/AGENTS.md` 与 `skills/*/SKILL.md`。

---

## 通用脚本校验（无需启动桌面客户端）

```powershell
# 校验 5 个内置 JS 引擎脚本语法（scripts/*.js 为 lceda-pro invoke 的 async 函数体，需按 AsyncFunction 校验）
node -e "const fs=require('fs'),p=require('path'),d='skills/lceda-pcb-design/scripts',AF=Object.getPrototypeOf(async function(){}).constructor;for(const f of fs.readdirSync(d).filter(x=>x.endsWith('.js'))){new AF('eda','args',fs.readFileSync(p.join(d,f),'utf8'));console.log('OK',f)}"

# 校验 JSON 清单
Get-Content plugin.json -Raw -Encoding UTF8 | ConvertFrom-Json | Out-Null
Get-Content mcp_config.json -Raw -Encoding UTF8 | ConvertFrom-Json | Out-Null
```
