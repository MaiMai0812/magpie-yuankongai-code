import { fetchDailyRewardState } from "../account.mjs"
import { claimWithCaptcha } from "../captcha.mjs"
import { PROVIDER_NAME } from "../context.mjs"
import { resolveAccessToken } from "../password-login.mjs"

export function checkinHook() {
  return async (getAuth) => {
    const auth = await getAuth()
    const resolved = await resolveAccessToken(auth)
    if (!resolved.token) {
      return {
        outcome: "failed",
        message: resolved.error ? `登录失败：${resolved.error}` : `${PROVIDER_NAME} 未登录`,
        signIn: "expired",
      }
    }

    const credential = { accessToken: resolved.token, userId: resolved.userId }
    try {
      const state = await fetchDailyRewardState(credential)
      if (!state.ok) {
        return { outcome: "failed", message: `读取签到状态失败：${state.error}` }
      }
      if (state.claimed) {
        return { outcome: "done", credit: 0, creditKnown: true, message: "今天已签到" }
      }

      const result = await claimWithCaptcha({
        accessToken: resolved.token,
        userId: resolved.userId,
      })
      if (!result.ok) {
        return {
          outcome: result.stage === "captcha" ? "captcha" : "failed",
          message: result.message || "验证码校验未通过",
        }
      }
      if (result.stage === "already") {
        return { outcome: "done", credit: 0, creditKnown: true, message: "今天已签到" }
      }
      const credit = state.rewardPoints || 1500
      return {
        outcome: "claimed",
        credit,
        creditKnown: true,
        message: `每日签到成功（+${credit} 积分）`,
      }
    } catch (error) {
      return { outcome: "failed", message: String(error?.message ?? error) }
    }
  }
}
