import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { createUser, createVehicleDoc, createDriverDoc, createActivityDoc } from "./helpers/fixtures.js";
import PartnerShowroom from "../models/PartnerShowroom.js";

// Prévention (audit 2026-11-30) : les pages publiques — lues sans connexion —
// ne livrent jamais les coordonnées d'un partenaire (e-mail, téléphone,
// numéro de contact d'annonce). Sans cette garde, un champ ajouté à un
// `select` ou un `populate` public suffirait à ouvrir le contournement que le
// contrôle VIT AUTO ferme ailleurs (messagerie, fiche de réservation).
let app;
beforeAll(async () => {
  ({ default: app } = await import("../server.js"));
});

const EMAIL = "partenaire.secret@vitauto-fixtures.fr";
const TEL = "+212611223344";
const TEL_ANNONCE = "+212655667788";
const TEL_CHAUFFEUR = "+212699887766";
const WECHAT = "wechat-secret-vitauto";
const SECRETS = [EMAIL, TEL, TEL_ANNONCE, TEL_CHAUFFEUR, WECHAT, "611223344", "655667788", "699887766"];

function sansSecret(url, corps) {
  const texte = JSON.stringify(corps ?? "");
  const trouves = SECRETS.filter((s) => texte.includes(s));
  return trouves.length ? `${url} livre ${trouves.join(", ")}` : null;
}

describe("Pages publiques : aucune coordonnée de partenaire", () => {
  it("catalogue, fiches, profils publics et vitrines ne contiennent ni e-mail ni téléphone", async () => {
    const p = await createUser({ role: "partenaire", email: EMAIL, phone: TEL, country: "MA", emailVerified: true });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", ville: "Casablanca", contactTel: TEL_ANNONCE, contactNom: "Agence" });
    const d = await createDriverDoc({ owner: p._id, phone: TEL_CHAUFFEUR, country: "MA" });
    const a = await createActivityDoc({ owner: p._id, country: "MA" });
    // Vitrine publiée avec ses coordonnées : l'annuaire les livrait (corrigé le 30/11).
    await PartnerShowroom.create({ partnerId: p._id, companyName: "Agence Secrète", slug: "agence-secrete", isPublished: true, phone: TEL, whatsapp: TEL, wechat: WECHAT, email: EMAIL });

    const urls = [
      "/api/vehicles", "/api/vehicles?country=MA", `/api/vehicles/${v._id}`, `/api/vehicles/${v._id}/image-credits`,
      "/api/drivers", `/api/drivers/${d._id}`,
      "/api/activities", `/api/activities/${a._id}`,
      "/api/parts",
      `/api/users/${p._id}/public`,
      `/api/partner-certification/public/${p._id}`, `/api/partner-verification/public/${p._id}`,
      "/api/pms/showrooms", "/api/pms/showrooms/agence-secrete", "/api/spotlight/hero?country=MA", "/api/spotlight/vedette?country=MA", "/api/spotlight/partenaires?country=MA", "/api/reviews/showcase", "/api/vehicles/public-stats",
    ];
    const fuites = [];
    let lus = 0;
    for (const url of urls) {
      const res = await request(app).get(url).set("x-country", "MA");
      if (res.status >= 500) fuites.push(`${url} → ${res.status}`);
      if (res.status < 400) lus += 1;
      const f = sansSecret(url, res.body);
      if (f) fuites.push(f);
    }
    expect(fuites).toEqual([]);
    // La garde n'a de sens que si les fiches ont bien été servies.
    expect(lus).toBeGreaterThanOrEqual(8);
  // ≈ 22 s seul (nombreuses pages publiques) : 30 s ne suffisaient pas sous
  // la charge du hook de pré-push (échec par délai le 06/12, pas par fuite).
  }, 90_000);
});
