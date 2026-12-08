import { describe, it, expect } from "vitest";

const { pageVilleLocation, donneesVilleLocation } = await import("../controllers/pageVilleController.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");
const { default: User } = await import("../models/User.js");

// Pages ville lisibles sans JavaScript (audit commercial du 2026-12-06, 1.1) :
// servies aux seuls robots qui n'exécutent pas l'application, avec les vraies
// annonces de la ville.
const appel = async (ville) => { const m = mockReqRes({ params: { ville } }); await pageVilleLocation(m.req, m.res); return m.res; };
const location = (extra) => createVehicleDoc({ type: "location", status: "approved", country: "MA", prixDevise: "MAD", ...extra });

describe("Page ville pour les robots", () => {
  it("annonces réelles, prix en dirhams fixés par le loueur, caution et FAQ calculées", async () => {
    const loueur = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: loueur._id }, { "business.companyName": "Atlas Cars" });
    await location({ owner: loueur._id, ville: "Marrakech", title: "Dacia Logan <b>", marque: "Dacia", pricePerDay: 250, caution: 3000, transmission: "Manuelle" });
    await location({ owner: loueur._id, ville: "marrakech", title: "Hyundai Tucson", marque: "Hyundai", pricePerDay: 600, caution: 0, transmission: "Automatique", instantBook: true });
    await location({ owner: loueur._id, ville: "Marrakech", title: "Kia Picanto", marque: "Kia", pricePerDay: 300, caution: 5000 });
    // Exclues : en attente, démonstration, vente, autre ville.
    await location({ owner: loueur._id, ville: "Marrakech", title: "En attente", status: "pending" });
    await location({ owner: loueur._id, ville: "Marrakech", title: "Démo", demo: true });
    await createVehicleDoc({ owner: loueur._id, ville: "Marrakech", title: "À vendre", type: "vente", status: "approved", priceForSale: 90000 });
    await location({ owner: loueur._id, ville: "Tanger", title: "Renault Clio", pricePerDay: 280 });
    await location({ owner: loueur._id, ville: "Tanger", title: "Peugeot 208", pricePerDay: 320 });

    const res = await appel("marrakech");
    expect(res.statusCode).toBe(200);
    const html = res.body.replace(/\u202f|\u00a0/g, " ");
    expect(html).toMatch(/<h1>Location de voiture à Marrakech<\/h1>/);
    expect(html).toMatch(/3 voitures à louer à Marrakech chez 1 loueur vérifié, à partir de 250 MAD par jour/);
    expect(html).toMatch(/2 annonces sur 3 indiquent une caution, de 3 000 MAD à 5 000 MAD/);
    expect(html).toMatch(/ 1 annonce accepte la réservation instantanée\./);
    expect(html).toMatch(/loueur : Atlas Cars/);
    expect(html).toMatch(/<meta name="robots" content="index, follow">/);
    expect(html).toMatch(/href="https:\/\/vit-auto.com\/location-voiture\/tanger">Location de voiture à Tanger<\/a> \(2\)/);
    expect(html).not.toMatch(/En attente|Démo|À vendre|<b>/);
    // Aucune promesse interdite : VIT AUTO n'encaisse pas pour le loueur.
    expect(html).not.toMatch(/séquestre|garanti/i);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    expect(ld[0].offers).toMatchObject({ priceCurrency: "MAD", lowPrice: 250, offerCount: 3 });
    expect(ld[1]["@type"]).toBe("FAQPage");
  });

  it("calcule le prix médian dans la devise majoritaire de la ville", async () => {
    const loueur = await createUser({ role: "partenaire", country: "MA" });
    for (const p of [200, 300, 400, 500]) await location({ owner: loueur._id, ville: "Rabat", pricePerDay: p });
    const d = await donneesVilleLocation("rabat");
    expect(d).toMatchObject({ devise: "MAD", prixMin: 200, prixMedian: 350 });
  });

  it("ville avec une seule annonce : noindex ; ville inconnue : page minimale, jamais d'erreur", async () => {
    const loueur = await createUser({ role: "partenaire", country: "MA" });
    await location({ owner: loueur._id, ville: "Khémisset", pricePerDay: 200 });
    expect((await appel("khemisset")).body).toMatch(/<meta name="robots" content="noindex, follow">/);
    const inconnue = await appel("atlantide");
    expect(inconnue.statusCode).toBe(200);
    expect(inconnue.body).toMatch(/noindex/);
  });
});
