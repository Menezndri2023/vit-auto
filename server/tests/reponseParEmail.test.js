import { describe, it, expect, vi } from "vitest";

// Lot D3 (22/12/2026) : le partenaire accepte ou refuse une réservation depuis
// l'e-mail — lien signé, page de confirmation, usage unique, délai de réponse.
const { createBooking, getReponseEmail, postReponseEmail } = await import("../controllers/bookingController.js");
const { creerJetonReponse, lireJetonReponse, etatReponse } = await import("../services/reponseParEmail.js");
const { genericNotificationTemplate } = await import("../services/communication/templates/email/GenericNotification.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: Notification } = await import("../models/Notification.js");
const { createUser, createVehicleDoc, createListing, createIETransaction } = await import("./helpers/fixtures.js");
const leads = await import("../controllers/salesLeadController.js");
const L = await import("../controllers/logistiqueController.js");
const { default: SalesLead } = await import("../models/SalesLead.js");
const { default: IETransaction } = await import("../models/IETransaction.js");
const { default: DemandeLogistique } = await import("../models/DemandeLogistique.js");
const { default: Prestataire } = await import("../models/Prestataire.js");
const { logistiqueNotificationTemplate } = await import("../services/communication/templates/email/Logistique.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function reservation() {
  const p = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client", emailVerified: true });
  const vehicle = await createVehicleDoc({ owner: p._id, pricePerDay: 900, title: "Dacia Duster" });
  const { req, res } = mockReqRes({
    user: client,
    body: {
      type: "location", vehicleId: vehicle._id.toString(),
      clientInfo: { firstName: "Salma", lastName: "Bennani", email: "salma@vitauto-fixtures.fr", passportNumber: "P7654321" },
      documents: { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } },
      location: { days: 3, startDate: "2027-09-01", endDate: "2027-09-04", pickupMethod: "retrait" },
    },
  });
  await createBooking(req, res);
  expect(res.statusCode).toBe(201);
  const id = String(res.body.booking._id);
  const b = await Booking.findById(id).lean();
  expect(b.adminValidation.status).toBe("approved"); // transmission directe
  return { p, id };
}

const jetonDe = (id, p, minutes = 60) => creerJetonReponse({ bookingId: id, partnerId: p._id, expireLe: new Date(Date.now() + minutes * 60000) });
async function lire(j) { const { req, res } = mockReqRes({ query: { j } }); await getReponseEmail(req, res); return res; }
async function repondre(body) { const { req, res } = mockReqRes({ body }); await postReponseEmail(req, res); return res; }

