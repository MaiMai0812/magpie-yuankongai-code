// ChatExcel / 元空 E2Sci 每日奖励：阿里云验证码（SceneId 1kzeh3tm）无痕验证。
//
// 为什么不用旧的 MITM + SendKeys：站点已从 www.chatexcel.com 迁到 www.e2sci.com，
// 且奖励弹窗是滑块/点选，回车不可能完成。这里在真实站点 origin 下用 headless Edge
// 初始化同一 SceneId 的 traceless 模式，SDK 会自己算出 captcha_verify_param，
// 再把这个一次性参数交给 claim 接口。没有用户交互，也不需要伪造 origin。
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { browserCandidates } from "./browser-login.mjs"

const APP_URL = "https://www.chatexcel.com/"
const API_BASE = "https://www.chatexcel.com/api"
const CLAIM_PATH = "/v1/user/claimYourDailyReward"
const SCENE_ID = "1kzeh3tm"
const CAPTCHA_PREFIX = "n5k548"

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function tempRoot() {
  const preferred = process.env.CHATEXCEL_TMP || "D:/IT/DSH工作区/反代/Fix/magpie-chatexcel-probe/tmp"
  try {
    fs.mkdirSync(preferred, { recursive: true })
    return preferred
  } catch (error) {
    throw new Error(`无法创建临时目录（只允许写在 Fix 下）：${String(error?.message ?? error)}`)
  }
}

function readPort(profile, timeoutMs) {
  const file = path.join(profile, "DevToolsActivePort")
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const tick = () => {
      try {
        if (fs.existsSync(file)) {
          const value = Number(fs.readFileSync(file, "utf8").split(/\r?\n/)[0])
          if (Number.isFinite(value) && value > 0) return resolve(value)
        }
      } catch {}
      if (Date.now() > deadline) return reject(new Error("等待 Edge 调试端口超时"))
      setTimeout(tick, 150)
    }
    tick()
  })
}

async function pageTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = list.find((item) => item.type === "page" && item.webSocketDebuggerUrl)
      if (page) return page
    } catch {}
    await sleep(200)
  }
  throw new Error("没有找到 Edge 页面目标")
}

async function evaluate(socket, expression, timeoutMs) {
  const id = Math.floor(Math.random() * 1e9)
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("CDP 执行超时")), timeoutMs)
    const onMessage = (event) => {
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      if (message.id !== id) return
      clearTimeout(timer)
      socket.removeEventListener("message", onMessage)
      resolve(message)
    }
    socket.addEventListener("message", onMessage)
    socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }))
  })
  if (result.error) throw new Error(JSON.stringify(result.error).slice(0, 500))
  if (result.result?.exceptionDetails) throw new Error(JSON.stringify(result.result.exceptionDetails).slice(0, 800))
  return result.result?.result?.value
}

