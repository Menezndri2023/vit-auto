import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import BookingSuccess from "./BookingSuccess";

// Confirmation de réservation traduite (28/12/2026) : bandeau, prochaines
// étapes, récapitulatif de commande et actions suivent la langue choisie ; en
// français, les textes restent mot pour mot ceux d'avant.
const PIECE = {
  type: "piece", status: "pending", reference: "VA-77", firstName: "Salma", lastName: "Bennani",
  serverBookingId: "6ab000000000000000000077", devise: "MAD", montantTotal: 450,
  piece: { quantity: 2, unitPrice: 200, currency: "MAD", saleMode: "direct", delivery: { fee: 50, address: "12 rue Atlas", ville: "Casablanca", country: "MA", daysMin: 2, daysMax: 4 } },
};

function monter(lang, booking = PIECE) {
  localStorage.setItem("vit_lang", lang);
  simulerApi({});
  renderPage(<BookingSuccess />, { route: { pathname: "/booking-success", state: { booking } }, path: "/booking-success" });
}

afterEach(() => localStorage.clear());

describe("Confirmation de réservation — langues", () => {
  it("en arabe : bandeau, étapes, commande et actions traduits", async () => {
    monter("ar");
    expect(await screen.findByText("تم تسجيل الطلب!")).toBeTruthy();
    expect(screen.getByText("ما الذي يحدث الآن")).toBeTruthy();
    const li = (txt) => screen.getByText((_, el) => el?.tagName === "LI" && el.textContent === txt);
    expect(li("أمام البائع ساعتان لتأكيد طلبك.")).toBeTruthy();
    expect(screen.getByText("الطلب")).toBeTruthy();
    expect(screen.getByText("عنوان التوصيل")).toBeTruthy();
    expect(screen.getByText("المدة المعلنة: 2–4 أيام.")).toBeTruthy();
    expect(screen.getByText("تتبّع طلبي")).toBeTruthy();
    expect(screen.queryByText(/Commande enregistrée|Ce qui se passe|Suivre ma demande/)).toBeNull();
  });

  it("en arabe : page sans réservation traduite", async () => {
    monter("ar", null);
    expect(await screen.findByText("لم يتم العثور على أي حجز")).toBeTruthy();
    expect(screen.getByText("تصفّح الكتالوج")).toBeTruthy();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(await screen.findByText("Commande enregistrée !")).toBeTruthy();
    expect(screen.getByText("Ce qui se passe maintenant")).toBeTruthy();
    expect(screen.getByText("Délai annoncé : 2–4 jours.")).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "LI" && el.textContent === "Le vendeur dispose de 2 heures pour confirmer votre commande.")).toBeTruthy();
    expect(screen.getByText("Suivre ma demande")).toBeTruthy();
    expect(screen.getByText("Voir d'autres pièces")).toBeTruthy();
  });
});
