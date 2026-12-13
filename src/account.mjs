import { WEB_BASE, USER_INFO_PATH } from "./context.mjs"

export function readCredential(auth) {
  const metadata = auth?.metadata ?? {}
  return {
    accessToken: String(auth?.access ?? auth?.key ?? "").trim(),
    userId: String(metadata.userId ?? metadata.id ?? "").trim(),
    email: String(metadata.email ?? "").trim(),
  }
}

function baseForm(credential) {
  const form = new FormData()
  form.append("access_token", credential.accessToken)
  if (credential.userId) form.append("uid", credential.userId)
  form.append("language", "zh_CN")
  form.append("client_type", "pc_client")
  return form
}

export async function fetchUserInfo(credential, { fetchImpl = fetch, signal } = {}) {
  const response = await fetchImpl(`${WEB_BASE}${USER_INFO_PATH}`, {
    method: "POST",
    body: baseForm(credential),
    signal,
  })
  const text = await response.text()
  let payload = null
  try {
    payload = JSON.parse(text)
  } catch {
    return { ok: false, reason: "invalid", error: `用户信息接口返回的不是 JSON：${text.slice(0, 120)}` }
  }
  if (response.status === 401 || response.status === 403 || payload?.code === 10005) {
    return { ok: false, reason: "auth", error: String(payload?.message ?? "登录态无效") }
  }
  if (!response.ok || payload?.code !== 0 || !payload?.data) {
    return { ok: false, reason: "http", error: String(payload?.message ?? `HTTP ${response.status}`) }
  }
  return { ok: true, data: payload.data }
}

// 只读：今天是否已经领过。用于在打开验证码窗口之前短路，
// 否则已领取的账号还会去撞阿里云风控（F001），看起来像验证码坏了。
export async function fetchDailyRewardState(credential, { fetchImpl = fetch, signal } = {}) {
  const response = await fetchImpl(`${WEB_BASE}/api/v1/user/getClaimDailyRewardState`, {
    method: "POST",
    body: baseForm(credential),
    signal,
  })
  const text = await response.text()
  let payload = null
  try {
    payload = JSON.parse(text)
  } catch {
    return { ok: false, error: `签到状态接口返回的不是 JSON：${text.slice(0, 120)}` }
  }
  if (!response.ok || payload?.code !== 0) {
    return { ok: false, error: String(payload?.msg ?? payload?.message ?? `HTTP ${response.status}`) }
  }
  const data = payload.data ?? {}
  return {
    ok: true,
    claimed: data.is_claimed === true,
    rewardPoints: Number(data.reward_points) || 0,
  }
}

export async function claimDailyReward(credential, { fetchImpl = fetch, signal, captcha = "" } = {}) {
  const form = baseForm(credential)
  if (captcha) form.append("captcha_verify_param", captcha)
  const response = await fetchImpl(`${WEB_BASE}/api/v1/user/claimYourDailyReward`, {
    method: "POST",
    body: form,
    signal,
  })
  const text = await response.text()
  let payload = null
  try {
    payload = JSON.parse(text)
  } catch {
    return { ok: false, error: `签到接口返回的不是 JSON：${text.slice(0, 120)}` }
  }
  if (payload?.code === 0) {
    return { ok: true, already: false, data: payload.data ?? null, message: "每日签到成功" }
  }
  // code 4000 是「验证码校验未通过」，不是「已领取」。
  // 之前把它当 already 会让用户看到“今天已签到”，实际根本没领到。
  if (payload?.code === 4000) {
    return { ok: false, error: String(payload?.msg ?? "验证码校验未通过") }
  }
  if (/已领取|already/i.test(String(payload?.msg ?? ""))) {
    return { ok: true, already: true, data: null, message: String(payload.msg) }
  }
  return { ok: false, error: String(payload?.msg ?? payload?.message ?? `HTTP ${response.status}`) }
}

export function accountFromUserInfo(data) {
  return {
    userId: String(data?.id ?? ""),
    email: String(data?.email ?? ""),
    name: String(data?.name ?? data?.email ?? ""),
    points: Number(data?.remaining_points ?? 0),
    availablePoints: Number(data?.available_points ?? 0),
    vip: data?.is_vip === true,
    plan: data?.is_vip ? "VIP" : "免费",
  }
}