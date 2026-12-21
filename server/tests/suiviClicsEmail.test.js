import { describe, it, expect, beforeAll } from "vitest";
import { Webhook } from "svix";

// Mesure des clics (21/12/2026) : 0 clic enregistré sur tous les e-mails
// depuis le 01/12 contre 166 ouvertures — la redirection de suivi n'était
// jamais utilisée et le webhook Resend ignorait email.clicked.
const SECRET = `whsec_${Buffer.from("secret-de-test-suivi-clics-32oct").toString("base64")}`;

const { trackClick } = await import("../services/communication/analytics/CommunicationAnalytics.js");
const { buildTrackedUrl } = await import("../services/communication/channels/EmailChannel.js");
const { resendWebhook } = await import("../controllers/commWebhookController.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");

const journal = (extra = {}) => CommunicationLog.create({
  to: "agence@exemple.ma", channel: "email", template: "crm_recrutement_1", subject: "s",
  status: "delivered", trackingId: "11111111-2222-3333-4444-555555555555", messageId: "re_123", ...extra,
});

function appelWebhook(evenement) {
  const corps = JSON.stringify(evenement);
  const id = "msg_test";
  const date = new Date();
  const signature = new Webhook(SECRET).sign(id, date, corps);
  const req = {
    body: Buffer.from(corps),
    headers: { "svix-id": id, "svix-timestamp": String(Math.floor(date.getTime() / 1000)), "svix-signature": signature },
  };
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return resendWebhook(req, res).then(() => res);
}

describe("suivi des clics e-mail", () => {
  beforeAll(() => { process.env.RESEND_WEBHOOK_SECRET = SECRET; });

  it("le clic sur le lien suivi est noté sur la ligne du journal", async () => {
    const log = await journal();
    const lien = buildTrackedUrl("https://vit-auto.com/partenaires?utm_source=email", log.trackingId);
    const [, id, cible] = lien.match(/\/track\/click\/([^?]+)\?url=(.+)$/);
    await trackClick(id, decodeURIComponent(cible));
    await trackClick(id, decodeURIComponent(cible));
    const apres = await CommunicationLog.findById(log._id).lean();
    expect(apres.clickedAt).toBeInstanceOf(Date);
    expect(apres.clickedUrl).toBe("https://vit-auto.com/partenaires?utm_source=email");
    expect(apres.clickCount).toBe(2);
  });

  it("webhook email.clicked : date posée si absente, jamais de double comptage", async () => {
    const log = await journal({ trackingId: "a-1", messageId: "re_456" });
    const res = await appelWebhook({ type: "email.clicked", data: { email_id: "re_456", click: { link: "https://vit-auto.com/partenaires" } } });
    expect(res.body).toEqual({ received: true });
    let apres = await CommunicationLog.findById(log._id).lean();
    expect(apres.clickedAt).toBeInstanceOf(Date);
    expect(apres.clickedUrl).toBe("https://vit-auto.com/partenaires");
    expect(apres.clickCount).toBe(0);
    expect(apres.status).toBe("delivered"); // un clic ne change pas le statut de remise

    const premiere = apres.clickedAt.getTime();
    await appelWebhook({ type: "email.clicked", data: { email_id: "re_456", click: { link: "https://vit-auto.com/autre" } } });
    apres = await CommunicationLog.findById(log._id).lean();
    expect(apres.clickedAt.getTime()).toBe(premiere);
    expect(apres.clickedUrl).toBe("https://vit-auto.com/partenaires");
  });
});
