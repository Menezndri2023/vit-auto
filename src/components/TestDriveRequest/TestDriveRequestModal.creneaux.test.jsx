import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TestDriveRequestModal from "./TestDriveRequestModal.jsx";
import { I18nProvider } from "../../context/I18nContext";

// Objet stable, comme le vrai contexte : un nouvel objet à chaque rendu
// relancerait sans fin l'effet de préremplissage (dépendance `user`).
const auth = vi.hoisted(() => ({ user: { firstName: "Sara", phone: "+212600000999", country: "MA" }, isAuthenticated: true, authFetch: () => {} }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../context/CurrencyContext", () => ({ useCurrency: () => ({ countryCode: "MA" }) }));

// Créneaux d'essai du vendeur (2026-12-12) : l'acheteur ne propose qu'un
// moment possible — mêmes règles que le serveur (utils/ficheVente.js).
const creneaux = { jours: ["lun", "mar", "mer", "jeu", "ven"], debut: "09:00", fin: "17:00" };
const prochain = (indexJour) => { // 0 = lundi … 6 = dimanche
  const d = new Date(Date.now() + 2 * 86400000);
  while ((d.getUTCDay() + 6) % 7 !== indexJour) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const ouvrir = (props = {}) => render(
  <I18nProvider><MemoryRouter><TestDriveRequestModal open vehicle={{ _id: "v1", name: "Peugeot 208", ville: "Casablanca" }} {...props} /></MemoryRouter></I18nProvider>,
);

describe("Demande d'essai — créneaux du vendeur", () => {
  it("affiche les jours et heures du vendeur et retire le soir hors plage", () => {
    ouvrir({ essaiCreneaux: creneaux });
    expect(screen.getByTestId("creneaux-vendeur").textContent).toBe("Le vendeur reçoit le lundi, mardi, mercredi, jeudi, vendredi, de 09:00 à 17:00.");
    const chips = screen.getAllByRole("radio").map((b) => b.textContent);
    expect(chips).toEqual(["Matin", "Après-midi", "Autre"]);
  });
  it("un dimanche est refusé et l'envoi bloqué ; un mardi est accepté", () => {
    const { container } = ouvrir({ essaiCreneaux: creneaux });
    fireEvent.click(screen.getByRole("checkbox", { name: /J'accepte d'être contacté/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Matin" }));
    const date = container.querySelector('input[type="date"]');
    fireEvent.change(date, { target: { value: prochain(6) } });
    expect(screen.getByRole("alert").textContent).toMatch(/ne reçoit pas le dimanche/);
    expect(screen.getByRole("button", { name: /Envoyer ma demande d'essai/ }).disabled).toBe(true);
    fireEvent.change(date, { target: { value: prochain(1) } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Envoyer ma demande d'essai/ }).disabled).toBe(false);
  });
  it("annonce sans créneaux (ancienne) : comportement d'avant, quatre choix", () => {
    ouvrir();
    expect(screen.queryByTestId("creneaux-vendeur")).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });
});
