import { activity } from "./lib/activity.mjs"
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
      async usage() {
        return activity(Date.now())
      },
    },
  }
}
