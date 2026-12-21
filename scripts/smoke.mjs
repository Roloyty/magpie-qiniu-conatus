// Opt-in live test. Send one fixed prompt, without reading Magpie's account files.
import plugin from "../index.mjs"

async function main() {
  const key = process.env.QINIU_API_KEY
  if (!key?.trim()) throw Error("请先在本机设置 QINIU_API_KEY。未发送请求。")
  const hooks = await plugin()
  const cfg = {}
  await hooks.config(cfg)
  const model = cfg.provider[hooks.auth.provider].models["conatus-free"].id
  const { fetch: send, baseURL } = await hooks.auth.loader(async () => ({ type: "api", key }))
  const res = await send(baseURL + "/chat/completions", {
    method: "POST",
    body: JSON.stringify({
      model, stream: false, max_tokens: 128,
      messages: [{ role: "user", content: "请只回答 OK" }],
    }),
    signal: AbortSignal.timeout(90_000),
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw Error("HTTP " + res.status + "，请检查 API Key、实名认证、当日额度及活动状态。")
  }
  const data = await res.json()
  if (!data.choices?.[0]?.message?.content?.trim()) {
    throw Error("未收到文本，请检查返回格式或输出上限。")
  }
  console.log("Conatus Free 返回了文本。总 Token 数", data.usage?.total_tokens ?? "未报告")
}

main().catch(e => {
  console.error(e.constructor === Error ? e.message : "调用失败，请检查网络、超时及响应格式。")
  process.exitCode = 1
})
