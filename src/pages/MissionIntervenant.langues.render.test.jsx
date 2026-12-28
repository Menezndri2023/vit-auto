import { describe, it, expect, vi, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

// Page de mission de l'intervenant sans compte, dans la langue de l'interface
// (traductions du 28/12/2026). Les étapes et l'action suivante viennent du
// serveur et restent telles quelles.
vi.mock("../utils/geo", async (orig) => ({ ...(await orig()), getCurrentPosition: vi.fn() }));
import MissionIntervenant from "./MissionIntervenant";
import { messageErreurPosition, motifErreurPosition } from "../utils/geo";

const JETON = "b".repeat(43);
const ouvrir = (vue, lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: vue } });
  return renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
};

const chauffeur = {
  reference: "VIT-CHAUFF-2026-000042", statut: "confirmed", annulee: false, terminee: false,
  etapes: [{ cle: "demandee", libelle: "Nouvelle demande", faite: true, courante: false }],
  chauffeur: "Karim Benali", vehicule: "Dacia Lodgy", client: "Salma I.",
  date: "2027-01-10T09:00:00.000Z", duree: { unite: "heure", quantite: null, heures: 4 },
  lieuDepart: "Gare Rabat-Agdal", lieuDepartPosition: null, destination: "Aéroport Rabat-Salé",
  passagers: 2, bagages: 3, numeroVol: "AT205", notes: null,
  action: { statut: "preparing", libelle: "Je pars chercher le client", disponibleA: null },
  enRoute: false, partageActif: false,
};

const dossier = {
  type: "dossier", reference: "VIT-IE-2026-000011", intervenant: "Youssef", vehicule: "Toyota Hilux", annee: 2021, vin: "JTEBU3FJ00K123456",
  destination: { ville: "Abidjan", pays: "Côte d'Ivoire" }, acheteur: "Koffi A.",
  incoterm: { regle: "CIF", lieu: "Abidjan", convenu: true },
  documents: [{ cle: "facture", libelle: "Facture commerciale", statut: "fourni" }, { cle: "inspection", libelle: "Certificat d'inspection", statut: "en_attente" }],
  actions: { expedier: true, inspectionRequise: false, suivi: false },
  etapes: [{ cle: "documents", libelle: "Documents réunis", faite: false, courante: true }],
};

describe("Mission de l'intervenant — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("mission chauffeur en arabe : textes traduits, étapes et action du serveur inchangées", async () => {
    const erreurs = surveillerErreurs();
    ouvrir(chauffeur, "ar");
    expect(await screen.findByText("مرحبًا Karim", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("المهمة VIT-CHAUFF-2026-000042")).toBeTruthy();
    expect(screen.getByText("4 س")).toBeTruthy();
    expect(screen.getByText("· العميل: Salma I.")).toBeTruthy();
    expect(screen.getByText(/2 راكب/)).toBeTruthy();
    expect(screen.getByText(/الرحلة AT205/)).toBeTruthy();
    expect(screen.getByText("المراحل")).toBeTruthy();
    expect(screen.getByRole("link", { name: /الطريق إلى العميل/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Je pars chercher le client/ })).toBeTruthy();
    expect(screen.getByText(/Nouvelle demande/)).toBeTruthy();
    expect(screen.queryByText(/passager\(s\)|Itinéraire|Étapes/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("dossier d'export en arabe : statuts des documents, modes de transport et Incoterm traduits", async () => {
    ouvrir(dossier, "ar");
    expect(await screen.findByText("مرحبًا Youssef", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("ملف التصدير VIT-IE-2026-000011")).toBeTruthy();
    expect(screen.getByText(/Facture commerciale — مُرفَق/)).toBeTruthy();
    expect(screen.getByText(/Certificat d'inspection — للإرفاق/)).toBeTruthy();
    expect(screen.getByText("Incoterm: CIF Abidjan (متفق عليه مع المشتري)")).toBeTruthy();
    expect(screen.getByRole("option", { name: "بحري" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /تم شحن المركبة/ })).toBeTruthy();
    expect(screen.queryByText(/Joint|Déclarer|Transporteur/)).toBeNull();
  });

  it("essai et séance en arabe : résultats de l'essai, durée et arrivées traduits", async () => {
    const essai = {
      type: "essai", reference: "VIT-ESS-1", intervenant: "Nadia", vehicule: "Peugeot 208", annee: 2023, client: "Omar B.", financement: true,
      rendezVous: { date: "2027-01-12T00:00:00.000Z", heure: "10:30", confirme: true, lieu: "Showroom Maârif" }, rapport: { possible: true }, dernierRapport: null,
    };
    const { unmount } = ouvrir(essai, "ar");
    expect(await screen.findByText("التجربة VIT-ESS-1", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByLabelText("تأجيل التجربة")).toBeTruthy();
    expect(screen.getByText("العميل: Omar B. · يرغب في تمويل")).toBeTruthy();
    expect(screen.getByRole("button", { name: /إرسال التقرير/ })).toBeTruthy();
    unmount();

    const seance = {
      type: "seance", intervenant: "Ali", activite: "Quad Agafay", date: "2027-01-15T09:00:00.000Z", dateFin: "2027-01-15T10:30:00.000Z", dureeMinutes: 90,
      rendezVous: "Agafay", personnesPresentes: 1, totalPersonnes: 3,
      participants: [{ reference: "R1", client: "Sara K.", personnes: 1, present: true, presenteLe: "2027-01-15T08:55:00.000Z" }, { reference: "R2", client: "Hamza T.", personnes: 2, present: false, billet: true }],
    };
    ouvrir(seance, "ar");
    expect(await screen.findByText("مرحبًا Ali", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("المدة: 1 س 30 د")).toBeTruthy();
    expect(screen.getByText("وصل 1 / 3 شخص")).toBeTruthy();
    expect(screen.getByText("تذكرة للمسح")).toBeTruthy();
    expect(screen.getByText("1 حجز في انتظار الوصول.")).toBeTruthy();
  });

  it("en français : textes identiques à ceux d'avant la traduction", async () => {
    ouvrir(chauffeur);
    expect(await screen.findByText("Bonjour Karim", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Mission VIT-CHAUFF-2026-000042")).toBeTruthy();
    expect(screen.getByText("4 h")).toBeTruthy();
    expect(screen.getByText("· Client : Salma I.")).toBeTruthy();
    expect(screen.getByText(/2 passager\(s\)/)).toBeTruthy();
    expect(screen.getByText(/3 bagage\(s\)/)).toBeTruthy();
    expect(screen.getByText(/Vol AT205/)).toBeTruthy();
    expect(screen.getByText("Étapes")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Itinéraire vers le client/ })).toBeTruthy();
  });

  it("geo.js : même message français, motif exposé pour la traduction", () => {
    expect(motifErreurPosition({ code: 3 })).toBe("delai");
    expect(motifErreurPosition({ code: 2 })).toBe("indisponible");
    expect(motifErreurPosition({ code: 1 })).toBe("refusWeb");
    expect(messageErreurPosition({ code: 3 })).toBe("La position met trop de temps à arriver : rapprochez-vous d'une fenêtre ou saisissez l'adresse.");
    expect(messageErreurPosition({ code: 1 })).toBe("Localisation refusée : autorisez-la pour ce site (icône à gauche de l'adresse, ou Réglages › Safari › Position), puis réessayez.");
    expect(messageErreurPosition(null)).toBe("Position indisponible : activez la localisation de l'appareil ou saisissez l'adresse.");
  });
});
