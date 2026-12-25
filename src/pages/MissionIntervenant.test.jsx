import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

// Lien de mission du chauffeur salarié (lot « Intervenants », 24/12/2026) :
// sans compte, la page montre la course, l'étape suivante et l'itinéraire.
vi.mock("../utils/geo", async (orig) => ({ ...(await orig()), getCurrentPosition: vi.fn() }));
import MissionIntervenant from "./MissionIntervenant";

const JETON = "a".repeat(43);
const mission = {
  reference: "VIT-CHAUFF-2026-000042", statut: "confirmed", annulee: false, terminee: false,
  etapes: [
    { cle: "demandee", libelle: "Nouvelle demande", faite: true, courante: false },
    { cle: "acceptee", libelle: "Mission acceptée", faite: false, courante: true },
    { cle: "en_route", libelle: "En route vers le client", faite: false, courante: false },
  ],
  chauffeur: "Karim Benali", vehicule: "Dacia Lodgy", client: "Salma I.",
  date: "2027-01-10T09:00:00.000Z", duree: { unite: "heure", quantite: null, heures: 4 },
  lieuDepart: "Gare Rabat-Agdal", lieuDepartPosition: null, destination: "Aéroport Rabat-Salé",
  passagers: 2, bagages: 3, numeroVol: "AT205", notes: null,
  action: { statut: "preparing", libelle: "Je pars chercher le client", disponibleA: null },
  enRoute: false, partageActif: false,
};

describe("Lien de mission — chauffeur sans compte", () => {
  it("montre la course et envoie l'étape suivante au serveur", async () => {
    const erreurs = surveillerErreurs();
    const { fetchSimule } = simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: mission } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Karim", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Gare Rabat-Agdal → Aéroport Rabat-Salé/)).toBeTruthy();
    expect(screen.getByText(/Vol AT205/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Itinéraire vers le client/ }).getAttribute("href")).toContain(encodeURIComponent("Gare Rabat-Agdal"));

    fireEvent.click(screen.getByRole("button", { name: /Je pars chercher le client/ }));
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/etape`) && o?.method === "POST");
      expect(envoi).toBeTruthy();
      expect(JSON.parse(envoi[1].body)).toEqual({ statut: "preparing" });
    });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("lien expiré : le dit clairement, sans formulaire", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ message: "Lien de mission invalide ou expiré." }) }));
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Lien de mission invalide ou expiré.", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Demandez un nouveau lien/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("location à l'agence : remise contre le code du client, bouton bloqué tant que le code est incomplet", async () => {
    const erreurs = surveillerErreurs();
    const vue = {
      type: "location", mode: "agence", reference: "VIT-LOC-2026-000007", statut: "ready", annulee: false, terminee: false, intervenant: "Mehdi",
      etapes: [{ cle: "confirmed", libelle: "Réservation acceptée", faite: true, courante: false }, { cle: "ready", libelle: "Véhicule prêt à l'agence", faite: false, courante: true }],
      vehicule: "Dacia Duster 2022", client: "Salma I.", date: "2027-01-10T09:00:00.000Z", dateFin: "2027-01-13T09:00:00.000Z",
      lieu: "Agence Guéliz, Marrakech", lieuPosition: null, lieuRetour: null, action: null,
      remise: { codeExige: true, etatDesLieux: false }, retour: null, remiseConfirmee: false,
      etatDesLieux: { depart: false, retour: false, outil: false }, enRoute: false, partageActif: false,
    };
    const { fetchSimule } = simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: vue } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Mehdi", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Dacia Duster 2022")).toBeTruthy();
    expect(screen.getByText("Agence Guéliz, Marrakech")).toBeTruthy();
    const bouton = screen.getByRole("button", { name: /Remettre le véhicule/ });
    fireEvent.change(screen.getByLabelText("Code de remise du client"), { target: { value: "12a3" } });
    expect(bouton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Code de remise du client"), { target: { value: "123456" } });
    expect(bouton.disabled).toBe(false);
    fireEvent.click(bouton);
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/remise`) && o?.method === "POST");
      expect(envoi).toBeTruthy();
      expect(JSON.parse(envoi[1].body)).toEqual({ code: "123456" });
    });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});

