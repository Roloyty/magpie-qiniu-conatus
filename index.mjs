import { activity, todayUsage } from "./lib/activity.mjs"
import { conatusFetch, BASE_URL, MODEL } from "./lib/client.mjs"

const PROVIDER = "qiniu-conatus"
const ALIAS = "conatus-free"
const NAME = "七牛云 Conatus"
const KEYS = "https://portal.qiniu.com/ai-inference/api-key"

/** 数字展示统一用 token 单位：K / M（百万）/ B（十亿），1 亿 = 100M */
function fmtTokens(n) {
  const v = Math.max(0, Number(n) || 0)
  if (v >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`
  if (v >= 1e6) return `${(v / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0+$/, "")}K`
  return String(Math.round(v))
}

/** 档位：未设置=只显示已用；100M（1 亿，实名档）或 1B（10 亿，单笔充值到账 >100 元） */
function parseDailyQuota(options) {
  const v = options?.dailyQuota
  if (v == null || v === "" || v === 0 || v === "0") return 0
  let s = String(v).trim().toUpperCase().replace(/[，,]/g, "")
  if (s.endsWith("亿")) return Math.round(Number(s.slice(0, -1)) * 1e8) || 0
  if (s.endsWith("万")) return Math.round(Number(s.slice(0, -1)) * 1e4) || 0
  let mult = 1
  if (s.endsWith("B")) { mult = 1e9; s = s.slice(0, -1) }
  else if (s.endsWith("M")) { mult = 1e6; s = s.slice(0, -1) }
  else if (s.endsWith("K")) { mult = 1e3; s = s.slice(0, -1) }
  const n = Number(s) * mult
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(n)
}

export default async function QiniuConatusPlugin(_ctx = {}, options = {}) {
  const dailyQuota = parseDailyQuota(options)
  return {
    async config(cfg) {
      cfg.provider ??= {}
      cfg.provider[PROVIDER] ??= {
        name: NAME,
        npm: "@ai-sdk/openai-compatible",
        api: BASE_URL,
        models: {
          [ALIAS]: {
            id: MODEL,
            name: "Conatus Free",
            limit: { context: 1_000_000, output: 128_000 },
            reasoning: true,
            tool_call: true,
            attachment: false,
            modalities: { input: ["text"], output: ["text"] },
            cost: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
          },
        },
      }
    },

    provider: {
      id: PROVIDER,
      async models(provider) {
        // Magpie reads the free flag from the account's normalized model.
        const model = provider.models[ALIAS]
        if (!model) return {}
        return { [ALIAS]: { ...model, free: true, tag: "1M · 仅免费额度" } }
      },
    },

    auth: {
      provider: PROVIDER,
      keysUrl: KEYS,
      methods: [
        { type: "api", label: "七牛云 AI 推理 API Key", placeholder: "sk-…" },
      ],
      async loader(getAuth) {
        return { baseURL: BASE_URL, fetch: conatusFetch(getAuth) }
      },
      async usage(getAuth) {
        const now = Date.now()
        try {
          const auth = typeof getAuth === "function" ? await getAuth() : getAuth
          const key = String(auth?.key ?? "").trim()
          if (!key) return activity(now)
          const { usedTokens } = await todayUsage(key, { now })
          const card = activity(now)
          if (card.windows === undefined) return card
          const reset = card.windows[0]?.resetsAt
          const usedText = fmtTokens(usedTokens)
          const usageWindow = {
            name: "本 Key 今日已用",
            amount: usedTokens,
            unit: "token",
            ...(dailyQuota > 0
              ? {
                  used: Math.min(100, (100 * usedTokens) / dailyQuota),
                  limit: dailyQuota,
                  display: `本 Key 今日已用 ${usedText} token · 账号档位 ${fmtTokens(dailyQuota)}/日（多 Key 共享）`,
                }
              : {
                  display: `本 Key 今日已用 ${usedText} token（账号档位 100M 或 1B/日，可在插件选项设置 dailyQuota；多 Key 共享）`,
                }),
            ...(reset ? { resetsAt: reset } : {}),
            free: true,
            aside: true,
          }
          return {
            ...card,
            windows: [usageWindow, ...card.windows],
          }
        } catch {
          // 查不到用量就保持“未知余额保持未知”的日历文案，绝不编造数字。
          return activity(now)
        }
      },
    },
  }
}
