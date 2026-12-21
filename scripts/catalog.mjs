import assert from "node:assert/strict"
import plugin from "../index.mjs"

const hooks = await plugin()
const cfg = {}
await hooks.config(cfg)
const p = cfg.provider[hooks.auth.provider]
const m = p.models["conatus-free"]
const res = await fetch(p.api + "/models", {
  redirect: "error",
  signal: AbortSignal.timeout(15_000),
})
if (!res.ok) throw Error("七牛云模型目录 HTTP " + res.status)
const current = (await res.json()).data?.find(item => item.id === m.id)
assert.ok(current, "七牛云公开目录中未找到 " + m.id)
assert.equal(current.context_length, m.limit.context, "上下文长度有变化")
assert.equal(current.max_tokens, m.limit.output, "最大输出长度有变化")
console.log(m.id, current.service_status, current.context_length, current.max_tokens)
