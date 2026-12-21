export const BASE_URL = "https://api.qnaigc.com/v1"
export const MODEL = "qiniu/conatus-free"
const CHAT = BASE_URL + "/chat/completions"

function error(status, message, type = "invalid_request_error") {
  return Response.json({ error: { type, message } }, { status })
}

function parseBody(body) {
  if (typeof body === "string") return JSON.parse(body)
  if (ArrayBuffer.isView(body) || body instanceof ArrayBuffer) {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body))
  }
  throw new TypeError("Expected JSON")
}

export function conatusFetch(getAuth) {
  return async (input, init = {}) => {
    const target = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url
    if (target !== CHAT || init.method?.toUpperCase() !== "POST") {
      return error(400, "此插件只支持七牛云 Chat Completions 接口。")
    }
    let body
    try {
      body = parseBody(init.body)
    } catch {
      return error(400, "请求体必须是 UTF-8 JSON。")
    }
    if (body?.model !== MODEL || "models" in body || "fallback" in body || "fallbacks" in body) {
      return error(400, "只允许 qiniu/conatus-free，不能指定备用模型。")
    }

    init.signal?.throwIfAborted()
    const auth = await getAuth()
    const key = auth?.type === "api" && typeof auth.key === "string" ? auth.key.trim() : ""
    if (!/^[!-~]+$/.test(key)) {
      return error(401, "请在 Magpie 中填写七牛云 AI 推理 API Key。", "authentication_error")
    }

    // Rebuild headers from scratch and serialize the validated JSON only once
    // on the wire. Do not relay gateway credentials or ambiguous duplicate keys.
    const response = await fetch(CHAT, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "Accept": body.stream ? "text/event-stream" : "application/json",
      },
      body: JSON.stringify(body),
      signal: init.signal,
      redirect: "manual",
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      return error(502, "七牛云接口返回重定向，已停止请求。", "upstream_error")
    }
    // Do not buffer SSE or change vendor errors, status codes and Retry-After.
    return response
  }
}
