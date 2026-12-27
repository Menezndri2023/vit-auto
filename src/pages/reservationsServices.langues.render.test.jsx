import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";

// Pas de lecture GPS dans ce test (la page chauffeur la lance à l'ouverture).
vi.mock("../utils/geo", async (orig) => ({ ...(await orig()), permissionPosition: vi.fn(async () => "denied") }));
import DriverBooking from "./DriverBooking";
import PartOrder from "./PartOrder";

// 27/12/2026 : la commande d'une pièce et la réservation d'un chauffeur
// étaient entièrement en français, bouton « Signaler » compris, même pour un
// visiteur qui parcourait le site en arabe.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

const CHAUFFEUR = {
  _id: "6b109604e864b2c3ce2a2290", firstName: "Isaac", lastName: "B", status: "approved", country: "MA", ville: "Casablanca",
  tarifHeure: 150, tarif: 900, prixDevise: "MAD", currency: "MAD", langues: ["Français", "Arabe"], experience: 6,
  inclus: { carburant: true, peage: false }, options: ["siege_enfant"],
};
const PIECE = {
  _id: "6b109604e864b2c3ce2a2291", title: "Plaquettes de frein", category: "FREINAGE", condition: "neuf", status: "approved",
  price: 380, prixDevise: "MAD", currency: "MAD", country: "MA", ville: "Rabat", stock: 4, saleMode: "stock",
  shipping: { mode: "gratuit", deliveryDaysMin: 1, deliveryDaysMax: 3 }, images: [],
};

describe("Commande de pièce et réservation de chauffeur — traduites", () => {
  it("arabe : réservation d'un chauffeur (formules, champs, récapitulatif, bouton Signaler)", async () => {
    choisirLangue("ar");
    const client = utilisateurTest("client", { kycStatus: "VERIFIE", firstName: "Salma", lastName: "Bennani", email: "s@example.test", phone: "+212600000000" });
    connecter(client);
    simulerApi({ user: client, routes: { [`/api/drivers/${CHAUFFEUR._id}`]: { driver: CHAUFFEUR } } });
    const { container } = renderPage(<DriverBooking />, { route: `/ar/driver-booking/${CHAUFFEUR._id}`, path: "/ar/driver-booking/:id" });

    expect(await screen.findByText("1. مهمتك")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^بالساعة/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /إبلاغ/ })).toBeTruthy();
    expect(container.textContent).toMatch(/الفرنسية، العربية|الفرنسية, العربية/);
    expect(container.textContent).toMatch(/الوقود مشمول/);
    expect(container.textContent).toMatch(/مقعد أطفال/);
    fireEvent.click(screen.getByRole("button", { name: /^يوم كامل/ }));
    expect(screen.getByLabelText("عدد أيام")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Votre mission|Formule|À l'heure|Journée complète|Signaler|Réserver ce chauffeur|Carburant inclus|siège enfant|Français/);
  });

  it("arabe : commande d'une pièce (livraison, quantité, adresse, total)", async () => {
    choisirLangue("ar");
    const client = utilisateurTest("client", { kycStatus: "VERIFIE", firstName: "Salma", lastName: "Bennani", email: "s@example.test", phone: "+212600000000" });
    connecter(client);
    simulerApi({ user: client, routes: {
      [`/api/parts/${PIECE._id}/shipping-quote`]: { total: 380, shipping: { fee: 0 } },
      [`/api/parts/${PIECE._id}`]: { part: PIECE, bonASavoir: [], annulation: null },
    } });
    const { container } = renderPage(<PartOrder />, { route: `/ar/part/${PIECE._id}`, path: "/ar/part/:id" });

    expect(await screen.findByText("1. الكمية")).toBeTruthy();
    expect(screen.getByText("عنوان التوصيل")).toBeTruthy();
    expect(screen.getByRole("button", { name: "اطلب هذه القطعة" })).toBeTruthy();
    expect(container.textContent).toMatch(/توصيل مجاني/);
    expect(container.textContent).toMatch(/4 متوفرة/);
    expect(container.textContent).not.toMatch(/Quantité|Adresse de livraison|Livraison offerte|Commander cette pièce|en stock|Freinage|Neuf/);
  });
});
