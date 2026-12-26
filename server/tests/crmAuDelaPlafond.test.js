import { describe, it, expect, vi } from "vitest";
import { Webhook } from "svix";

// CRM au-delà de 2 000 fiches + webhook Resend sondé (26/12/2026). Le plafond
// global des find() (2 000) coupait deux lectures qui doivent voir TOUT le
// CRM : le tableau de bord (totaux faux) et la détection des doublons de
// l'import (prospects réimportés). Et toute requête non signée sur le webhook
// Resend partait dans Sentry, épuisant le quota d'erreurs.
const capture = vi.fn();
vi.mock("../config/sentry.js", async (orig) => ({ ...(await orig()), captureException: (...a) => capture(...a) }));

const { PLAFOND } = await import("../utils/plafondRequetes.js");
const { tableauBord } = await import("../services/crmTableauBord.js");
const { importerProspects } = await import("../services/importProspectsCrm.js");
const { resendWebhook } = await import("../controllers/commWebhookController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");

const N = PLAFOND + 5;
const remplirCrm = () => PartnerCrm.insertMany(Array.from({ length: N }, (_, i) => ({
  entreprise: `Agence ${String(i).padStart(5, "0")}`, pays: "MA", ville: "Marrakech",
  secteur: "Location de voitures", referenceNumber: `VA-CRM-T-${i}`,
})));

describe("CRM au-delà du plafond de 2 000 fiches", () => {
  it("le tableau de bord compte toutes les fiches et l'import voit le doublon de la dernière", async () => {
    await remplirCrm();
    const bord = await tableauBord();
    expect(bord.entonnoir[0].nombre).toBe(N);

    const derniere = `Agence ${String(N - 1).padStart(5, "0")}`;
    const rapport = await importerProspects([{ entreprise: derniere, telephone: "+212600000001" }], { simulation: true });
    expect(rapport.doublons).toEqual([expect.objectContaining({ entreprise: derniere, raison: "même nom" })]);
    expect(rapport.aCreer).toBe(0);
  }, 60_000);
});

describe("webhook Resend : requête non signée", () => {
  const appel = (headers) => {
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    return resendWebhook({ body: Buffer.from("{}"), headers }, res).then(() => res);
  };

  it("refusée en 400 sans alerte Sentry (en-têtes absents ou signature fausse)", async () => {
    process.env.RESEND_WEBHOOK_SECRET = `whsec_${Buffer.from("secret-de-test-webhook-sonde-32o").toString("base64")}`;
    capture.mockClear();
    expect((await appel({})).statusCode).toBe(400);
    const date = new Date();
    expect((await appel({ "svix-id": "msg_x", "svix-timestamp": String(Math.floor(date.getTime() / 1000)), "svix-signature": "v1,faux" })).statusCode).toBe(400);
    expect(capture).not.toHaveBeenCalled();
  });

  it("un événement authentique est toujours traité", async () => {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    const corps = JSON.stringify({ type: "email.delivered", data: { email_id: "re_inconnu" } });
    const date = new Date();
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await resendWebhook({ body: Buffer.from(corps), headers: {
      "svix-id": "msg_ok", "svix-timestamp": String(Math.floor(date.getTime() / 1000)),
      "svix-signature": new Webhook(secret).sign("msg_ok", date, corps),
    } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true });
  });
});