async function tracelessParam({ executable, timeoutMs, signal }) {
  const profile = fs.mkdtempSync(path.join(tempRoot(), "magpie-chatexcel-cap-"))
  // 为什么不再用 --headless=new：无头 UA 里带 HeadlessChrome，阿里云风控直接判自动化，
  // 和 navigator.webdriver 是两条独立的证据。改成有头但挪到屏幕外，UA 与真人一致。
  const child = spawn(executable, [
    "--disable-gpu",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-blink-features=AutomationControlled",
    "--exclude-switches=enable-automation",
    "--no-proxy-server",
    "--lang=zh-CN",
    "--window-size=1100,900",
    "--window-position=-32000,-32000",
    APP_URL,
  ], { stdio: "ignore", windowsHide: true })

  let socket
  const close = async () => {
    try { socket?.close() } catch {}
    if (child.pid) {
      try { spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true }) } catch {}
    }
    try { child.kill() } catch {}
    await sleep(300)
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
  }

  try {
    const port = await readPort(profile, 20_000)
    const page = await pageTarget(port, 10_000)
    socket = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true })
      socket.addEventListener("error", () => reject(new Error("CDP WebSocket 连接失败")), { once: true })
    })
    await sleep(500)
    await hideAutomation(socket)
    const expression = `(async () => {
      const out = { events: [], wd: String(navigator.webdriver) }; let inst = null;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 80 && !document.body; i++) await wait(100);
      const el = document.createElement('div');
      el.id = 'magpie-chatexcel-cap';
      el.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(el);
      if (!window.initAliyunCaptcha) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('AliyunCaptcha.js 加载失败'));
          document.head.appendChild(script);
        });
      }
      window.AliyunCaptchaConfig = { region: 'cn', prefix: '${CAPTCHA_PREFIX}' };
      await new Promise((resolve) => {
        window.initAliyunCaptcha({
          SceneId: '${SCENE_ID}',
          mode: 'traceless',
          element: '#magpie-chatexcel-cap',
          language: 'cn',
          captchaVerifyCallback: async (param) => {
            out.param = param;
            out.events.push('callback');
            return { bizResult: true, captchaResult: true };
          },
          getInstance: (instance) => {
            inst = instance;
            out.ready = true;
            out.events.push('ready');
            resolve();
          },
          onError: (error) => {
            out.error = String(error?.message ?? error);
            out.events.push('error');
            resolve();
          },
          onClose: (reason) => out.events.push('close:' + reason),
        });
        setTimeout(resolve, 15000);
      });
      if (inst?.startTracelessVerification) { try { inst.startTracelessVerification(); out.events.push('started'); }
        catch (error) { out.error = String(error?.message ?? error); }
      }
      for (let i = 0; i < 200 && !out.param; i++) await wait(100);
      return JSON.stringify(out);
    })()`
    const raw = await evaluate(socket, expression, Math.min(timeoutMs, 40_000))
    let parsed = {}
    try { parsed = JSON.parse(raw || "{}") } catch {}
    if (!parsed.param) throw new Error(parsed.error || `验证码没有返回参数（${(parsed.events || []).join(",")}）`)
    return String(parsed.param)
  } finally {
    await close()
  }
}

function manualCooldownMs() {
  const file = path.join(tempRoot(), "..", "magpie-chatexcel-manual.json")
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"))
    return Math.max(0, Number(value.lastManualAt || 0) + 4 * 60 * 60 * 1000 - Date.now())
  } catch {
    return 0
  }
}

function markManualAttempt() {
  const file = path.join(tempRoot(), "..", "magpie-chatexcel-manual.json")
  try {
    fs.writeFileSync(file, JSON.stringify({ lastManualAt: Date.now() }), "utf8")
  } catch {}
}

