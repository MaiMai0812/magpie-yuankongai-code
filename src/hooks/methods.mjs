import { browserLogin } from "../browser-login.mjs"
import { fetchUserInfo } from "../account.mjs"
import { importLocalCredentials, LOCAL_IMPORT_HINT } from "../local-import.mjs"
import { LOGIN_URL, PROVIDER_NAME } from "../context.mjs"
import { extractAccessToken, MANUAL_PROMPTS } from "../manual-token.mjs"
import { loginWithPassword, fetchAccountInfo } from "../password-login.mjs"

export const PASSWORD_PROMPTS = [
  { type: "text", key: "account", message: "ChatExcel 账号（手机号或邮箱）", placeholder: "name@nuanjun.cn" },
  { type: "password", key: "password", message: "密码", placeholder: "••••••••" },
]

function successResult(token, account, source, userInfoText) {
  let userId = account?.id ?? ""
  if (!userId && userInfoText) {
    try {
      userId = JSON.parse(userInfoText)?.id ?? ""
    } catch {}
  }
  return {
    type: "success",
    access: token,
    accountId: account?.email || account?.name || String(userId || PROVIDER_NAME),
    metadata: {
      userId: String(userId || ""),
      email: String(account?.email ?? ""),
      source,
    },
  }
}

async function verifyToken(token, { signal, userInfoText } = {}) {
  let userId = ""
  if (userInfoText) {
    try {
      userId = String(JSON.parse(userInfoText)?.id ?? "")
    } catch {}
  }
  const result = await fetchUserInfo({ accessToken: token, userId }, { signal })
  if (!result.ok) {
    return {
      ok: false,
      retryable: result.reason !== "auth",
      message: result.error,
    }
  }
  return { ok: true, account: result.data, metadata: { userId: String(result.data.id ?? "") } }
}

export function methodsHook() {
  return [
    {
      type: "api",
      label: "账号密码登录（永不过期 · 推荐）",
      prompts: PASSWORD_PROMPTS,
      authorize: async (inputs, { signal } = {}) => {
        const account = String(inputs?.account ?? "").trim()
        const password = String(inputs?.password ?? "")
        if (!account || !password) return { type: "failed", error: "请填账号和密码。" }
        const login = await loginWithPassword(account, password, { signal })
        if (!login.ok) return { type: "failed", error: login.error }
        const info = await fetchAccountInfo(login.accessToken, { signal })
        const data = info.ok ? info.data : {}
        const userId = String(data.id ?? "")
        // magpie 的 api 账号只保存 key 和 metadata（顶层字段会被丢弃）。
        // 所以账号、密码、token 全部放进 metadata，供 loader 自动重登使用。
        return {
          type: "success",
          key: login.accessToken,
          metadata: {
            account,
            password,
            access: login.accessToken,
            userId,
            email: String(data.email ?? ""),
            source: "password",
          },
        }
      },
    },
    {
      type: "api",
      label: "粘贴网址登录（推荐）",
      prompts: MANUAL_PROMPTS,
      authorize: async (inputs, { signal } = {}) => {
        const token = extractAccessToken(inputs?.loginInput)
        if (!token) return { type: "failed", error: "没找到 access_token，请粘贴登录后的完整网址或 token。" }
        const verification = await verifyToken(token, { signal })
        if (!verification.ok) return { type: "failed", error: verification.message }
        const result = successResult(token, verification.account, "manual-url")
        return { ...result, key: result.access }
      },
    },
    {
      type: "oauth",
      label: "浏览器登录",
      authorize: async () => ({
        url: LOGIN_URL,
        method: "auto",
        opened: true,
        instructions: `在弹出的浏览器里登录 ${PROVIDER_NAME}。登录成功后窗口会自动关闭。`,
        async callback(_value, { signal } = {}) {
          const result = await browserLogin({ url: LOGIN_URL, verifyToken, signal })
          if (result.type !== "success") return { type: "failed", error: result.error }
          const verification = await verifyToken(result.access, { signal })
          if (!verification.ok) return { type: "failed", error: verification.message }
          return successResult(result.access, verification.account, "browser")
        },
      }),
    },
    {
      type: "oauth",
      label: "从本机导入",
      authorize: async () => ({
        url: "",
        method: "auto",
        opened: true,
        instructions: `正在读取本机 ${PROVIDER_NAME} 登录态…`,
        async callback(_value, { signal } = {}) {
          const imported = importLocalCredentials()
          if (!imported.ok && imported.credentials.length === 0) {
            return { type: "failed", error: imported.error || LOCAL_IMPORT_HINT }
          }
          for (const credential of imported.credentials) {
            if (signal?.aborted) return { type: "failed", error: "已取消" }
            const verification = await verifyToken(credential.token, { signal })
            if (verification.ok) {
              return successResult(credential.token, verification.account, credential.source)
            }
          }
          return { type: "failed", error: `本机 ${PROVIDER_NAME} 登录态已过期，请改用「浏览器登录」。` }
        },
      }),
    },
  ]
}