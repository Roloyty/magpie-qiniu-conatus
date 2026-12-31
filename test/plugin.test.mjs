import test from "node:test"
import assert from "node:assert/strict"
import plugin from "../index.mjs"
import { activity, todayUsage } from "../lib/activity.mjs"

const url = "https://api.qnaigc.com/v1/chat/completions"
const model = "qiniu/conatus-free"
const messages = [{ role: "user", content: "你好" }]
const request = (extra = {}) => ({
  method: "POST",
  body: JSON.stringify({ model, messages, ...extra }),
})
const hooks = await plugin()
async function client(key = "test-only") {
  return (await hooks.auth.loader(async () => ({ type: "api", key }))).fetch
}

// Replace transport in every request test. No real credentials or network needed.
function stub(t, responder = () => { throw Error("unexpected request") }) {
  return t.mock.method(globalThis, "fetch", responder)
}

test("one free text model maps to the exact upstream ID", async () => {
  const cfg = {}
  await hooks.config(cfg)
  const id = hooks.auth.provider
  assert.equal(id, "qiniu-conatus")
  const provider = cfg.provider[id]
  assert.equal(provider.npm, "@ai-sdk/openai-compatible")
  assert.equal(provider.api + "/chat/completions", url)
  const models = await hooks.provider.models(provider)
  assert.deepEqual(Object.keys(models), ["conatus-free"])
  const m = models["conatus-free"]
  assert.equal(m.id, model)
  assert.equal(m.free, true)
  assert.equal(m.reasoning && m.tool_call, true)
  assert.deepEqual(m.limit, { context: 1_000_000, output: 128_000 })
  assert.deepEqual(m.modalities, { input: ["text"], output: ["text"] })
  assert.equal(hooks.auth.methods[0].type, "api")
  assert.equal(hooks.auth.keysUrl, "https://portal.qiniu.com/ai-inference/api-key")
})

test("config preserves explicit user settings", async () => {
  const cfg = { provider: { "qiniu-conatus": { name: "local" } } }
  await hooks.config(cfg)
  assert.deepEqual(cfg.provider["qiniu-conatus"], { name: "local" })
})

test("tools, reasoning, structured output and cancellation survive the relay", async t => {
  const upstream = Response.json({ choices: [] })
  const transport = stub(t, async () => upstream)
  const send = await client("  test-only  ")
  const init = request({
    tools: [{ type: "function", function: { name: "list" } }],
    tool_choice: "auto",
    reasoning_effort: "medium",
    response_format: { type: "json_object" },
    stream: false,
  })
  init.signal = new AbortController().signal
  init.headers = { cookie: "private", "x-api-key": "gateway", authorization: "Bearer gateway" }
  assert.equal(await send(new URL(url), init), upstream)
  const [target, sent] = transport.mock.calls[0].arguments
  assert.equal(target, url)
  assert.equal(sent.method, "POST")
  assert.equal(sent.redirect, "manual")
  assert.equal(sent.signal, init.signal)
  assert.deepEqual(JSON.parse(sent.body), JSON.parse(init.body))
  assert.deepEqual(Object.fromEntries(new Headers(sent.headers)), {
    accept: "application/json", authorization: "Bearer test-only", "content-type": "application/json",
  })
})

test("SSE is returned immediately with no read, including byte-encoded requests", async t => {
  const stream = new TransformStream()
  const response = new Response(stream.readable, { headers: { "content-type": "text/event-stream" } })
  const transport = stub(t, async () => response)
  const init = request({ stream: true, stream_options: { include_usage: true } })
  init.body = new TextEncoder().encode(init.body)
  const res = await (await client())(url, init)
  assert.equal(res.body, stream.readable)
  assert.equal(res.body.locked, false)
  assert.equal(new Headers(transport.mock.calls[0].arguments[1].headers).get("accept"), "text/event-stream")
  await res.body.cancel()
})

test("only the official endpoint, method, and free model are accepted", async t => {
  const transport = stub(t)
  const send = await client()
  for (const path of ["http://api.qnaigc.com/v1/chat/completions", url + "?key=x",
    "https://api.qnaigc.com.invalid/v1/chat/completions", url + "/other"]) {
    assert.equal((await send(path, request())).status, 400)
  }
  for (const init of [
    { ...request(), method: "GET" }, { ...request(), body: "{" }, { ...request(), body: "null" },
    { ...request(), body: Uint8Array.of(255) }, request({ model: "other" }), request({ model: undefined }),
    request({ models: ["other"] }), request({ fallbacks: ["paid"] }), request({ fallback: "paid" }),
  ]) assert.equal((await send(url, init)).status, 400)
  assert.equal(transport.mock.callCount(), 0)
})

