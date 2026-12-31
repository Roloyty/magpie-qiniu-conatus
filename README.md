# 七牛云 Conatus Free · Magpie

通过 Magpie 把 **Conatus Free** 接入 Codex、Claude Code 等客户端。输入七牛云 AI 推理 API Key 即可使用，不需要安装依赖或单独运行代理。

[在 Magpie 中查看插件](https://usemagpie.ai/p/github/Roloyty/magpie-qiniu-conatus) · [创建 API Key](https://portal.qiniu.com/ai-inference/api-key) · [查看额度](https://portal.qiniu.com/ai-inference/model?id=qiniu%2Fconatus-free) · [活动规则](https://www.qiniu.com/ai/free-models/conatus-2026)

> 七牛云公布的本期活动截至 **2027 年 1 月 31 日 23:59（北京时间）**。使用前请完成实名认证。免费额度不足时，插件返回七牛云的错误，不会自行切换至收费模型。若在 Magpie 中另配了路由组或备用供应商，请单独检查其计费规则。

## 安装和使用

1. 打开 Magpie 的 **插件 → 发现**，在页面底部的安装框粘贴 `github:Roloyty/magpie-qiniu-conatus`，点击安装。
2. 在 **已安装** 找到 **七牛云 Conatus**，点 **登录**，粘贴 [AI 推理 API Key](https://portal.qiniu.com/ai-inference/api-key)。只填密钥本身，省略 `Bearer` 前缀。请勿填入七牛云的 AccessKey 或 SecretKey。
3. 在目标客户端的模型选择器中选 **七牛云 Conatus → Conatus Free**。发送一条短消息，确认账号可调用该模型。

终端安装可执行以下命令，密钥按提示输入。

```sh
magpie plugin add github:Roloyty/magpie-qiniu-conatus
magpie plugin login qiniu-conatus
magpie models
```

| 使用场景 | 模型 ID |
| --- | --- |
| 通过 Magpie 网关调用 | `qiniu-conatus/conatus-free` |
| 插件向七牛云发送请求 | `qiniu/conatus-free` |

## 支持的能力

- 支持文本输入与输出，上下文 1,000,000 Token，最大输出 128,000 Token。详见[模型说明](https://www.qiniu.com/ai/model/qiniu/conatus-free)。
- 使用 OpenAI 兼容的 Chat Completions 接口。Magpie 负责客户端协议转换，插件保留工具、结构化输出与推理参数，直接传回普通响应或 SSE 流。
- Magpie 可分别管理多把密钥。插件每次按当前账号读取密钥，不缓存跨账号的登录状态。

## 免费额度

实名认证用户默认每天 100M Token（M = 百万，100M 即 1 亿）。按[活动页](https://www.qiniu.com/ai/free-models/conatus-2026)说明，单笔到账充值大于 100 元的合资格账号每天可达 1B Token（B = 十亿，1B 即 10 亿）。参与基础档无需充值。输入和输出都会计入用量，命中缓存的输入也计入。

同一七牛云账号的所有密钥共享额度。每天北京时间 00:00 自动重置，无需签到。用量卡根据活动时间表显示下次重置时间，不估算可用余额，也不会通过测试请求消耗额度。请在[控制台](https://portal.qiniu.com/ai-inference/model?id=qiniu%2Fconatus-free)查询实际余量。

用量卡会额外显示**「本 Key 今日已用」**：插件用官方只读接口
`GET https://api.qnaigc.com/v4/stat/usage` 查询当前这把 API Key 当天已消耗的 Token 数
（输入 + 输出 + 思考模式，命中缓存的输入也计入），每天 00:00 归零。卡片数字统一用
token 的 M（百万）/ B（十亿）单位显示，例如 `本 Key 今日已用 3.75M token · 账号档位 100M/日（多 Key 共享）`。官方接口只
返回「已消耗」，不返回「剩余/上限」：每日上限取决于账号档位（实名 100M，单笔充值到账
>100 元后 1B），接口无法获知，所以档位由插件选项提供；同一账号下多把 Key 共享额度，
本插件只持有当前 Key，显示的是这把 Key 的用量，账号总用量请在控制台
[用量统计](https://portal.qiniu.com/ai-inference/usage)查看。查询失败时卡片自动回退到
日历文案，不会给出假数字。

卡片文案明确区分「本 Key 已用」与「账号档位」：`本 Key 今日已用 3.75M token · 账号档位 100M/日（多 Key 共享）`。进度条的百分比是这把 Key 的用量占账号每日档位的比例，不是账号总用量比例；其他 Key 的消耗看不到，实际余量仍以控制台为准。

**每日档位设置**：插件默认按实名档 **100M token/日** 显示「账号档位 100M/日」；
如果你的账号单笔充值到账超过 100 元（升级为 1B/日），把档位改为 `1B` 即可：

```sh
magpie plugin options magpie-qiniu-conatus '{"dailyQuota":"1B"}'
```

改为 `"100M"` 可切回基础档；也接受 `"1e9"` / `"1e8"` 这类写法。在 magpie 图形界面的
「插件选项」里改同样生效。档位只用于把当日已用换算成百分比和总量展示，官方接口本身
不返回档位。

本期最后一天不再显示次日重置。活动结束后用量卡会提醒查看公告，能否继续使用原模型由七牛云决定。

## 排查问题

| 现象 | 处理方法 |
| --- | --- |
| 看不到模型 | 用 `magpie plugin list` 检查插件已启用，再运行 `magpie plugin login qiniu-conatus` 并刷新模型列表。 |
| 提示已登录但请求被拒绝 | 登录表示 Magpie 已保存密钥。请检查密钥类型、有效期、实名认证和活动资格。 |
| 限流或额度用尽 | 以接口错误为准。限流时稍后重试，免费额度用尽时请等次日重置。换用同账号的密钥不会增加额度。 |
| 需要排查连接问题 | 检查本机能否访问 `https://api.qnaigc.com/v1/models`。公开目录可访问只说明网络通畅，不能验证账号权限。 |

## 数据与测试

这是非官方插件，由 Magpie 管理密钥。插件仅向 `https://api.qnaigc.com/v1/chat/completions` 发送当前密钥和模型请求，包括上下文、工具定义与工具结果。插件拒绝重定向，不读取浏览器 Cookie，不记录对话或密钥。图标来自七牛云的静态资源域名。

使用 Node.js 22 或更高版本，从仓库根目录运行。

| 命令 | 范围 |
| --- | --- |
| `npm test` | 离线验证模型映射、流式传输、密钥隔离、错误处理与北京时间边界。 |
| `npm run check:catalog` | 无需密钥，访问七牛云公开模型目录并核对上下文及最大输出。 |
| `npm run smoke` | 可选。在本机环境配置 `QINIU_API_KEY` 后，向免费模型发送一次简短请求，最多生成 128 Token，会消耗少量免费额度。 |

不要将密钥放进代码、GitHub Issue 或截图。插件运行时通过 Magpie 获取密钥，只有可选实测脚本读取环境变量。

[Magpie 插件文档](https://usemagpie.ai/docs/zh/plugins) · [七牛云 API 文档](https://developer.qiniu.com/products/aitokenapi/inference-api/1-real-time-ai-interface-api)

## 许可证

[MIT](LICENSE) © 2026 Roloyty
