import { describe, it, expect, vi, afterEach } from "vitest";

// Décision de l'exploitant (2026-12-10) : « je ne veux que les alertes
// nécessaires ». Sur 30 jours, 141 e-mails admin, chaque évènement en double :
// l'e-mail de la notification personnelle + une copie « [VIT AUTO Admin] »
// vers ADMIN_ALERT_EMAIL, répétée pour chaque admin. Voir
// utils/adminAlertEmail.js (TYPES_EMAIL_ADMIN) et models/Notification.js.
const sendEmailMock = vi.fn().mockResolvedValue({ messageId: "test", provider: "console" });
vi.mock("../services/communication/channels/EmailChannel.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, sendEmail: (...args) => sendEmailMock(...args) };
});

const { default: Notification } = await import("../models/Notification.js");
const { notifyAdminByEmail, TYPES_EMAIL_ADMIN } = await import("../utils/adminAlertEmail.js");
const { createUser } = await import("./helpers/fixtures.js");

async function waitFor(predicate, { timeout = 15000, interval = 20 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`waitFor: condition non remplie après ${timeout}ms`);
}
const envoisPour = (adresse) => sendEmailMock.mock.calls.filter(([a]) => a?.to === adresse);

afterEach(() => { delete process.env.ADMIN_ALERT_EMAIL; });

describe("E-mails des admins : seulement les alertes nécessaires", () => {
  it("la liste garde l'argent, les litiges, la sécurité, les rapports et les approbations", () => {
    for (const t of ["system", "ie_dispute", "ie_payment", "report", "dossier_admin", "warning"]) {
      expect(TYPES_EMAIL_ADMIN.has(t), t).toBe(true);
    }
    // 2026-12-10 : récapitulatif quotidien, rapport hebdomadaire et reprises
    // WhatsApp restent dans l'admin, sans e-mail.
    for (const t of ["new_vehicle", "success", "new_driver", "kyc_submitted", "support_ticket", "rapport_admin", "whatsapp_reprise"]) {
      expect(TYPES_EMAIL_ADMIN.has(t), t).toBe(false);
    }
  });

  it("une annonce pré-approuvée ne part plus par e-mail à l'admin ; une demande d'approbation, si", async () => {
    sendEmailMock.mockClear();
    const admin = await createUser({ role: "admin", adminScope: ["super_admin"] });
    await Notification.create({ user: admin._id, type: "new_vehicle", titre: "🚗 Annonce pré-approuvée", message: "x" });
    await Notification.create({ user: admin._id, type: "dossier_admin", titre: "Action à valider", message: "y" });
    await waitFor(() => envoisPour(admin.email).length > 0);
    // Laisse au hook de la 1re notification le temps qu'il aurait eu.
    await new Promise((r) => setTimeout(r, 300));
    const envois = envoisPour(admin.email);
    expect(envois).toHaveLength(1);
    expect(envois[0][0].html).toContain("Action à valider");
  });

  it("un client ou un partenaire reçoit toujours ses notifications par e-mail", async () => {
    sendEmailMock.mockClear();
    const p = await createUser({ role: "partenaire" });
    await Notification.create({ user: p._id, type: "new_vehicle", titre: "Annonce publiée", message: "z" });
    await waitFor(() => envoisPour(p.email).length > 0);
    expect(envoisPour(p.email)).toHaveLength(1);
  });
});

describe("Copie « [VIT AUTO Admin] » : plus de doublon", () => {
  it("aucune copie quand l'adresse d'alerte est déjà celle d'un admin actif", async () => {
    const principal = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const autre = await createUser({ role: "admin", adminScope: [] });
    process.env.ADMIN_ALERT_EMAIL = principal.email.toUpperCase();
    sendEmailMock.mockClear();
    const n = await Notification.create({ user: autre._id, type: "system", titre: `Panne ${Date.now()}`, message: "m", skipEmail: true });
    await notifyAdminByEmail(n);
    expect(sendEmailMock.mock.calls.filter(([a]) => /^\[VIT AUTO Admin\]/.test(a?.subject || ""))).toHaveLength(0);
  });

  it("une alerte adressée à plusieurs admins ne donne qu'UNE copie", async () => {
    const a = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const b = await createUser({ role: "admin", adminScope: [] });
    process.env.ADMIN_ALERT_EMAIL = `alertes-${Date.now()}@exemple.fr`;
    const titre = `Litige ${Date.now()}`;
    const [na, nb] = [
      await Notification.create({ user: a._id, type: "ie_dispute", titre, message: "m", skipEmail: true }),
      await Notification.create({ user: b._id, type: "ie_dispute", titre, message: "m", skipEmail: true }),
    ];
    // Laisse partir les copies déclenchées par les hooks, puis compte.
    await new Promise((r) => setTimeout(r, 500));
    sendEmailMock.mockClear();
    await notifyAdminByEmail(na);
    await notifyAdminByEmail(nb);
    expect(envoisPour(process.env.ADMIN_ALERT_EMAIL)).toHaveLength(1);
  });
});