// 人工兜底：开一个有窗口的 Edge，把验证码弹窗点开，等用户自己拖滑块。
// 为什么不在 headless 里硬解：该 SceneId 的 traceless 参数会被服务端判 4000，
// 而 popup 是「拖动滑块还原图片」，没有稳定的自动解法；用户明确说人机验证由他来做。
async function manualParam({ executable, timeoutMs }) {
  const profile = fs.mkdtempSync(path.join(tempRoot(), "magpie-chatexcel-manual-"))
  const child = spawn(executable, [
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-blink-features=AutomationControlled",
    "--exclude-switches=enable-automation",
    "--no-proxy-server",
    "--lang=zh-CN",
    "--window-size=1100,900",
    "--window-position=80,80",
    APP_URL,
  ], { stdio: "ignore", windowsHide: false })

  let socket
  const close = async () => {
    try { socket?.close() } catch {}
    if (child.pid) {
      try { spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true }) } catch {}
    }
    try { child.kill() } catch {}
    await sleep(300)
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
  }

  try {
    const port = await readPort(profile, 20_000)
    const page = await pageTarget(port, 10_000)
    socket = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true })
      socket.addEventListener("error", () => reject(new Error("CDP WebSocket 连接失败")), { once: true })
    })
    await sleep(500)
    await hideAutomation(socket)
    const inject = `(async () => {
      const out = { events: [], wd: String(navigator.webdriver) };
      window.__cap = out;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 80 && !document.body; i++) await wait(100);
      const btn = document.createElement('button');
      btn.id = 'magpie-chatexcel-go';
      btn.textContent = '点我开始验证';
      btn.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;padding:14px 28px;font-size:16px;border:0;border-radius:10px;background:#ff6a00;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer';
      document.body.appendChild(btn);
      const el = document.createElement('div');
      el.id = 'magpie-chatexcel-cap';
      el.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483646';
      document.body.appendChild(el);
      if (!window.initAliyunCaptcha) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('AliyunCaptcha.js 加载失败'));
          document.head.appendChild(script);
        });
      }
      window.AliyunCaptchaConfig = { region: 'cn', prefix: '${CAPTCHA_PREFIX}' };
      await new Promise((resolve) => {
        window.initAliyunCaptcha({
          SceneId: '${SCENE_ID}',
          mode: 'popup',
          element: '#magpie-chatexcel-cap',
          button: '#magpie-chatexcel-go',
          language: 'cn',
          success: (param) => { out.param = param; out.events.push('success'); },
          fail: () => out.events.push('fail'),
          getInstance: () => { out.ready = true; out.events.push('ready'); resolve(); },
          onError: (error) => { out.error = String(error?.message ?? error); out.events.push('error'); resolve(); },
          onClose: (reason) => out.events.push('close:' + reason),
        });
        setTimeout(resolve, 15000);
      });
      for (let i = 0; i < 100 && !out.ready; i++) await wait(100);
      const r = btn.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), events: out.events, wd: out.wd });
    })()`
    const raw = await evaluate(socket, inject, 30_000)
    const rect = JSON.parse(raw || "{}")
    if (!rect.x) throw new Error("没有找到验证按钮")
    await sendCdp(socket, "Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y })
    await sendCdp(socket, "Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 })
    await sleep(80)
    await sendCdp(socket, "Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 })
    if (process.env.MAGPIE_CHATEXCEL_MANUAL_SHOT) {
      await sleep(2500)
      try {
        const shot = await sendCdp(socket, "Page.captureScreenshot", { format: "png" })
        fs.writeFileSync(process.env.MAGPIE_CHATEXCEL_MANUAL_SHOT, Buffer.from(shot.data, "base64"))
      } catch {}
    }
    const deadline = Date.now() + Math.max(30_000, timeoutMs)
    let last = {}
    while (Date.now() < deadline) {
      await sleep(500)
      // 单次 evaluate 超时不能把整轮人工验证判死：滑块动画/图片解码时主线程会卡住。
      let state = null
      try {
        state = await evaluate(socket, "JSON.stringify({param:window.__cap&&window.__cap.param,events:window.__cap&&window.__cap.events,wd:window.__cap&&window.__cap.wd})", 5_000)
      } catch {
        continue
      }
      try { last = JSON.parse(state || "{}") } catch {}
      if (last.param) return String(last.param)
    }
    throw new Error(`等待人工完成滑块验证超时（webdriver=${last.wd ?? "?"}，事件 ${(last.events || []).join(",") || "无"}）`)
  } finally {
    await close()
  }
}

// 调试端口会让 navigator.webdriver 变 true，阿里云验证码据此判自动化（端砚那次实测：
// 只加 --remote-debugging-port 就从 false 变 true，滑块提交后服务端判失败）。
// 三个动作缺一都可能被新版浏览器绕过：启动参数关 AutomationControlled、
// 文档开头覆盖 getter、reload 让覆盖先于页面脚本生效。
async function hideAutomation(socket) {
  await sendCdp(socket, "Page.enable")
  await sendCdp(socket, "Page.addScriptToEvaluateOnNewDocument", {
    source: "try{Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false,configurable:true})}catch(e){}",
  })
  await sendCdp(socket, "Page.reload", {})
  await sleep(3000)
}

async function sendCdp(socket, method, params) {
  const id = Math.floor(Math.random() * 1e9)
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("CDP 执行超时")), 15_000)
    const onMessage = (event) => {
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      if (message.id !== id) return
      clearTimeout(timer)
      socket.removeEventListener("message", onMessage)
      resolve(message)
    }
    socket.addEventListener("message", onMessage)
    socket.send(JSON.stringify({ id, method, params }))
  })
  if (result.error) throw new Error(JSON.stringify(result.error).slice(0, 500))
  return result.result
}
async function claim(accessToken, userId, captcha) {
  // 站点自己的 axios 拦截器给所有 /api 请求补的是 client_type=web
  //（main-bNug2Hx4.js 里 `e.data.client_type="web"`），不是 pc_client。
  const form = new URLSearchParams({
    access_token: accessToken,
    captcha_verify_param: captcha,
    language: "zh_CN",
    client_type: "web",
  })
  if (userId) form.set("uid", userId)
  const response = await fetch(`${API_BASE}${CLAIM_PATH}`, { method: "POST", body: form })
  const text = await response.text()
  let payload = null
  try { payload = JSON.parse(text) } catch {}
  return { status: response.status, text, payload }
}

