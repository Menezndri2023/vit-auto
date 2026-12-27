import { describe, it, expect } from "vitest";
import { createPart, updatePart, updatePartStatus, getPartById } from "../controllers/partController.js";
import { createBooking, updateBookingStatus, cancelBookingByClient } from "../controllers/bookingController.js";
import SparePart from "../models/SparePart.js";
import ExchangeRate from "../models/ExchangeRate.js";
import { normaliserFichePiece, resumeFichePiece } from "../utils/fichePiece.js";
import { politiqueApplicable, POLITIQUE_COMMUNE_PIECE } from "../services/payment/modalites.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Pièces (exploitant, 2026-12-13) : compatibilité, garantie, retour/échange
// et état détaillé (occasion, reconditionnée) obligatoires et affichés ;
// annulation gratuite tant que la pièce n'est pas expédiée (règle commune).

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const ancienFormat = (extra = {}) => ({
  category: "FREINAGE", title: "Plaquettes avant Bosch", brand: "Bosch", reference: "0986424797",
  condition: "neuf", compatibility: [{ marque: "Volkswagen", modele: "Golf" }],
  price: 400, prixDevise: "MAD", stock: 5,
  shipping: { mode: "forfait", forfait: 50, deliveryDaysMin: 1, deliveryDaysMax: 3 },
  ville: "Casablanca", images: [IMG], ...extra,
});
const ficheComplete = (extra = {}) => ancienFormat({ fichePiece: 2, garantieMois: 12, retourAccepte: true, retourJours: 14, ...extra });
const partenaire = () => createUser({ role: "partenaire", isFounder: true, partnerActivity: "pieces", country: "MA", validationPartenaire: { statut: "valide" }, kycStatus: "VERIFIE" });
const clientInfo = { firstName: "Awa", lastName: "Koné", email: "awa@example.test", phone: "+212600000010" };

async function publier(owner, body) {
  const { req, res } = mockReqRes({ user: owner, body });
  await createPart(req, res);
  expect(res.statusCode).toBe(201);
  const admin = await createUser({ role: "admin" });
  const ok = mockReqRes({ user: admin, params: { id: res.body.part._id.toString() }, body: { status: "approved" } });
  await updatePartStatus(ok.req, ok.res);
  return SparePart.findById(res.body.part._id);
}

describe("utils/fichePiece", () => {
  it("formulaire actuel vide : garantie, retour et compatibilité signalés ; état en plus si occasion", () => {
    expect(normaliserFichePiece({}, { exiger: true }).erreurs).toHaveLength(3);
    const occ = normaliserFichePiece({ condition: "occasion" }, { exiger: true }).erreurs;
    expect(occ).toHaveLength(4);
    expect(occ.join(" ")).toMatch(/testée/);
  });

  it("0 mois = sans garantie ; bornes contrôlées ; retour refusé efface le délai", () => {
    expect(normaliserFichePiece({ garantieMois: 0 }).champs.garantieMois).toBe(0);
    expect(normaliserFichePiece({ garantieMois: 121 }).erreurs).toHaveLength(1);
    expect(normaliserFichePiece({ retourJours: 0 }).erreurs).toHaveLength(1);
    expect(normaliserFichePiece({ retourAccepte: "false", retourJours: 14 }).champs).toMatchObject({ retourAccepte: false, retourJours: null });
  });

  it("compatibilité : la référence OU un véhicule suffit", () => {
    const base = { garantieMois: 0, retourAccepte: false };
    expect(normaliserFichePiece({ ...base, reference: "1K0698151" }, { exiger: true }).erreurs).toEqual([]);
    expect(normaliserFichePiece({ ...base, compatibility: [{ marque: "Renault" }] }, { exiger: true }).erreurs).toEqual([]);
    expect(normaliserFichePiece({ ...base, compatibilityText: "Golf 5" }, { exiger: true }).erreurs).toEqual([]);
    expect(normaliserFichePiece({ ...base, compatibilityText: "Go" }, { exiger: true }).erreurs).toHaveLength(1);
  });

  it("modification : les valeurs déjà enregistrées comptent ; neuf efface l'état détaillé", () => {
    const existant = { garantieMois: 6, retourAccepte: false, condition: "occasion", etatTeste: true, reference: "X1" };
    expect(normaliserFichePiece({ title: "Nouveau" }, { exiger: true, existant }).erreurs).toEqual([]);
    expect(normaliserFichePiece({ condition: "neuf" }, { existant }).champs).toMatchObject({ etatTeste: null, etatRemarque: null });
  });

  it("résumé « Bon à savoir », mêmes libellés partout", () => {
    expect(resumeFichePiece({ garantieMois: 0, retourAccepte: false, condition: "neuf" })).toEqual(["Sans garantie", "Ni retour ni échange"]);
    expect(resumeFichePiece({ garantieMois: 12, retourAccepte: true, retourJours: 14, condition: "occasion", etatTeste: true, etatRemarque: "rayures" }))
      .toEqual(["Garantie : 12 mois", "Retour ou échange accepté sous 14 jours après réception", "Pièce testée, fonctionnelle", "État : rayures"]);
    expect(resumeFichePiece({ condition: "neuf" })).toEqual([]);
  });

  it("règle d'annulation commune des pièces par défaut ; un modèle choisi par le vendeur l'emporte", () => {
    expect(politiqueApplicable("piece", null, {}).code).toBe("commune_piece");
    expect(POLITIQUE_COMMUNE_PIECE.avantExpedition).toBe(100);
    const config = { politiquesAnnulation: { modeles: [{ code: "souple", libelle: "Souple", actif: true }] } };
    expect(politiqueApplicable("piece", { modalitesPaiement: { piece: { politiqueAnnulation: "souple" } } }, config).code).toBe("souple");
  });
});