test("duplicate JSON model keys cannot change the upstream model", async t => {
  const transport = stub(t, async () => Response.json({}))
  const send = await client()
  await send(url, { method: "POST", body: '{"model":"other","model":"qiniu/conatus-free"}' })
  assert.equal(transport.mock.calls[0].arguments[1].body, JSON.stringify({ model }))
})

test("each request reads its own current API key and excludes other accounts", async t => {
  const transport = stub(t, async () => Response.json({}))
  let key = "first"
  const a = (await hooks.auth.loader(async () => ({ type: "api", key }))).fetch
  const b = await client("second")
  await a(url, request())
  key = "renewed"
  await b(url, request())
  await a(url, request())
  assert.deepEqual(transport.mock.calls.map(c => new Headers(c.arguments[1].headers).get("authorization")),
    ["Bearer first", "Bearer second", "Bearer renewed"])
})

test("invalid keys and aborted requests never reach the network", async t => {
  const transport = stub(t)
  for (const key of ["", "    ", "bad\r\nheader", "Bearer pasted", null]) {
    const res = await (await client(key))(url, request())
    assert.equal(res.status, 401)
    assert.doesNotMatch(await res.text(), /bad|pasted/)
  }
  const send = await client()
  await assert.rejects(send(url, { ...request(), signal: AbortSignal.abort() }), { name: "AbortError" })
  assert.equal(transport.mock.callCount(), 0)
})

test("redirects are refused without resending the key", async t => {
  const transport = stub(t, async () => Response.redirect("https://other.invalid", 307))
  const res = await (await client())(url, request())
  assert.equal(res.status, 502)
  assert.equal(res.headers.has("location"), false)
  assert.equal(transport.mock.callCount(), 1)
})

test("vendor errors and Retry-After are not hidden or retried", async t => {
  let status
  const transport = stub(t, async () => new Response("vendor", { status, headers: { "retry-after": "8" } }))
  const send = await client()
  for (status of [401, 403, 429, 503]) {
    const res = await send(url, request())
    assert.equal(res.status, status)
    assert.equal(await res.text(), "vendor")
    assert.equal(res.headers.get("retry-after"), "8")
  }
  assert.equal(transport.mock.callCount(), 4)
})

test("midnight is Beijing time regardless of local timezone, balance stays unknown", () => {
  const midnight = Date.parse("2026-11-04T00:00:00+08:00")
  const before = activity(midnight - 1).windows[0]
  assert.equal(before.resetsAt, midnight)
  assert.equal(activity(midnight).windows[0].resetsAt, midnight + 86_400_000)
  assert.equal(before.used, undefined)
  assert.equal(before.limit, undefined)
  assert.equal(activity(midnight).signIn, "kept")
})

test("todayUsage queries the official stat endpoint and sums kTokens", async () => {
  let seenUrl = ""
  let seenInit = null
  const fetchImpl = async (url, init) => {
    seenUrl = String(url)
    seenInit = init
    return Response.json({
      status: true,
      data: [{ id: "qiniu/conatus-free", items: [{ name: "in", total: 1.5 }, { name: "out", total: 2.25 }] }],
    })
  }
  const out = await todayUsage(" sk-test  ", { now: Date.parse("2027-01-01T12:00:00+08:00"), fetchImpl })
  assert.equal(out.usedTokens, 3750)
  assert.match(seenUrl, /granularity=day/)
  assert.match(seenUrl, /timezone=Asia%2FShanghai|timezone=Asia\/Shanghai/)
  assert.match(seenUrl, /start=2027-01-01T00%3A00%3A00/)
  assert.equal(new Headers(seenInit.headers).get("authorization"), "Bearer sk-test")
})

