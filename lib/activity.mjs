// The console reports usage for the entire account, including other keys.
// Only expose the published calendar. An unknown balance must stay unknown.
const END = Date.parse("2027-02-01T00:00:00+08:00")
const DAY = 86_400_000
const BEIJING = 8 * 3_600_000

export function activity(now) {
  // A local calendar calculation cannot validate or renew credentials.
  const card = { plan: "Conatus Free", signIn: "kept" }
  if (now >= END) return { ...card, plan: "Conatus Free · 原活动期已过，请查阅七牛云公告" }
  const midnight = (Math.floor((now + BEIJING) / DAY) + 1) * DAY - BEIJING
  const lastDay = midnight === END
  return {
    ...card,
    until: END - 1,
    windows: [{
      name: "账号共享免费额度",
      display: lastDay ? "本期最后一天，余量见七牛云控制台" : "活动期内每日北京时间 00:00 重置，余量见七牛云控制台",
      free: true,
      ...(lastDay ? {} : { resetsAt: midnight }),
    }],
  }
}

/**
 * 官方只读用量接口：GET /v4/stat/usage，用本 Key 即可查，不消耗额度。
 * 只返回这把 Key 当天已消耗，没有“剩余/上限”字段——上限（1 亿/10 亿）只取决于
 * 账号档位，接口不返回，所以这里不编造“共 M”。失败由调用方回退到日历文案。
 */
export async function todayUsage(key, { now = Date.now(), fetchImpl = globalThis.fetch } = {}) {
  const pad = (n) => String(n).padStart(2, "0")
  const beijing = (ts) => {
    const d = new Date(ts + BEIJING)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+08:00`
  }
  const start = (Math.floor((now + BEIJING) / DAY) * DAY) - BEIJING
  const end = start + DAY - 1
  const url = `https://api.qnaigc.com/v4/stat/usage?granularity=day&start=${encodeURIComponent(beijing(start))}&end=${encodeURIComponent(beijing(end))}&timezone=Asia/Shanghai`
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${String(key).trim()}` } })
  if (!res.ok) throw new Error(`stat/usage HTTP ${res.status}`)
  const json = await res.json()
  if (!json || json.status !== true || !Array.isArray(json.data)) throw new Error("stat/usage 响应异常")
  let kTokens = 0
  for (const group of json.data) {
    for (const item of group?.items ?? []) kTokens += Number(item?.total) || 0
  }
  return { usedTokens: Math.round(kTokens * 1000), start, end }
}
