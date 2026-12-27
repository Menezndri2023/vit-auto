import { describe, it, expect } from "vitest";
import Activity from "../models/Activity.js";
import { createActivity, updateActivity, getActivityById } from "../controllers/activityController.js";
import { createBooking } from "../controllers/bookingController.js";
import {
  normaliserFicheActivite, controleHoraireActivite, resumeFicheActivite, heureLocale, HORAIRES_DEFAUT,
} from "../utils/ficheActivite.js";
import { politiqueApplicable } from "../services/payment/modalites.js";
import { createUser, createActivityDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Loisirs (exploitant, 2026-12-12) : âge minimum, ce qui est inclus,
// point de rendez-vous, niveau et conditions obligatoires et affichés ;
// horaires du partenaire (le client ne réserve qu'un départ possible) ;
// règle d'annulation commune par défaut.

const ficheComplete = (extra = {}) => ({
  activityType: "QUAD", title: "Sortie Quad 2h dans les dunes",
  price: 500, priceUnit: "per_person", durationMinutes: 120, capacity: 4,
  images: ["https://cdn.example.test/quad.jpg"],
  ficheActivite: 2,
  ageMin: 16,
  inclus: { equipement: true, encadrement: true, assurance: true, transport: false },
  pointRendezVous: "Parking de la plage, Agadir",
  debutantAccepte: true,
  restrictions: "Déconseillé aux femmes enceintes.",
  horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" },
  ...extra,
});

const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

// Prochain jour donné (à partir d'après-demain), à HH:MM en heure UTC.
// La Côte d'Ivoire (Africa/Abidjan) est à UTC+0 toute l'année : heure locale = UTC.
const JOURS_UTC = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const prochain = (jour, hhmm) => {
  const base = new Date(Date.now() + 2 * 86400000);
  for (let i = 0; i < 7; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    if (JOURS_UTC[d.getUTCDay()] === jour) return `${d.toISOString().slice(0, 10)}T${hhmm}:00.000Z`;
  }
  return null;
};

describe("utils/ficheActivite", () => {
  it("formulaire actuel : chaque groupe manquant est signalé", () => {
    const { erreurs } = normaliserFicheActivite({}, { exiger: true });
    expect(erreurs).toHaveLength(5);
    expect(erreurs.join(" ")).toMatch(/âge minimum/);
    expect(erreurs.join(" ")).toMatch(/inclus/);
    expect(erreurs.join(" ")).toMatch(/rendez-vous/);
    expect(erreurs.join(" ")).toMatch(/débutants/);
    expect(erreurs.join(" ")).toMatch(/horaires/);
  });

  it("0 = tout âge est une réponse valable ; bornes contrôlées", () => {
    expect(normaliserFicheActivite({ ageMin: 0 }).champs.ageMin).toBe(0);
    expect(normaliserFicheActivite({ ageMin: "12" }).champs.ageMin).toBe(12);
    expect(normaliserFicheActivite({ ageMin: 120 }).erreurs).toHaveLength(1);
    expect(normaliserFicheActivite({ inclus: { equipement: "true", encadrement: false } }).champs.inclus)
      .toEqual({ equipement: true, encadrement: false, assurance: null, transport: null });
  });

  it("horaires : au moins un jour, fin après début ; ancien format sans fiche accepté", () => {
    expect(normaliserFicheActivite({ horaires: { jours: [], debut: "09:00", fin: "18:00" } }).erreurs).toHaveLength(1);
    expect(normaliserFicheActivite({ horaires: { jours: ["lun"], debut: "18:00", fin: "09:00" } }).erreurs).toHaveLength(1);
    expect(normaliserFicheActivite({ horaires: { jours: ["dim", "lun", "xx"], debut: "08:00", fin: "12:00" } }).champs.horaires)
      .toEqual({ jours: ["lun", "dim"], debut: "08:00", fin: "12:00" });
    expect(normaliserFicheActivite({ title: "x" }, { exiger: false })).toEqual({ champs: {}, erreurs: [] });
  });

  it("heure locale selon le pays : fuseau du pays (France UTC+1 en hiver, Côte d'Ivoire UTC+0), pas celui du serveur", () => {
    const instant = "2027-01-12T09:30:00.000Z"; // un mardi
    // Maroc : le décalage dépend de la version de la base des fuseaux
    // (UTC+1 jusqu'à tzdata 2026a, UTC+0 toute l'année depuis). On vérifie
    // donc que c'est bien Africa/Casablanca qui est lu, sans figer l'heure.
    const casablanca = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Casablanca", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant));
    expect(heureLocale(instant, "MA")).toEqual({ jour: "mar", hhmm: casablanca });
    expect(heureLocale(instant, "FR")).toEqual({ jour: "mar", hhmm: "10:30" });
    expect(heureLocale(instant, "CI")).toEqual({ jour: "mar", hhmm: "09:30" });
  });

  it("contrôle des horaires : jour fermé, avant l'ouverture, fin après la fermeture", () => {
    const h = { jours: ["lun", "mar"], debut: "09:00", fin: "18:00" };
    expect(controleHoraireActivite(h, { debut: "2027-01-12T10:00:00Z", dureeMinutes: 120, pays: "CI" })).toBeNull();
    expect(controleHoraireActivite(h, { debut: "2027-01-13T10:00:00Z", dureeMinutes: 60, pays: "CI" })).toMatch(/mercredi/);
    expect(controleHoraireActivite(h, { debut: "2027-01-12T08:30:00Z", dureeMinutes: 60, pays: "CI" })).toMatch(/de 09:00 à 18:00/);
    expect(controleHoraireActivite(h, { debut: "2027-01-12T17:30:00Z", dureeMinutes: 60, pays: "CI" })).toMatch(/finir avant la fermeture/);
    // Fin pile à la fermeture : possible.
    expect(controleHoraireActivite(h, { debut: "2027-01-12T16:00:00Z", dureeMinutes: 120, pays: "CI" })).toBeNull();
    // Ancienne annonce sans horaires : rien n'est contrôlé.
    expect(controleHoraireActivite(null, { debut: "2027-01-13T03:00:00Z", pays: "CI" })).toBeNull();
  });

  it("résumé « Bon à savoir », mêmes libellés partout", () => {
    const l = resumeFicheActivite({ ...ficheComplete(), horaires: HORAIRES_DEFAUT });
    expect(l).toContain("Âge minimum : 16 ans");
    expect(l).toContain("Inclus : équipement, encadrement / moniteur, assurance");
    expect(l).toContain("Non inclus : transport");
    expect(l).toContain("Débutants acceptés");
    expect(l).toContain("Conditions : Déconseillé aux femmes enceintes.");
    expect(l).toContain("Rendez-vous : Parking de la plage, Agadir");
    expect(l).toContain("Horaires : tous les jours, de 09:00 à 18:00");
    expect(resumeFicheActivite({ ageMin: 0 })).toEqual(["Tout âge"]);
  });

  it("langues parlées (optionnel, 22/12/2026) : codes connus, ordre fixe, sans doublon ; ligne du résumé", () => {
    expect(normaliserFicheActivite({ langues: ["EN", "fr", "xx", "fr", " ar "] }).champs.langues).toEqual(["fr", "ar", "en"]);
    expect(normaliserFicheActivite({ langues: "fr" }).champs.langues).toEqual([]);
    expect(normaliserFicheActivite({}, { exiger: true }).champs.langues).toBeUndefined();
    expect(resumeFicheActivite({ langues: ["fr", "zgh", "en"] })).toEqual(["Langues parlées : français, amazigh, anglais"]);
    expect(resumeFicheActivite({ langues: [] })).toEqual([]);
  });

  it("règle d'annulation commune des loisirs par défaut, météo comprise", () => {
    const pol = politiqueApplicable("activite", null, {});
    expect(pol.code).toBe("commune_activite");
    expect(pol.libelle).toMatch(/météo/);
    expect(pol.indisponibilite).toBe(100);
    expect(pol.client[0]).toEqual({ heuresAvantDebutMin: 48, remboursementPct: 100 });
  });
});

describe("Publication et fiche publique d'une activité", () => {
  it("formulaire actuel : la fiche complète est enregistrée", async () => {
    const founder = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
    const { req, res } = mockReqRes({ user: founder, body: ficheComplete({ langues: ["en", "fr", "xx"] }) });
    await createActivity(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    const saved = await Activity.findById(res.body.activity._id).lean();
    expect(saved.langues).toEqual(["fr", "en"]);
    const lecture = mockReqRes({ params: { id: saved._id.toString() } });
    await getActivityById(lecture.req, lecture.res);
    expect(lecture.res.body.bonASavoir).toContain("Langues parlées : français, anglais");
    expect(saved.ageMin).toBe(16);
    expect(saved.inclus).toEqual({ equipement: true, encadrement: true, assurance: true, transport: false });
    expect(saved.pointRendezVous).toBe("Parking de la plage, Agadir");
    expect(saved.debutantAccepte).toBe(true);
    expect(saved.horaires).toEqual({ jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" });
  });

  it("formulaire actuel incomplet : refus 400 FICHE_ACTIVITE_INCOMPLETE avec la liste", async () => {
    const founder = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
    const { req, res } = mockReqRes({ user: founder, body: ficheComplete({ pointRendezVous: "", inclus: undefined }) });
    await createActivity(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_ACTIVITE_INCOMPLETE");
    expect(res.body.erreurs).toHaveLength(2);
  });

  it("ancien format (application installée) : publie toujours", async () => {
    const founder = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
    const body = { activityType: "QUAD", title: "Quad", price: 50, images: ["https://cdn.example.test/q.jpg"] };
    const { req, res } = mockReqRes({ user: founder, body });
    await createActivity(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.body.activity.horaires).toBeNull();
  });

  it("modification d'une ancienne annonce sans la fiche : acceptée ; horaires invalides : refusés", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
    const activity = await createActivityDoc({ owner: owner._id });
    let { req, res } = mockReqRes({ user: owner, params: { id: activity._id.toString() }, body: { description: "Nouvelle description" } });
    await updateActivity(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.activity.description).toBe("Nouvelle description");

    ({ req, res } = mockReqRes({ user: owner, params: { id: activity._id.toString() }, body: { horaires: { jours: [], debut: "09:00", fin: "18:00" } } }));
    await updateActivity(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_ACTIVITE_INCOMPLETE");
  });

  it("fiche publique : Bon à savoir, horaires et règle d'annulation commune", async () => {
    const activity = await createActivityDoc({ ...ficheComplete(), ficheActivite: undefined, country: "MA" });
    const { req, res } = mockReqRes({ params: { id: activity._id.toString() } });
    await getActivityById(req, res);
    expect(res.body.activity._id.toString()).toBe(activity._id.toString());
    expect(res.body.bonASavoir).toContain("Âge minimum : 16 ans");
    expect(res.body.bonASavoirDetail).toHaveLength(res.body.bonASavoir.length);
    expect(res.body.bonASavoirDetail).toContainEqual({ c: "act.ageMin", v: { n: 16 } });
    expect(res.body.horaires.jours).toHaveLength(6);
    expect(res.body.annulation.code).toBe("commune_activite");
  });
});

describe("Réservation d'une activité : horaires du partenaire et âge minimum", () => {
  const client = () => createUser({ role: "client", emailVerified: true });
  const activiteFiche = () => createActivityDoc({
    country: "CI", durationMinutes: 120, ageMin: 16,
    horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" },
  });
  const reserver = async (activity, activite) => {
    const { req, res } = mockReqRes({
      user: await client(),
      body: { type: "activite", clientInfo, activityId: activity._id.toString(), activite },
    });
    await createBooking(req, res);
    return res;
  };

  it("dimanche (jour fermé) : refus HORS_HORAIRES", async () => {
    const res = await reserver(await activiteFiche(), { date: prochain("dim", "10:00"), participants: 1, ageConfirme: true });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("HORS_HORAIRES");
    expect(res.body.message).toMatch(/dimanche/);
  });

  it("17:00 pour une sortie de 2 h (finit après 18:00) : refus HORS_HORAIRES", async () => {
    const res = await reserver(await activiteFiche(), { date: prochain("mar", "17:00"), participants: 1, ageConfirme: true });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("HORS_HORAIRES");
  });

  it("âge minimum non confirmé : refus AGE_MIN_A_CONFIRMER", async () => {
    const res = await reserver(await activiteFiche(), { date: prochain("mar", "10:00"), participants: 1 });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("AGE_MIN_A_CONFIRMER");
  });

  it("mardi 10:00, âge confirmé : réservation créée, confirmation et règle d'annulation figées", async () => {
    const res = await reserver(await activiteFiche(), { date: prochain("mar", "10:00"), participants: 2, ageConfirme: true });
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.booking.activite.ageConfirme).toBe(true);
    expect(res.body.booking.modalitesPaiement.politiqueAnnulation.code).toBe("commune_activite");
  });

  it("ancienne annonce sans horaires ni âge : aucun contrôle ajouté", async () => {
    const res = await reserver(await createActivityDoc({ country: "CI" }), { date: prochain("dim", "03:00"), participants: 1 });
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.booking.reference).toMatch(/^VIT-ACT-/);
  });
});
