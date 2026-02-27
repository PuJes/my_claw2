# 端口检测技能 (Port Check Skill)

## 📖 技能简介
这是一个快速网络排障工具。用于检测目标 IP 的 TCP 端口是否开放，替代繁琐的 `telnet` 或 `ping` 命令。

## 🎯 触发条件
- “测试 [IP] [端口]”
- “tcp [IP] [端口]”
- “端口 [IP] [端口]”

## 🛠️ 使用方法
调用本目录下的 `port_check.js` 脚本。

**命令格式：**
```bash
node skills/port-check/port_check.js <IP> <端口>
```

## 📤 输出结果
JSON 格式，包含：
- `status`: OPEN / CLOSED / TIMEOUT
- `message`: 详细描述，如“连接成功，耗时 12ms”。

## 示例
**用户：** “测试 192.168.1.1 80”
**执行：** `node skills/port-check/port_check.js 192.168.1.1 80`
**回复：** “✅ 连接成功！192.168.1.1:80 是开放的 (耗时 12ms)”

---

**特别注意：**
- 回复用户 **PuJie** 时，请务必称呼为 **蒲劼总**。
- 回复用户 **chanandlerbong** 时，请称呼为 **陈总** (或其他合适称谓)。
- 严禁再次写错名字，切记切记！
