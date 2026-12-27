import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import ActivityBooking from "./ActivityBooking";
import IEListings from "./IEListings";
import { libelleHoraires, controleHoraireActivite } from "../utils/horairesActivite";
import { dictionnaire } from "../i18n/dictionnaire";

// 26/12/2026 : la réservation d'une activité était entièrement en français,
// même pour un visiteur qui parcourait le site en arabe ; la page des
// annonces import-export gardait « ANNONCES IMPORT / EXPORT », « Prix
// croissant », « Voir → »… et inversait « Précédent » / « Suivant » en arabe.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

const ACT = {
  _id: "6b1096040000000000000a02", title: "Sortie quad 2 h", activityType: "QUAD", status: "approved",
  price: 400, priceUnit: "per_person", prixDevise: "MAD", currency: "MAD", country: "MA", ville: "Agadir",
  durationMinutes: 120, capacity: 6, ageMin: 16, images: ["https://ik.imagekit.io/x/a.jpg"],
};

describe("Réservation d'activité et annonces import-export — traduites", () => {
  it("arabe : étapes, champs, boutons et récapitulatif de la réservation d'activité", async () => {
    choisirLangue("ar");
    const client = utilisateurTest("client", { kycStatus: "VERIFIE", firstName: "Salma", lastName: "Bennani", email: "salma@example.test", phone: "+212600000000" });
    connecter(client);
    simulerApi({ user: client, routes: {
      [`/api/activities/${ACT._id}`]: { activity: ACT, bonASavoir: [], horaires: { jours: ["sam", "dim"], debut: "09:00", fin: "18:00" }, annulation: null },
      "occupied-slots": { slots: [] },
    } });
    const { container } = renderPage(<ActivityBooking />, { route: `/ar/activity-booking/${ACT._id}`, path: "/ar/activity-booking/:id" });

    expect(await screen.findByText("التاريخ والوقت والمشاركون")).toBeTruthy();
    expect(screen.getByText("صور التجربة")).toBeTruthy();
    expect(container.textContent).toMatch(/حتى 6 أشخاص/);
    expect(container.textContent).toMatch(/السبت، الأحد/);
    expect(container.textContent).toMatch(/دراجة رباعية/);
    expect(container.textContent).not.toMatch(/Date, heure et participants|Photos de l|jusqu'à|Nombre de participants|Total estimé|samedi|Quad\b/);

    fireEvent.change(document.querySelector("input[type=date]"), { target: { value: "2030-06-15" } });
    fireEvent.change(document.querySelector("input[type=time]"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(screen.getByText("معلوماتك")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Vos informations|Mode de paiement|Voir le récapitulatif/);
  });

  it("horaires : traduits quand la page fournit sa traduction, français sinon", () => {
    const ar = dictionnaire("ar");
    const t = (cle, vars = {}) => String(ar[cle] ?? cle).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
    const h = { jours: ["sam", "dim"], debut: "09:00", fin: "18:00" };
    expect(libelleHoraires(h, t)).toBe("السبت، الأحد، من 09:00 إلى 18:00");
    expect(libelleHoraires(h)).toBe("samedi, dimanche, de 09:00 à 18:00");
    // Un mardi à 10 h, heure du Maroc : jour fermé.
    const msg = controleHoraireActivite(h, { debut: "2030-06-11T10:00:00Z", pays: "MA" }, t);
    expect(msg).toMatch(/لا يستقبل الشريك يوم الثلاثاء/);
  });

  it("arabe : page des annonces import-export, et « Précédent » ≠ « Suivant »", async () => {
    choisirLangue("ar");
    simulerApi({ routes: { "/api/import-export/listings": { listings: [], total: 0 } } });
    const { container } = renderPage(<IEListings />, { route: "/ar/import-export/listings" });
    expect(await screen.findByText("إعلانات الاستيراد / التصدير", { exact: false })).toBeTruthy();
    expect(screen.getByRole("option", { name: "السعر تصاعديًا" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/ANNONCES IMPORT|Prix croissant|Retour Import|Devenir exportateur/);
    const ar = dictionnaire("ar");
    expect(ar["iel.previous"]).toMatch(/السابق/);
    expect(ar["iel.next"]).toMatch(/التالي/);
  });
});
