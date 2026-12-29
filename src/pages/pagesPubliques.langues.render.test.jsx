import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import PartnerShowroomPublic from "./PartnerShowroomPublic";
import PartnerProfile from "./PartnerProfile";
import SuiviReservation from "./SuiviReservation";
import ReponseReservation from "./ReponseReservation";
import AvisInvitation from "./AvisInvitation";
import QuotePublicView from "./QuotePublicView";
import vit from "../i18n/vitrinePartenaire";
import ppr from "../i18n/profilPartenaire";
import svr from "../i18n/suiviReservationTextes";
import rrp from "../i18n/reponseReservation";
import avi from "../i18n/avisInvitation";
import qpv from "../i18n/devisPublic";

// Pages publiques ouvertes depuis un lien (vitrine et profil du partenaire,
// suivi et réponse de réservation, avis sur invitation, devis en ligne) :
// traduites dans la langue choisie (29/12/2026). Le français reste identique.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

const PARTENAIRE = "507f1f77bcf86cd799439011";
const SHOWROOM = { _id: "s1", partnerId: PARTENAIRE, companyName: "Atlas Motors", city: "Casablanca" };
const LOUEUR = { _id: PARTENAIRE, nom: "Atlas Location", logo: null, ville: "Marrakech" };
const DEVIS = {
  quoteNumber: "Q-2026-7", status: "envoye", currency: "MAD", total: 120000, incoterm: "CIF",
  lines: [{ description: "Toyota Hilux", category: "douane", qty: 1, unitPrice: 120000, included: true }],
};
const RESERVATION = "6b1096040000000000000b01";
const BOOKING = {
  _id: RESERVATION, type: "location", reference: "VIT-LOC-2026-000042", devise: "MAD", montantTotal: 1350, status: "confirmed",
  location: { startDate: "2030-06-12T00:00:00.000Z", endDate: "2030-06-15T00:00:00.000Z", days: 3 },
  vehicle: { _id: "v1", title: "Dacia Duster", contactNom: "HO RENT", contactTel: "+212600000001" },
};
const A_TRAITER = {
  etat: "a_traiter", reference: "VIT-LOC-1", titre: "Dacia Duster", client: "Salma B.", detail: "",
  expireLe: new Date(Date.now() + 90 * 60000).toISOString(), motifs: [{ code: "autre", libelle: "Autre raison" }],
};

function vitrine() {
  simulerApi({ routes: { "/api/pms/showrooms/s1": SHOWROOM, "/api/vehicles?owner=": { vehicles: [] } } });
  renderPage(<PartnerShowroomPublic />, { route: "/showroom/s1", path: "/showroom/:id" });
}
function profil() {
  simulerApi({ routes: { [`/api/users/${PARTENAIRE}/public`]: { _id: PARTENAIRE, firstName: "Karim", lastName: "B" }, "/api/vehicles?owner=": { vehicles: [] } } });
  renderPage(<PartnerProfile />, { route: `/partner/${PARTENAIRE}`, path: "/partner/:id" });
}
function suivi() {
  const client = utilisateurTest("client", { firstName: "Salma" });
  connecter(client);
  simulerApi({ user: client, routes: { [`/api/bookings/${RESERVATION}/detail`]: { booking: BOOKING } } });
  renderPage(<SuiviReservation />, { route: `/suivi/${RESERVATION}`, path: "/suivi/:id" });
}
function reponse() {
  simulerApi({ routes: { "/api/bookings/reponse-email": A_TRAITER } });
  renderPage(<ReponseReservation />, { route: "/reponse-reservation?j=JETON&choix=accepter", path: "/reponse-reservation" });
}
function avis() {
  simulerApi({ routes: { "/api/reviews/invitations/abc": { loueur: LOUEUR, statut: "en_attente" } } });
  renderPage(<AvisInvitation />, { route: "/avis/abc", path: "/avis/:jeton" });
}
function devis() {
  simulerApi({ routes: { "/api/pms/quotes/public/tok": DEVIS } });
  renderPage(<QuotePublicView />, { route: "/quote/tok", path: "/quote/:token" });
}

describe("Pages publiques ouvertes depuis un lien — en arabe", () => {
  it("vitrine du partenaire", async () => {
    choisirLangue("ar");
    vitrine();
    expect(await screen.findByText(vit["vit.aucunVehicule"].ar)).toBeTruthy();
    expect(screen.getByText(vit["vit.retour"].ar)).toBeTruthy();
    expect(screen.queryByText("Aucun véhicule disponible pour le moment.")).toBeNull();
  });

  it("profil du partenaire", async () => {
    choisirLangue("ar");
    profil();
    expect(await screen.findByText(ppr["ppr.aucune"].ar)).toBeTruthy();
    expect(screen.getByText(ppr["ppr.catalogueGeneral"].ar)).toBeTruthy();
  });

  it("suivi de réservation", async () => {
    choisirLangue("ar");
    suivi();
    expect(await screen.findByText(svr["svr.t.acceptee"].ar)).toBeTruthy();
    expect(screen.getByText(svr["svr.e3.location"].ar)).toBeTruthy();
    expect(screen.queryByText("Demande acceptée")).toBeNull();
  });

  it("réponse à une réservation : délai dans la langue", async () => {
    choisirLangue("ar");
    reponse();
    expect(await screen.findByTestId("resume-demande")).toHaveTextContent("Dacia Duster");
    expect(screen.getByText(new RegExp(rrp["rrp.expireDans"].ar.replace("{duree}", "")))).toBeTruthy();
    expect(screen.queryByText(/Expire dans/)).toBeNull();
  });

  it("avis sur invitation", async () => {
    choisirLangue("ar");
    avis();
    expect(await screen.findByText(avi["avi.titre"].ar.replace("{nom}", "Atlas Location"))).toBeTruthy();
    expect(screen.getByText(avi["avi.seConnecter"].ar)).toBeTruthy();
  });

  it("devis en ligne : rubrique traduite, montant inchangé", async () => {
    choisirLangue("ar");
    devis();
    expect(await screen.findByText(qpv["qpv.detail"].ar)).toBeTruthy();
    expect(screen.getByText(`[${qpv["qpv.cat.douane"].ar}]`)).toBeTruthy();
    expect(screen.getByText(qpv["qpv.accepter"].ar)).toBeTruthy();
    expect(screen.getAllByText(/MAD/).length).toBeGreaterThan(0);
  });
});

describe("Pages publiques ouvertes depuis un lien — en français, textes identiques", () => {
  it("vitrine, profil, avis et devis", async () => {
    vitrine();
    expect(await screen.findByText("Aucun véhicule disponible pour le moment.")).toBeTruthy();
  });
  it("profil", async () => {
    profil();
    expect(await screen.findByText("Aucune annonce disponible pour ce partenaire.")).toBeTruthy();
  });
  it("avis", async () => {
    avis();
    expect(await screen.findByText("Votre avis sur Atlas Location")).toBeTruthy();
    expect(screen.getByText(/Atlas Location \(Marrakech\) vous invite à partager votre expérience de location\./)).toBeTruthy();
  });
  it("devis", async () => {
    devis();
    expect(await screen.findByText("[Douane]")).toBeTruthy();
    expect(screen.getByText(/valable jusqu'au/)).toBeTruthy();
    expect(screen.getByText("Accepter ce devis")).toBeTruthy();
  });
});
