// 从用户粘贴的文本里提取 access_token。
// 支持：完整网址、?access_token=xxx、裸 token、JSON（本地导入导出的）。
export function extractAccessToken(input) {
  const text = String(input ?? "").trim()
  if (!text) return ""

  // 1) 直接就是裸 token
  if (/^[A-Za-z0-9._~-]{16,}$/.test(text) && !/[=&]/.test(text)) return text

  // 2) JSON 里带 access_token（兼容本地导入格式）
  try {
    const obj = JSON.parse(text)
    const t = obj?.access_token ?? obj?.access ?? obj?.token
    if (t && /^[A-Za-z0-9._~-]{16,}$/.test(String(t))) return String(t)
  } catch {}

  // 3) URL / 任意文本里的 access_token=...
  //    兼容 ?access_token=xxx、&access_token=xxx、access_token%3Dxxx
  let match = text.match(/access_token(?:%3D|=)([A-Za-z0-9._~-]{16,})/i)
  if (match) return match[1]

  // 4) 用 URLSearchParams 正经解析一次（处理 & 后面还有别的参数）
  try {
    let candidate = text
    if (!/^https?:\/\//i.test(candidate) && text.includes("://")) {
      candidate = text.slice(text.indexOf("://") - 4)
    }
    const url = new URL(candidate)
    const t = url.searchParams.get("access_token")
    if (t && /^[A-Za-z0-9._~-]{16,}$/.test(t)) return t
  } catch {}

  return ""
}

export const MANUAL_PROMPTS = [
  {
    type: "text",
    key: "loginInput",
    message: "粘贴登录后的网址或 access_token",
    placeholder: "https://www.chatexcel.com/...?access_token=xxx  或直接贴 token",
    validate: (v) => {
      const t = extractAccessToken(v)
      return t ? undefined : "没找到 access_token，请确认粘贴了完整网址或 token"
    },
  },
]