describe("Lien de séance — guide sans compte (lot Loisirs)", () => {
  const seance = {
    type: "seance", intervenant: "Nadia", activite: "Plongée découverte",
    date: "2027-01-10T09:00:00.000Z", dateFin: "2027-01-10T10:30:00.000Z", dureeMinutes: 90,
    rendezVous: "Port de plaisance, ponton B",
    participants: [
      { reference: "R1", client: "Salma I.", personnes: 2, billet: true, present: true, presenteLe: "2027-01-10T08:50:00.000Z" },
      { reference: "R2", client: "Yanis B.", personnes: 3, billet: true, present: false, presenteLe: null },
    ],
    totalPersonnes: 5, personnesPresentes: 2,
  };

  it("montre le rendez-vous et les participants, et garde la séance pour le scan des billets", async () => {
    localStorage.clear();
    const erreurs = surveillerErreurs();
    simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: seance } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Nadia", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Rendez-vous : Port de plaisance, ponton B/)).toBeTruthy();
    expect(screen.getByText(/Durée : 1 h 30 min/)).toBeTruthy();
    expect(screen.getByText(/2 \/ 5 personne\(s\) arrivée\(s\)/)).toBeTruthy();
    expect(screen.getByText(/Yanis B\. · 3 pers\./)).toBeTruthy();
    expect(screen.getByText("Billet à scanner")).toBeTruthy();
    await waitFor(() => expect(JSON.parse(localStorage.getItem("vitauto:seance-guide") || "{}").jeton).toBe(JETON));
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});

describe("Lien du commercial — essai d'un véhicule en vente (lot Vendeur)", () => {
  const essai = {
    type: "essai", reference: "VIT-LEAD-2026-000010", intervenant: "Yassine", statut: "TEST_DRIVE_SCHEDULED",
    vehicule: "Peugeot 3008 GT", annee: 2022, client: "Salma I.", financement: true,
    rendezVous: { date: "2027-01-10T10:00:00.000Z", heure: "10:00", lieu: "Showroom Agdal", instructions: "Apporter le permis", confirme: true },
    rapport: { possible: true, disponibleA: null }, dernierRapport: null,
  };

  it("montre le rendez-vous sans coordonnées et envoie le compte rendu", async () => {
    const erreurs = surveillerErreurs();
    const { fetchSimule } = simulerApi({ routes: {
      // Le plus précis d'abord : simulerApi retient le premier motif contenu dans l'adresse.
      [`/api/bookings/mission/${JETON}/rapport`]: { ok: true, libelle: "Essai réalisé — négociation en cours" },
      [`/api/bookings/mission/${JETON}`]: essai,
    } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Yassine", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Peugeot 3008 GT \(2022\)/)).toBeTruthy();
    expect(screen.getByText(/à 10:00/)).toBeTruthy();
    expect(screen.getByText(/Client : Salma I\. · souhaite un financement/)).toBeTruthy();
    const bouton = screen.getByRole("button", { name: /Envoyer le compte rendu/ });
    expect(bouton.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/négociation en cours/));
    fireEvent.change(screen.getByLabelText(/Remarque pour votre responsable/), { target: { value: "Reprise de sa Clio" } });
    fireEvent.click(bouton);
    expect(await screen.findByText(/Compte rendu envoyé : Essai réalisé — négociation en cours/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/rapport`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toMatchObject({ resultat: "negociation", note: "Reprise de sa Clio" });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("avant l'essai : seul le report peut partir", async () => {
    simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: { ...essai, rapport: { possible: true, disponibleA: "2027-01-10T09:30:00.000Z" } } } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    fireEvent.click(await screen.findByLabelText(/client intéressé/, {}, { timeout: 4000 }));
    expect(screen.getByRole("button", { name: /Envoyer le compte rendu/ }).disabled).toBe(true);
    expect(screen.getByText(/Le compte rendu s'envoie à partir du/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Essai reporté/));
    fireEvent.change(screen.getByLabelText("Nouvelle date"), { target: { value: "2027-01-12" } });
    expect(screen.getByRole("button", { name: /Envoyer le compte rendu/ }).disabled).toBe(false);
  });
});

describe("Lien du livreur — commande de pièces (lot Pièces)", () => {
  const base = {
    type: "piece", reference: "VIT-PIECE-2026-000003", annulee: false, terminee: false, remise: false, intervenant: "Karim",
    etapes: [
      { cle: "confirmed", libelle: "Commande acceptée", faite: true, courante: false },
      { cle: "preparing", libelle: "En préparation", faite: false, courante: true },
      { cle: "in_progress", libelle: "En route vers le client", faite: false, courante: false },
      { cle: "waiting_client_validation", libelle: "Commande remise", faite: false, courante: false },
    ],
    piece: "Plaquettes avant", marque: "Bosch", referencePiece: "0986", quantite: 2, client: "Salma I.",
    adresse: "12 rue Ibn Sina, Rabat", adressePosition: { lat: 34, lng: -6.83 }, instructions: "Sonner deux fois",
    enRoute: false, partageActif: false,
  };

  it("en préparation : montre la pièce et l'adresse, envoie l'étape « Je pars livrer »", async () => {
    const erreurs = surveillerErreurs();
    const vue = { ...base, statut: "preparing", action: { statut: "in_progress", libelle: "Je pars livrer", disponibleA: null }, remiseAttendue: false };
    const { fetchSimule } = simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: vue } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Karim", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("2 × Plaquettes avant")).toBeTruthy();
    expect(screen.getByText("Bosch · Réf. 0986")).toBeTruthy();
    expect(screen.getByText(/Instructions du client : Sonner deux fois/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Itinéraire vers le client/ }).getAttribute("href")).toContain(encodeURIComponent("34,-6.83"));
    expect(screen.queryByLabelText("Code de remise du client")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Je pars livrer/ }));
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/etape`) && o?.method === "POST");
      expect(envoi).toBeTruthy();
      expect(JSON.parse(envoi[1].body)).toEqual({ statut: "in_progress" });
    });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en route : remise contre le code du client, bouton bloqué tant que le code est incomplet", async () => {
    const erreurs = surveillerErreurs();
    const vue = { ...base, statut: "in_progress", action: null, remiseAttendue: true };
    const { fetchSimule } = simulerApi({ routes: { [`/mission/${JETON}/remise`]: { ok: true }, [`/api/bookings/mission/${JETON}`]: vue } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    const bouton = await screen.findByRole("button", { name: /Commande remise/ }, { timeout: 4000 });
    fireEvent.change(screen.getByLabelText("Code de remise du client"), { target: { value: "12" } });
    expect(bouton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Code de remise du client"), { target: { value: "654321" } });
    expect(bouton.disabled).toBe(false);
    fireEvent.click(bouton);
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/remise`) && o?.method === "POST");
      expect(envoi).toBeTruthy();
      expect(JSON.parse(envoi[1].body)).toEqual({ code: "654321" });
    });
    expect(await screen.findByText(/Commande remise : c'est enregistré/)).toBeTruthy();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});

describe("Lien de mission — responsable d'un dossier d'export", () => {
  const dossier = {
    type: "dossier", reference: "IE-A1B2C3", intervenant: "Yassine", statut: "preparing", statutLibelle: "Préparation export",
    etapes: [{ cle: "preparing", libelle: "Préparation export", faite: false, courante: true }, { cle: "shipped", libelle: "Expédié", faite: false, courante: false }],
    vehicule: "Toyota Land Cruiser V8", annee: 2022, vin: "JTMHV05J604123456", acheteur: "Moussa T.",
    destination: { pays: "CI", ville: "Abidjan" }, incoterm: { regle: "CIF", lieu: "Port d'Abidjan", convenu: true },
    documents: [
      { cle: "commercialInvoice", libelle: "Facture commerciale", statut: "fourni" },
      { cle: "inspectionDocs", libelle: "Documents d'inspection", statut: "en_attente" },
    ],
    transport: {}, actions: { documents: true, expedier: true, inspectionRequise: true, suivi: false },
  };

  it("montre le dossier sans contact ; l'expédition attend l'inspection", async () => {
    const erreurs = surveillerErreurs();
    simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: dossier } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Yassine", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/VIN : JTMHV05J604123456/)).toBeTruthy();
    expect(screen.getByText(/Destination : Abidjan, CI/)).toBeTruthy();
    expect(screen.getByText(/Incoterm : CIF Port d'Abidjan \(convenu avec l'acheteur\)/)).toBeTruthy();
    expect(screen.getByText(/Facture commerciale — Joint/)).toBeTruthy();
    expect(screen.getByText(/Joignez d'abord les documents d'inspection/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Transporteur ou compagnie/), { target: { value: "CMA CGM" } });
    expect(screen.getByRole("button", { name: /Véhicule expédié/ }).disabled).toBe(true);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("expédition déclarée avec le transporteur, puis mise à jour du transport", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      [`/api/bookings/mission/${JETON}/expedition`]: { ok: true, statut: "shipped" },
      [`/api/bookings/mission/${JETON}`]: { ...dossier, actions: { ...dossier.actions, inspectionRequise: false } },
    } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    fireEvent.change(await screen.findByLabelText(/Transporteur ou compagnie/, {}, { timeout: 4000 }), { target: { value: "CMA CGM" } });
    fireEvent.change(screen.getByLabelText(/N° de suivi/), { target: { value: "BL-778" } });
    fireEvent.click(screen.getByRole("button", { name: /Véhicule expédié/ }));
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/expedition`) && o?.method === "POST");
      expect(JSON.parse(envoi[1].body)).toMatchObject({ transporteur: "CMA CGM", suivi: "BL-778", type: "maritime" });
    });
    expect(await screen.findByText(/Expédition déclarée : l'acheteur est prévenu/)).toBeTruthy();
  });
});

