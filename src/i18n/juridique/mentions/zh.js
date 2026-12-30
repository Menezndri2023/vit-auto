// 法律声明 — 中文译本（以法文版本为准）。
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "法律声明", description: "VIT AUTO 平台的发布方、托管服务及法律信息。" },
  icone: "⚖️",
  badge: "法律信息",
  titre: "法律声明",
  sousTitre: `依据现行法律规定 · ${COMPANY_LEGAL} · vit-auto.com`,
  sections: [
    { titre: "1. 平台发布方", blocs: [
      `**${COMPANY.name}** 平台由 **${COMPANY_LEGAL}** 公司发布和运营。`,
      { lignes: [
        ["公司名称", COMPANY.legalName],
        ["法律形式", `${COMPANY.legalFormLong} — 一人有限责任公司（${COMPANY.legalForm}）`],
        ["注册资本", COMPANY.capital],
        ["注册地址", COMPANY_ADDRESS],
        ["商业登记", `登记号 ${COMPANY.rc} — 卡萨布兰卡商业法院`],
        ["企业统一识别码（ICE）", COMPANY.ice],
        ["税号（IF）", COMPANY.taxId],
        ["营业税", COMPANY.tp],
        ["经营品牌", COMPANY.name],
        ["经理", COMPANY.manager],
        ["出版负责人", COMPANY.manager],
        ["联系邮箱", COMPANY.email],
        ["电话", COMPANY.phoneMADisplay],
      ] },
    ] },
    { titre: "2. 托管服务", blocs: [
      { lignes: [
        ["前端", "Vercel Inc. — 340 Pine Street, Suite 701, San Francisco, CA 94104, USA"],
        ["后端 / API", "Render Services, Inc. — San Francisco, CA, USA"],
        ["数据库", "MongoDB Atlas — MongoDB Inc., New York, USA"],
      ] },
      "服务器托管于通过 ISO 27001 认证的数据中心，并采用 TLS 1.3 加密。",
    ] },
    { titre: "3. 平台业务", blocs: [
      "VIT AUTO 是一个数字平台，为希望租赁、购买或试驾车辆的客户与提供车辆或司机服务的合作伙伴（租车行、经销商、个人）牵线搭桥。",
      "VIT AUTO 仅作为**中介**，并非平台所展示车辆的所有者。对于超出牵线范围、客户与合作伙伴之间直接进行的交易，VIT AUTO 不承担责任。",
    ] },
    { titre: "4. 知识产权", blocs: [
      `构成 VIT AUTO 平台的全部元素——包括但不限于品牌名称、标识、设计、样稿、文字、算法、源代码和数据库——均为 ${COMPANY_LEGAL} 的专有财产，受摩洛哥知识产权法及国际公约保护。`,
      `未经 ${COMPANY_LEGAL} 事先书面许可，严禁以任何方式全部或部分复制、展示、修改、发布、改编或使用上述内容。`,
    ] },
    { titre: "5. Cookie", blocs: [
      "本平台仅使用其运行**绝对必要**的 Cookie（会话管理、语言和货币偏好）。未经您明确同意，不会安装任何广告或第三方追踪 Cookie。受众统计（Vercel Web Analytics）无需 Cookie，也不会在您的设备上存储任何内容。",
    ] },
    { titre: "6. 责任限制", blocs: [
      "VIT AUTO 尽力确保平台所发布信息的可用性和准确性。但对于以下情况，VIT AUTO 不承担责任：",
      { liste: [
        "因维护或不可抗力造成的服务暂时中断",
        "第三方合作伙伴所发布广告中的不准确信息",
        "因使用车辆或客户与合作伙伴之间的纠纷而造成的损失",
        "通过平台链接访问外部网站",
      ] },
    ] },
    { titre: "7. 适用法律与管辖", blocs: [
      "本法律声明受**摩洛哥法律**管辖。如因使用平台发生纠纷，应优先友好协商解决；协商不成的，由**摩洛哥卡萨布兰卡**有管辖权的法院专属管辖。",
    ] },
    { titre: "8. 联系方式", blocs: [
      "如对本法律声明有任何疑问：[contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "使用条款" },
    { to: "/privacy", icone: "🔒", label: "隐私政策" },
    { to: "/conditions-partenaires", icone: "🤝", label: "合作伙伴条款" },
  ],
});