test("auth.usage shows today's used tokens beside the calendar window; offline falls back without fake numbers", async t => {
  const okFetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    status: true,
    data: [{ id: "qiniu/conatus-free", items: [{ total: 1234.5 }] }],
  }))
  const out = await hooks.auth.usage(async () => ({ type: "api", key: "sk-test" }))
  assert.equal(out.windows[0].name, "本 Key 今日已用")
  assert.equal(out.windows[0].amount, 1234500)
  assert.equal(out.windows[0].unit, "token")
  assert.equal(out.windows[0].aside, true)
  assert.equal(out.windows[1].name, "账号共享免费额度")
  assert.equal(out.windows[0].resetsAt, out.windows[1].resetsAt)
  assert.equal(okFetch.mock.callCount(), 1)

  okFetch.mock.restore()
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline") })
  const fallback = await hooks.auth.usage(async () => ({ type: "api", key: "sk-test" }))
  assert.equal(fallback.windows.length, 1)
  assert.equal(fallback.windows[0].name, "账号共享免费额度")
  assert.equal(fallback.windows[0].amount, undefined)
})

test("auth.usage shows used / daily tier when dailyQuota option is set", async t => {
  const tiered = await plugin({}, { dailyQuota: "1B" })
  t.mock.method(globalThis, "fetch", async () => Response.json({
    status: true,
    data: [{ id: "qiniu/conatus-free", items: [{ total: 1234.5 }] }],
  }))
  const out = await tiered.auth.usage(async () => ({ type: "api", key: "sk-test" }))
  assert.equal(out.windows[0].name, "本 Key 今日已用")
  assert.equal(out.windows[0].amount, 1234500)
  assert.equal(out.windows[0].limit, 1_000_000_000)
  assert.equal(out.windows[0].used, (100 * 1234500) / 1_000_000_000)
  assert.equal(out.windows[0].display, "本 Key 今日已用 1.23M token · 账号档位 1B/日（多 Key 共享）")

  // 100M = 1 亿档
  const base = await plugin({}, { dailyQuota: "100M" })
  const out2 = await base.auth.usage(async () => ({ type: "api", key: "sk-test" }))
  assert.equal(out2.windows[0].limit, 100_000_000)
  assert.equal(out2.windows[0].display, "本 Key 今日已用 1.23M token · 账号档位 100M/日（多 Key 共享）")
})

test("no fictitious daily reset on or after the final day", () => {
  const end = Date.parse("2027-02-01T00:00:00+08:00")
  assert.equal(activity(end - 1).windows[0].resetsAt, undefined)
  assert.equal(activity(end).windows, undefined)
})

test("activity stays active through January 2027 and expires on February 1", () => {
  const end = Date.parse("2027-02-01T00:00:00+08:00")
  const until = Date.parse("2027-01-31T23:59:59.999+08:00")
  assert.equal(until, end - 1)

  // 2026-12-31 is no longer the final day: it still announces the next reset.
  const newYearsEve = activity(Date.parse("2026-12-31T23:59:59.999+08:00"))
  assert.equal(newYearsEve.plan, "Conatus Free")
  assert.equal(newYearsEve.until, until)
  assert.equal(newYearsEve.windows[0].resetsAt, Date.parse("2027-01-01T00:00:00+08:00"))

  // New Year's Day is active for the whole month, with a real daily reset.
  const jan1 = activity(Date.parse("2027-01-01T00:00:00+08:00"))
  assert.equal(jan1.plan, "Conatus Free")
  assert.equal(jan1.until, until)
  assert.equal(jan1.windows[0].resetsAt, Date.parse("2027-01-02T00:00:00+08:00"))
  assert.equal(jan1.windows[0].display, "活动期内每日北京时间 00:00 重置，余量见七牛云控制台")
  assert.equal(
    activity(Date.parse("2027-01-30T23:59:59.999+08:00")).windows[0].resetsAt,
    Date.parse("2027-01-31T00:00:00+08:00"),
  )

  // January 31 is the final day: no fictitious reset, still not expired.
  for (const now of [Date.parse("2027-01-31T00:00:00+08:00"), Date.parse("2027-01-31T23:59:59.999+08:00")]) {
    const card = activity(now)
    assert.equal(card.plan, "Conatus Free")
    assert.equal(card.until, until)
    assert.equal(card.windows[0].resetsAt, undefined)
    assert.equal(card.windows[0].display, "本期最后一天，余量见七牛云控制台")
  }

  // February 1 00:00 Beijing time is the first expired instant.
  const expired = activity(end)
  assert.equal(expired.plan, "Conatus Free · 原活动期已过，请查阅七牛云公告")
  assert.equal(expired.windows, undefined)
})
