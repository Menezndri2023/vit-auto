// Cookie 政策 — 中文译本（以法文版本为准）。
export default () => ({
  meta: { title: "Cookie 政策", description: "VIT AUTO 使用的 Cookie 及其控制方式。" },
  icone: "🍪",
  badge: "Cookie 与追踪技术",
  titre: "Cookie 政策",
  sousTitre: "最后更新：2026 年 7 月 · VIT AUTO · vit-auto.com",
  avertissement: "**本文件撰写于 2026-07-16，在任何正式发布前须经法律专业人士审核。** 以下内容如实描述了网站在该日期的实际做法；每增加一种追踪技术，都必须及时更新。",
  sections: [
    { titre: "1. VIT AUTO 不使用的技术", blocs: [
      "VIT AUTO **不安装任何受众统计、广告或第三方追踪 Cookie**（不使用 Google Analytics、Meta Pixel、TikTok Pixel 或同类工具），也**不会为统计受众而在您的设备上存储任何内容**。因此网站不显示同意横幅：不会放置任何非必要内容。",
    ] },
    { titre: "2. VIT AUTO 实际使用的技术", blocs: [
      "本网站使用**浏览器本地存储**（localStorage）。这是一种与 Cookie 相近但处理方式不同的技术（不会随每次网络请求自动发送）。其中存储的内容：",
      { liste: [
        "**登录会话** — 身份验证令牌（JWT）和刷新令牌，用于保持登录状态",
        "**货币偏好** — 您选择或系统检测到的价格显示货币",
        "**目录国家偏好** — 您为筛选广告而选择的国家",
      ] },
      "这些内容是网站运行**绝对必要**的（保持登录、显示正确价格），既不用于广告追踪，也不会转售给第三方。",
    ] },
    { titre: "3. 无 Cookie 的受众统计（自 2026 年 12 月 6 日起）", blocs: [
      "为了解哪些页面有用，VIT AUTO 使用 **Vercel Web Analytics** 统计访问量。该工具**不放置任何 Cookie，也不在您的设备上写入任何内容**：它仅接收所浏览页面的地址、国家、设备类型和访问来源（活动链接），不识别您的身份，与您的账户无关，也不会跨网站追踪您。私密页面（预订、付款、密码重置链接）的地址绝不会被发送。",
    ] },
    { titre: "4. 第三方技术 Cookie（托管服务）", blocs: [
      "我们的托管和支付服务商可能会放置其运行所需的技术 Cookie（例如银行卡支付时 Stripe 的反欺诈 Cookie）。这些 Cookie 由相关服务商按其自身政策直接管理，VIT AUTO 无法访问，也不会使用。",
    ] },
    { titre: "5. 您的选择", blocs: [
      { liste: [
        "您可以随时在浏览器设置中清除本地存储的内容，这会使您退出网站登录",
        "阻止本地存储可能导致部分功能无法正常使用（登录、货币偏好）",
      ] },
    ] },
    { titre: "6. 本政策的变更", blocs: [
      "如果 VIT AUTO 今后增加会放置 Cookie 或在您设备上写入内容的工具（受众统计、广告追踪），将在**启用之前**更新本页面并增加同意横幅，以符合适用法规（摩洛哥第 09-08 号法律；对欧洲用户适用 GDPR / ePrivacy 指令）。",
    ] },
  ],
  liens: [
    { to: "/privacy", icone: "🔒", label: "隐私政策" },
    { to: "/cgu", icone: "📄", label: "通用使用条款" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "联系我们" },
  ],
});
