// The console reports usage for the entire account, including other keys.
// Only expose the published calendar. An unknown balance must stay unknown.
const END = Date.parse("2027-01-01T00:00:00+08:00")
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
      display: lastDay ? "本期最后一天，余量见七牛云控制台" : "北京时间 00:00 重置，余量见七牛云控制台",
      free: true,
      ...(lastDay ? {} : { resetsAt: midnight }),
    }],
  }
}