describe("Pièces — publication avec la fiche complète", () => {
  it("formulaire actuel : la fiche est enregistrée", async () => {
    const owner = await partenaire();
    const { req, res } = mockReqRes({ user: owner, body: ficheComplete({ condition: "occasion", etatTeste: true, etatRemarque: "Légères rayures" }) });
    await createPart(req, res);
    expect(res.statusCode).toBe(201);
    const saved = await SparePart.findById(res.body.part._id).lean();
    expect(saved).toMatchObject({ garantieMois: 12, retourAccepte: true, retourJours: 14, etatTeste: true, etatRemarque: "Légères rayures" });
  });

  it("formulaire actuel incomplet : refus 400 FICHE_PIECE_INCOMPLETE avec la liste", async () => {
    const owner = await partenaire();
    const { req, res } = mockReqRes({ user: owner, body: ficheComplete({ garantieMois: undefined, reference: "", compatibility: [] }) });
    await createPart(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("FICHE_PIECE_INCOMPLETE");
    expect(res.body.erreurs).toHaveLength(2);
    expect(await SparePart.countDocuments({ owner: owner._id })).toBe(0);
  });

  it("ancien format (application installée, import) : publie toujours", async () => {
    const owner = await partenaire();
    const { req, res } = mockReqRes({ user: owner, body: ancienFormat() });
    await createPart(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.part.garantieMois).toBeNull();
  });

  it("modification : ancienne annonce sans la fiche acceptée ; valeur invalide refusée", async () => {
    await ExchangeRate.create({ code: "MAD", symbol: "DH", name: "Dirham", rateFromUSD: 10 });
    const owner = await partenaire();
    const part = await publier(owner, ancienFormat());
    let m = mockReqRes({ user: owner, params: { id: part._id.toString() }, body: { description: "Nouvelle description" } });
    await updatePart(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    expect(m.res.body.part.description).toBe("Nouvelle description");
    m = mockReqRes({ user: owner, params: { id: part._id.toString() }, body: { garantieMois: 500 } });
    await updatePart(m.req, m.res);
    expect(m.res.statusCode).toBe(400);
    expect(m.res.body.code).toBe("FICHE_PIECE_INCOMPLETE");
    m = mockReqRes({ user: owner, params: { id: part._id.toString() }, body: { fichePiece: 2, garantieMois: 3, retourAccepte: false } });
    await updatePart(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    expect((await SparePart.findById(part._id)).garantieMois).toBe(3);
  });

  it("fiche publique : Bon à savoir et règle d'annulation commune", async () => {
    const owner = await partenaire();
    const part = await publier(owner, ficheComplete());
    const { req, res } = mockReqRes({ params: { id: part._id.toString() } });
    await getPartById(req, res);
    expect(res.body.part._id.toString()).toBe(part._id.toString());
    expect(res.body.bonASavoir).toEqual(["Garantie : 12 mois", "Retour ou échange accepté sous 14 jours après réception"]);
    // Codes traduisibles par le site, même ordre (2026-12-27).
    expect(res.body.bonASavoirDetail).toEqual([{ c: "piece.garantie", v: { n: 12 } }, { c: "piece.retour", v: { n: 14 } }]);
    expect(res.body.annulation.code).toBe("commune_piece");
  });
});

describe("Pièces — annulation par le client selon l'expédition", () => {
  async function commande() {
    const owner = await partenaire();
    const part = await publier(owner, ficheComplete());
    const c = await createUser({ role: "client", emailVerified: true, country: "MA" });
    const cr = mockReqRes({ user: c, body: { type: "piece", partId: String(part._id), clientInfo, piece: { quantity: 1, delivery: { address: "12 rue Test", ville: "Casablanca", country: "MA" } } } });
    await createBooking(cr.req, cr.res);
    expect(cr.res.statusCode).toBe(201);
    return { owner, c, id: cr.res.body.booking._id.toString() };
  }
  const passer = async (owner, id, status, extra = {}) => {
    const m = mockReqRes({ user: owner, params: { id }, body: { status, ...extra } });
    await updateBookingStatus(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
  };

  it("en préparation : le client peut encore annuler", async () => {
    const { owner, c, id } = await commande();
    await passer(owner, id, "confirmed");
    await passer(owner, id, "preparing");
    const m = mockReqRes({ user: c, params: { id }, body: { reasonCode: "changement_de_plans" } });
    await cancelBookingByClient(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
  });

  it("expédiée : annulation refusée, la politique de retour s'applique", async () => {
    const { owner, c, id } = await commande();
    await passer(owner, id, "confirmed");
    await passer(owner, id, "preparing");
    await passer(owner, id, "in_progress", { tracking: { carrier: "Amana", trackingNumber: "AM1" } });
    const m = mockReqRes({ user: c, params: { id }, body: { reasonCode: "changement_de_plans" } });
    await cancelBookingByClient(m.req, m.res);
    expect(m.res.statusCode).toBe(409);
    expect(m.res.body.message).toMatch(/déjà expédiée/);
  });
});
