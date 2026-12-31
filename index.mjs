import { activity, todayUsage } from "./lib/activity.mjs"
import { conatusFetch, BASE_URL, MODEL } from "./lib/client.mjs"

const PROVIDER = "qiniu-conatus"
const ALIAS = "conatus-free"
const NAME = "七牛云 Conatus"
const KEYS = "https://portal.qiniu.com/ai-inference/api-key"

export default async function QiniuConatusPlugin() {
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
          return {
            ...card,
            windows: [
              {
                name: "本 Key 今日已用",
                amount: usedTokens,
                unit: "token",
                display: `今日已用 ${usedTokens.toLocaleString("en-US")} token（每日上限 1 亿，充值后 10 亿；余量见控制台）`,
                ...(reset ? { resetsAt: reset } : {}),
                free: true,
                aside: true,
              },
              ...card.windows,
            ],
          }
        } catch {
          // 查不到用量就保持“未知余额保持未知”的日历文案，绝不编造数字。
          return activity(now)
        }
      },
    },
  }
}
