# 元空AI · magpie 插件（账号密码登录版）

把元空AI 的两条产品线接进 magpie。v0.4.0 新增「账号密码登录」：**token 过期自动重登，再也不用手动换 token**。

## 渠道

| 渠道 | provider | 登录方式 | 模型 |
|---|---|---|---|
| 酷表 ChatExcel | `chatexcel` | 账号密码登录（推荐）、粘贴网址、浏览器登录、本机导入 | `deepseek-v4.1-flash` |
| E2Sci | `e2sci` | 粘贴网址登录、浏览器登录 | `e2sci-default` |

## 账号密码登录（推荐，永不过期）

ChatExcel 的 token 会失效，而且同账号每次登录会顶掉旧 token。用「账号密码登录」后，插件保存账号密码，token 由插件自己获取：

- 每次调用前用密码现登拿最新 token
- token 失效（401）自动重新登录重试
- magpie 的 `refresh` 钩子在 token 到期前也会自动重登

**密码不会过期，登录后永远不用再管 token。**

用法：添加供应商 → 元空AI（酷表 ChatExcel）→ 登录方式选「**账号密码登录（永不过期 · 推荐）**」→ 填账号（手机号或邮箱）+ 密码 → 确定。

一个号一个账号，可以加多个。密码只保存在 magpie 本地的 auth 记录里，用于自动重登。

## 其他登录方式

- **粘贴网址登录**：浏览器登录后把带 `?access_token=xxx` 的网址或 token 粘进来（token 会过期，需定期换）
- **浏览器登录**：需要桌面 Chromium，安卓 APK 用不了
- **从本机导入**：读桌面客户端登录态

## 安装

```
magpie plugin add https://github.com/MaiMai0812/magpie-yuankongai-code
```

原仓库 `kkix535/magpie-yuankongai-code` 已删除，`paranoiaws/magpie-yuankongai-code` 只读且缺签到补丁；
本仓库是当前实际在用的版本（0.4.2 全量 + 下列补丁）。

## 本仓库的补丁（相对上游 0.4.2）

- **ChatExcel 每日签到**：`src/hooks/checkin.mjs` 返回 `claimed` / `already` / `done` 三态，
  `src/account.mjs` 补上签到状态查询（`fetchDailyRewardState`）。
- **验证码交接 `src/captcha.mjs`**：阿里云验证码（SceneId `1kzeh3tm`）先试 traceless，
  失败再开 popup。popup 用 `--disable-blink-features=AutomationControlled` + 文档开头覆盖
  `navigator.webdriver` + 有头挪到屏幕外；指纹干净时服务端静默放行（2026-12-14 实测无需拖滑块）。
- **两个真 bug**：`window.__cap` 从未赋值（人工拖成功也拿不到参数）；`client_type` 应为 `web`。

## 许可

MIT