function claimResult(result) {
  const code = Number(result.payload?.code)
  const message = String(result.payload?.message ?? result.payload?.msg ?? "")
  if (code === 0) return { ok: true, stage: "claimed", status: result.status, body: result.text.slice(0, 500), payload: result.payload }
  if (code === 4000 && /已领取|already/i.test(message)) {
    return { ok: true, stage: "already", status: result.status, body: result.text.slice(0, 500), payload: result.payload }
  }
  if (code === 4000) {
    return { ok: false, stage: "captcha", status: result.status, message: message || "验证码校验未通过", body: result.text.slice(0, 500), payload: result.payload }
  }
  if (code === 10005) return { ok: false, stage: "auth", status: result.status, message: "登录已过期，请重新登录 ChatExcel", body: result.text.slice(0, 500), payload: result.payload }
  return { ok: false, stage: "claim", status: result.status, message: message || `HTTP ${result.status}`, body: result.text.slice(0, 500), payload: result.payload }
}

export async function claimWithCaptcha({ accessToken, userId, timeoutMs = 60_000, signal } = {}) {
  if (!accessToken) return { ok: false, stage: "auth", message: "ChatExcel 未登录" }
  const executable = browserCandidates(process.env, process.platform)[0]
  if (!executable) return { ok: false, stage: "browser", message: "没有找到 Chrome / Edge，无法生成验证码" }

  let first
  try {
    const captcha = await tracelessParam({ executable, timeoutMs, signal })
    first = claimResult(await claim(accessToken, userId, captcha))
  } catch (error) {
    first = { ok: false, stage: "captcha", message: String(error?.message ?? error) }
  }
  if (first.ok || first.stage !== "captcha") return first

  // traceless 参数被服务端判 4000 时，交给人来做滑块；用户明确说人机验证由他处理。
  const manualEnabled = !/^(0|false|no|off)$/i.test(String(process.env.MAGPIE_CHATEXCEL_MANUAL ?? "1"))
  if (!manualEnabled) return first
  // 冷却只防「宿主每 30 分钟反复弹窗」；用户主动重试时用 MAGPIE_CHATEXCEL_FORCE=1 立刻放行。
  const forceManual = /^(1|true|yes|on)$/i.test(String(process.env.MAGPIE_CHATEXCEL_FORCE ?? ""))
  if (!forceManual && manualCooldownMs() > 0) {
    return { ...first, message: `${first.message || "验证码校验未通过"}（需要人工滑块验证，4 小时内不重复弹窗；设 MAGPIE_CHATEXCEL_FORCE=1 可立即重试）` }
  }
  markManualAttempt()
  try {
    const captcha = await manualParam({ executable, timeoutMs: Number(process.env.MAGPIE_CHATEXCEL_MANUAL_TIMEOUT || 180_000) })
    const second = claimResult(await claim(accessToken, userId, captcha))
    if (second.ok) return second
    return { ...second, message: `${second.message || "验证码校验未通过"}（人工验证后仍未通过）` }
  } catch (error) {
    return { ok: false, stage: "captcha", message: `需要人工完成滑块验证：${String(error?.message ?? error)}` }
  }
}
