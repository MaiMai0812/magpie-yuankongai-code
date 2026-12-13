// ChatExcel 账号密码登录：RSA PKCS#1 v1.5 加密密码 → /api/v1/user/login → access_token
// 纯 JS 实现 RSA 加密（BigInt），不依赖 WebCrypto / node:crypto，node 与 bun 都能跑。
// 明文密码只保存在 magpie 的 auth 记录里，用于 token 失效时自动重登。

const PUB_N = 19848407605424721793918416279997282897635880873300377149216674606094401180289888694003904955137983736762617847634728440218337402624671836682717824502660275394720113165263847299289694496328001968029773656984025688210257173279617301239203379799020897295715652532261843739463450031673862007414598267274670313983552208382308320867671400517819289378804445105699147330254389565229437736968186883162486815009418637774083711584950666825775663801192172382354399725057927466708550626083131462267702411694379008356140312066847968521103828545436572634890177434718816433096427342092999185804655378448828085852806957554427531335231n
const PUB_E = 65537n
const KEY_BYTES = 256 // 2048-bit

function bytesToBigInt(bytes) {
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  return n
}
function bigIntToBytes(n, length) {
  const out = new Uint8Array(length)
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(n & 0xffn)
    n >>= 8n
  }
  return out
}
function bytesToBase64(bytes) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  let s = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2]
    s += chars[a >> 2]
    s += chars[((a & 3) << 4) | ((b ?? 0) >> 4)]
    s += b === undefined ? "=" : chars[((b & 15) << 2) | ((c ?? 0) >> 6)]
    s += c === undefined ? "=" : chars[c & 63]
  }
  return s
}
function modPow(base, exp, mod) {
  let result = 1n
  base %= mod
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % mod
    exp >>= 1n
    base = (base * base) % mod
  }
  return result
}

// RSA PKCS#1 v1.5 加密，输出 base64
export function encryptPassword(password) {
  const msg = new TextEncoder().encode(password)
  const maxLen = KEY_BYTES - 11
  if (msg.length > maxLen) throw new Error("密码太长，无法用 RSA 加密")
  // EM = 0x00 0x02 || PS(至少 8 字节非零随机) || 0x00 || M
  const psLen = KEY_BYTES - 3 - msg.length
  const em = new Uint8Array(KEY_BYTES)
  em[0] = 0
  em[1] = 2
  const cryptoObj = globalThis.crypto
  for (let i = 0; i < psLen; i++) {
    let r = 0
    if (cryptoObj?.getRandomValues) {
      cryptoObj.getRandomValues(new Uint8Array(1))
      r = cryptoObj.getRandomValues(new Uint8Array(1))[0]
    } else {
      r = Math.floor(Math.random() * 256)
    }
    em[2 + i] = r === 0 ? 1 : r
  }
  em[2 + psLen] = 0
  em.set(msg, 3 + psLen)
  const m = bytesToBigInt(em)
  const c = modPow(m, PUB_E, PUB_N)
  return bytesToBase64(bigIntToBytes(c, KEY_BYTES))
}

const WEB_BASE = "https://www.chatexcel.com"
const LOGIN_PATH = "/api/v1/user/login"
const USERINFO_PATH = "/api/v1/user/getUserInfo"

// 给 usage/checkin 用：密码账号自动重登拿有效 token，普通账号用保存的 token
export function passwordCredential(auth) {
  const md = auth?.metadata ?? {}
  return {
    account: String(md.account ?? auth?.account ?? ""),
    password: String(md.password ?? auth?.password ?? ""),
    userId: String(md.userId ?? ""),
  }
}

export async function resolveAccessToken(auth, { signal } = {}) {
  const saved = String(auth?.key ?? auth?.access ?? auth?.metadata?.access ?? "")
  const { account, password, userId } = passwordCredential(auth)
  if (password && account) {
    const login = await loginWithPassword(account, password, { signal })
    if (login.ok) return { token: login.accessToken, userId }
    if (saved) return { token: saved, userId, error: login.error }
    return { token: "", userId, error: login.error }
  }
  return { token: saved, userId }
}

// 走一次密码登录，返回 { ok, accessToken, data } 或 { ok:false, error, retryable }
export async function loginWithPassword(accountNumber, password, { signal } = {}) {
  let encryptedPassword
  try {
    encryptedPassword = encryptPassword(password)
  } catch (e) {
    return { ok: false, error: `密码加密失败：${e?.message ?? e}` }
  }
  const form = new URLSearchParams({
    account_number: accountNumber,
    encrypted_password: encryptedPassword,
  })
  let payload
  try {
    const res = await fetch(`${WEB_BASE}${LOGIN_PATH}`, { method: "POST", body: form, signal })
    payload = await res.json()
  } catch (e) {
    return { ok: false, error: `登录请求失败：${e?.message ?? e}`, retryable: true }
  }
  if (payload?.code !== 0) {
    return {
      ok: false,
      error: String(payload?.msg ?? payload?.message ?? `登录失败 code=${payload?.code}`),
      retryable: payload?.code === 10002 || payload?.code === 10003,
    }
  }
  const accessToken = String(payload?.data?.access_token ?? "")
  if (!accessToken) return { ok: false, error: "登录成功但没拿到 access_token" }
  return { ok: true, accessToken, data: payload.data }
}

// 用 token 取账号信息，验证并拿 userId/email
export async function fetchAccountInfo(accessToken, { signal } = {}) {
  const form = new URLSearchParams({ access_token: accessToken })
  try {
    const res = await fetch(`${WEB_BASE}${USERINFO_PATH}`, { method: "POST", body: form, signal })
    const payload = await res.json()
    if (payload?.code !== 0 || !payload?.data) {
      return { ok: false, error: String(payload?.message ?? `用户信息 code=${payload?.code}`) }
    }
    return { ok: true, data: payload.data }
  } catch (e) {
    return { ok: false, error: `用户信息请求失败：${e?.message ?? e}`, retryable: true }
  }
}