describe("Jeton de réponse", () => {
  it("se relit à l'identique et refuse toute retouche", () => {
    const j = creerJetonReponse({ bookingId: "a".repeat(24), partnerId: "b".repeat(24), expireLe: new Date("2027-01-01T10:00:00Z") });
    expect(lireJetonReponse(j)).toEqual({ type: "reservation", id: "a".repeat(24), bookingId: "a".repeat(24), partnerId: "b".repeat(24), expireLe: new Date("2027-01-01T10:00:00Z") });
    // Le type fait partie de la signature : un jeton d'essai ne vaut pas pour une réservation.
    const e = creerJetonReponse({ type: "essai", id: "a".repeat(24), partnerId: "b".repeat(24), expireLe: new Date("2027-01-01T10:00:00Z") });
    expect(lireJetonReponse(e).type).toBe("essai");
    expect(e.split(".")[0]).not.toBe(j.split(".")[0]);
    const [charge, sig] = j.split(".");
    const autre = Buffer.from(JSON.stringify({ b: "c".repeat(24), u: "b".repeat(24), e: Date.now() + 1e9 })).toString("base64url");
    expect(lireJetonReponse(`${autre}.${sig}`)).toBeNull();
    expect(lireJetonReponse(`${charge}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(lireJetonReponse("n'importe quoi")).toBeNull();
  });
});

describe("Réponse depuis l'e-mail", () => {
  it("l'e-mail de transmission porte Accepter / Refuser vers la page de confirmation", async () => {
    const { p, id } = await reservation();
    const n = await vi.waitFor(async () => {
      const x = await Notification.findOne({ user: p._id, type: "booking_admin_approved" }).lean();
      expect(x).toBeTruthy();
      return x;
    });
    expect(n.boutonsEmail.map((b) => b.libelle)).toEqual(["Accepter", "Refuser"]);
    const url = new URL(n.boutonsEmail[0].url);
    expect(url.pathname).toBe("/reponse-reservation");
    expect(url.searchParams.get("choix")).toBe("accepter");
    expect(lireJetonReponse(url.searchParams.get("j"))).toMatchObject({ bookingId: id, partnerId: String(p._id) });

    const html = genericNotificationTemplate({ firstName: "Ali", titre: n.titre, message: n.message, lien: n.lien, boutons: n.boutonsEmail });
    expect(html).toContain(n.boutonsEmail[0].url);
    expect(html).toContain(">\n          Refuser");
    // Un lien hors du site n'est jamais rendu.
    const piege = genericNotificationTemplate({ titre: "x", message: "y", boutons: [{ libelle: "Accepter", url: "https://evil.example/x", style: "principal" }] });
    expect(piege).not.toContain("evil.example");
  });

  it("ouvrir le lien n'agit pas ; confirmer accepte, une seule fois", async () => {
    const { p, id } = await reservation();
    const j = jetonDe(id, p);
    const r1 = await lire(j);
    expect(r1.body).toMatchObject({ etat: "a_traiter", titre: "Dacia Duster", client: "Salma B.", detail: "Du 2027-09-01 au 2027-09-04" });
    expect(JSON.stringify(r1.body)).not.toMatch(/salma@|Bennani/);
    expect((await Booking.findById(id).lean()).status).toBe("pending");

    const ok = await repondre({ j, choix: "accepter" });
    expect(ok.statusCode).toBe(200);
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");

    const encore = await repondre({ j, choix: "refuser", motif: "autre" });
    expect(encore.statusCode).toBe(409);
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");
    expect((await lire(j)).body).toMatchObject({ etat: "deja_traitee", statut: "confirmed" });
  });

  it("refuser exige un motif de partenaire valide", async () => {
    const { p, id } = await reservation();
    const j = jetonDe(id, p);
    expect((await repondre({ j, choix: "refuser" })).statusCode).toBe(400);
    expect((await repondre({ j, choix: "refuser", motif: "partner_no_response" })).statusCode).toBe(400);
    const ok = await repondre({ j, choix: "refuser", motif: "vehicule_indisponible" });
    expect(ok.statusCode).toBe(200);
    const b = await Booking.findById(id).lean();
    expect(b.status).toBe("cancelled");
    expect(b.cancelReasonCode).toBe("vehicule_indisponible");
  });

  it("délai dépassé, jeton d'un autre partenaire ou falsifié : aucune action", async () => {
    const { p, id } = await reservation();
    const expire = jetonDe(id, p, -1);
    expect((await etatReponse(expire)).etat).toBe("expire");
    expect((await repondre({ j: expire, choix: "accepter" })).statusCode).toBe(410);

    const intrus = await createUser({ role: "partenaire" });
    expect((await lire(jetonDe(id, intrus))).statusCode).toBe(400);
    expect((await repondre({ j: jetonDe(id, intrus), choix: "accepter" })).statusCode).toBe(400);
    expect((await repondre({ j: "faux.jeton", choix: "accepter" })).statusCode).toBe(400);
    expect((await Booking.findById(id).lean()).status).toBe("pending");
  });
});

// ── Extension du 22/12/2026 : essai, import-export, logistique ──────────────
const jetonDu = async (user, type) => {
  const n = await vi.waitFor(async () => {
    const x = await Notification.findOne({ user: user._id, type, boutonsEmail: { $exists: true, $ne: [] } }).lean();
    expect(x).toBeTruthy();
    return x;
  });
  return { n, j: new URL(n.boutonsEmail.at(-1).url).searchParams.get("j") };
};

describe("Réponse depuis l'e-mail — demande d'essai", () => {
  async function essai(extra = {}) {
    const partner = await createUser({ role: "partenaire", country: "MA" });
    const vehicle = await createVehicleDoc({ owner: partner._id, type: "vente", priceForSale: 150000, pricePerDay: undefined, country: "MA", ville: "Casablanca", title: "Kia Sportage" });
    const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const { req, res } = mockReqRes({ body: { vehicleId: String(vehicle._id), firstName: "Awa", lastName: "Koné", phone: "+212 6 00 00 00 99",
      city: "Casablanca", date, slot: "afternoon", consent: true, ...extra } });
    await leads.createLead(req, res);
    expect(res.statusCode).toBe(201);
    const lead = await SalesLead.findOne({ reference: res.body.lead.reference }).lean();
    expect(lead.status).toBe("SENT_TO_PARTNER");
    return { partner, lead };
  }

  it("accepter : l'heure est demandée (proposée selon la plage), l'essai est programmé", async () => {
    const { partner, lead } = await essai();
    const { n, j } = await jetonDu(partner, "sales_lead");
    expect(n.boutonsEmail.map((b) => b.libelle)).toEqual(["Accepter", "Refuser"]);
    const vue = await lire(j);
    expect(vue.body).toMatchObject({ etat: "a_traiter", type: "essai", titre: "Kia Sportage", client: "Awa K.", champs: { heure: "15:00", adresse: true } });
    expect(JSON.stringify(vue.body)).not.toMatch(/\+212|Koné/);
    expect((await repondre({ j, choix: "accepter" })).statusCode).toBe(400);
    const ok = await repondre({ j, choix: "accepter", heure: "15:30", adresse: "Agence Maarif" });
    expect(ok.statusCode).toBe(200);
    const apres = await SalesLead.findById(lead._id).lean();
    expect(apres.status).toBe("TEST_DRIVE_SCHEDULED");
    expect(apres.appointment).toMatchObject({ time: "15:30", address: "Agence Maarif" });
    expect(apres.history.some((h) => h.action === "partner_accepted" && h.source === "EMAIL")).toBe(true);
    expect((await repondre({ j, choix: "refuser", motif: "other" })).statusCode).toBe(409);
  });

  it("refuser : motif de la liste exigé, dossier perdu avec le motif", async () => {
    const { partner, lead } = await essai();
    const { j } = await jetonDu(partner, "sales_lead");
    expect((await repondre({ j, choix: "refuser", motif: "vehicule_indisponible" })).statusCode).toBe(400);
    expect((await repondre({ j, choix: "refuser", motif: "vehicle_unavailable", note: "Vendu hier" })).statusCode).toBe(200);
    const apres = await SalesLead.findById(lead._id).lean();
    expect(apres.status).toBe("LOST");
    // Un autre partenaire ne peut rien avec un jeton à son nom.
    const intrus = await createUser({ role: "partenaire" });
    const faux = creerJetonReponse({ type: "essai", id: lead._id, partnerId: intrus._id, expireLe: new Date(Date.now() + 3600000) });
    expect((await lire(faux)).statusCode).toBe(400);
  });
});

describe("Réponse depuis l'e-mail — import-export", () => {
  it("accepter confirme, refuser annule avec le motif ; propriétaire seul", async () => {
    const p = await createUser({ role: "partenaire" });
    const listing = await createListing({ partner: p._id, title: "Hilux 2022" });
    const tx1 = await createIETransaction({ listing: listing._id, partner: p._id, status: "reserved" });
    const tx2 = await createIETransaction({ listing: listing._id, partner: p._id, status: "reserved" });
    const jeton = (tx, u = p._id) => creerJetonReponse({ type: "import_export", id: tx._id, partnerId: u, expireLe: new Date(Date.now() + 3600000) });

    expect((await lire(jeton(tx1))).body).toMatchObject({ etat: "a_traiter", type: "import_export", titre: "Hilux 2022" });
    expect((await repondre({ j: jeton(tx1), choix: "accepter" })).statusCode).toBe(200);
    expect((await IETransaction.findById(tx1._id).lean()).status).toBe("confirmed");

    expect((await repondre({ j: jeton(tx2), choix: "refuser", motif: "Destination non desservie", note: "Pas de Dakar" })).statusCode).toBe(200);
    const t2 = await IETransaction.findById(tx2._id).lean();
    expect(t2.status).toBe("cancelled");
    expect(JSON.stringify(t2)).toContain("Destination non desservie — Pas de Dakar");

    const intrus = await createUser({ role: "partenaire" });
    const tx3 = await createIETransaction({ listing: listing._id, partner: p._id, status: "reserved" });
    expect((await repondre({ j: jeton(tx3, intrus._id), choix: "accepter" })).statusCode).toBe(400);
    expect((await IETransaction.findById(tx3._id).lean()).status).toBe("reserved");
  });

  it("l'e-mail « Nouvelle réservation » porte les deux boutons", async () => {
    const { boutonsDemandeEmail } = await import("../services/reponseParEmail.js");
    const b = boutonsDemandeEmail("import_export", "a".repeat(24), "b".repeat(24));
    expect(b.map((x) => x.libelle)).toEqual(["Accepter", "Refuser"]);
    expect(lireJetonReponse(new URL(b[0].url).searchParams.get("j"))).toMatchObject({ type: "import_export" });
  });
});

describe("Réponse depuis l'e-mail — logistique", () => {
  const appel = async (fn, { user, body = {}, params = {} }) => {
    const m = mockReqRes({ user, body, params });
    m.res.setHeader = () => {};
    await fn(m.req, m.res);
    return m.res;
  };

  it("sollicitation : un seul e-mail, « Envoyer un devis » + « Décliner » ; décliner enregistre la réponse", async () => {
    const client = await createUser({ role: "client", emailVerified: true });
    const admin = await createUser({ role: "admin" });
    const user = await createUser({ role: "prestataire" });
    const prest = await Prestataire.create({ user: user._id, raisonSociale: "Atlas Transport", types: ["transporteur"], pays: ["FR", "MA"] });
    const cree = await appel(L.creerDemande, { user: client, body: {
      typeBesoin: "vehicule", depart: { pays: "FR", ville: "Marseille" }, arrivee: { pays: "MA", ville: "Casablanca" },
      marchandise: { vehicule: { marque: "Peugeot", modele: "3008", annee: 2021, roulant: true } }, contact: { telephone: "+212600000000" } } });
    const id = cree.body.demande._id;
    await appel(L.qualifierDemande, { user: admin, params: { id }, body: { decision: "valider" } });
    const s = await appel(L.solliciterPrestataires, { user: admin, params: { id }, body: { prestataires: [prest._id] } });
    expect(s.statusCode).toBe(200);

    const n = await vi.waitFor(async () => {
      const x = await Notification.findOne({ user: user._id, type: "logistique" }).lean();
      expect(x).toBeTruthy();
      return x;
    });
    // L'e-mail logistique dédié part déjà : la notification ne double plus l'e-mail.
    expect(n.skipEmail).toBe(true);

    const { boutonsDemandeEmail } = await import("../services/reponseParEmail.js");
    const boutons = boutonsDemandeEmail("logistique", id, user._id);
    expect(boutons.map((b) => b.libelle)).toEqual(["Envoyer un devis", "Décliner"]);
    const html = logistiqueNotificationTemplate({ titre: "t", message: "m", lien: `/transit/logistique/${id}`, boutons });
    expect(html).toContain(boutons[1].url.replace(/&/g, "&amp;").slice(0, 40));
    expect(html).toContain("Décliner");
    expect(logistiqueNotificationTemplate({ titre: "t", message: "m", boutons: [{ libelle: "x", url: "https://evil.example/" }] })).not.toContain("evil.example");

    const j = new URL(boutons[1].url).searchParams.get("j");
    const vue = await lire(j);
    expect(vue.body).toMatchObject({ etat: "a_traiter", type: "logistique", titre: "Marseille → Casablanca", accepterParEmail: false });
    expect((await repondre({ j, choix: "accepter" })).statusCode).toBe(400);
    expect((await repondre({ j, choix: "refuser", motif: "Trajet non desservi" })).statusCode).toBe(200);
    const d = await DemandeLogistique.findById(id).lean();
    expect(d.sollicitations[0].reponse).toBe("decline");
    expect((await lire(j)).body).toMatchObject({ etat: "deja_traitee", statut: "reponse_decline" });
  });
});
