import { describe, it, expect } from "vitest";

const { apercuVehicule, apercuVitrine, apercuPartenaire } = await import("../controllers/partageController.js");
const { cacheClear } = await import("../utils/catalogCache.js");
const { default: User } = await import("../models/User.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

// Aperçus de partage (2026-11-02) : les robots de WhatsApp, Facebook… lisent
// ces pages au lieu de l'application, qu'ils n'exécutent pas.
const appel = async (fn, params) => { const m = mockReqRes({ params }); await fn(m.req, m.res); return m.res; };
const balise = (html, prop) => (html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`)) || [])[1];
const donnees = (html) => JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "null");
const texte = (html) => html.replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Aperçu d'une annonce partagée", () => {
  it("titre, prix tel que saisi par le partenaire, ville et photo de l'annonce", async () => {
    const v = await createVehicleDoc({
      title: "Dacia Duster 2021 <script>", ville: "Casablanca",
      pricePerDay: 35.29, pricePerDayEntered: 350, priceEntryCurrency: "MAD",
      images: ["https://ik.imagekit.io/vitauto/vit-auto/vehicles/duster.jpg"],
    });
    const res = await appel(apercuVehicule, { id: String(v._id) });
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toMatch(/text\/html/);
    expect(balise(res.body, "og:title")).toBe("Dacia Duster 2021 &lt;script&gt; — à louer sur VIT AUTO");
    expect(balise(res.body, "og:description").replace(/\s/g, " ")).toMatch(/^350 MAD \/ jour · Casablanca/);
    expect(balise(res.body, "og:image")).toBe("https://ik.imagekit.io/vitauto/vit-auto/vehicles/duster.jpg?tr=w-1200,h-630,c-at_max");
    expect(balise(res.body, "og:url")).toBe(`https://vit-auto.com/vehicle/${v._id}`);
    expect(res.body).not.toMatch(/<script>/);
  });

  it("annonce non publiée ou identifiant invalide : aperçu générique du site, jamais d'erreur ni de fuite", async () => {
    const enAttente = await createVehicleDoc({ title: "Annonce en modération", status: "pending" });
    for (const id of [String(enAttente._id), "pas-un-id"]) {
      const res = await appel(apercuVehicule, { id });
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toMatch(/modération/);
      expect(balise(res.body, "og:image")).toBe("https://vit-auto.com/og-vit-auto.jpg");
    }
  });

  it("photo en base64 : remplacée par le visuel du site (un robot ne la lirait pas)", async () => {
    const v = await createVehicleDoc({ images: ["data:image/jpeg;base64,AAAA"] });
    const res = await appel(apercuVehicule, { id: String(v._id) });
    expect(balise(res.body, "og:image")).toBe("https://vit-auto.com/og-vit-auto.jpg");
  });
});

describe("Aperçu d'une vitrine partenaire", () => {
  it("nom de l'entreprise, nombre d'annonces publiées et photo de l'une d'elles", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Atlas Location" } });
    await User.updateOne({ _id: p._id }, { $set: { vitrineSlug: "atlas-location" } });
    await createVehicleDoc({ owner: p._id, images: ["https://ik.imagekit.io/vitauto/a.jpg"] });
    await createVehicleDoc({ owner: p._id });
    const res = await appel(apercuVitrine, { slug: "atlas-location" });
    expect(balise(res.body, "og:title")).toBe("Atlas Location — sur VIT AUTO");
    expect(balise(res.body, "og:description")).toMatch(/^Atlas Location : 2 véhicules en location sur VIT AUTO/);
    expect(balise(res.body, "og:image")).toMatch(/^https:\/\/ik\.imagekit\.io\/vitauto\/a\.jpg\?tr=/);
  });
});

// 2026-12-14 : les moteurs de réponse (ChatGPT, Claude, Perplexity) lisent aussi
// ces pages. Elles portent désormais le contenu de l'annonce ou de la vitrine,
// et ses données structurées — plus seulement les balises d'aperçu.
describe("Pages lisibles sans JavaScript (moteurs de réponse)", () => {
  it("annonce : prix saisi, caractéristiques, conditions, loueur et données structurées Car + Offer", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Atlas Location" }, kycStatus: "VERIFIE" });
    await User.updateOne({ _id: p._id }, { $set: { vitrineSlug: "atlas-location" } });
    const v = await createVehicleDoc({
      owner: p._id, title: "Dacia Duster 2021", marque: "Dacia", modele: "Duster", annee: 2021, ville: "Marrakech",
      carburant: "Diesel", transmission: "Manuelle", nombrePlaces: 5, ageMin: 23, caution: 5000, prixDevise: "MAD",
      pricePerDay: 30, pricePerDayEntered: 300, priceEntryCurrency: "MAD", description: "Climatisée, idéale pour l'Atlas.",
    });
    cacheClear();
    const res = await appel(apercuVehicule, { id: String(v._id) });
    const t = texte(res.body);
    expect(res.body).toMatch(/<h1>Dacia Duster 2021 — à louer à Marrakech<\/h1>/);
    expect(t).toMatch(/300\sMAD \/ jour/);
    expect(t).toMatch(/Diesel/); expect(t).toMatch(/boîte manuelle/); expect(t).toMatch(/5 places/);
    expect(t).toMatch(/Âge minimum du conducteur : 23 ans/);
    expect(t).toMatch(/Caution : 5\s000\sMAD/);
    expect(t).toMatch(/Proposé par Atlas Location ?, identité vérifiée par VIT AUTO/);
    expect(res.body).toContain('href="https://vit-auto.com/p/atlas-location"');
    const [car, fil] = donnees(res.body);
    expect(car["@type"]).toBe("Car");
    expect(car.offers).toMatchObject({ price: 300, priceCurrency: "MAD", seller: { name: "Atlas Location" } });
    expect(car.offers.priceSpecification.unitCode).toBe("DAY");
    expect(fil["@type"]).toBe("BreadcrumbList");
    expect(balise(res.body, "robots")).toBeUndefined();
  });

  it("annonce d'un loueur non vérifié : pas de mention « identité vérifiée »", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Rif Cars" } });
    const v = await createVehicleDoc({ owner: p._id });
    cacheClear();
    const res = await appel(apercuVehicule, { id: String(v._id) });
    expect(texte(res.body)).toMatch(/Proposé par Rif Cars ?\./);
    expect(res.body).not.toMatch(/identité vérifiée/i);
  });

  it("annonce d'un loueur injoignable (décision du 08/12) : page générique en noindex, rien de l'annonce", async () => {
    const p = await createUser({ role: "partenaire", lastLogin: null });
    const v = await createVehicleDoc({ owner: p._id, title: "Golf masquée" });
    cacheClear();
    const res = await appel(apercuVehicule, { id: String(v._id) });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toMatch(/Golf masquée/);
    expect(balise(res.body, "robots")).toBe("noindex, follow");
  });

  it("vitrine sans adresse courte (/partner/:id) : liste des annonces, ville, AutoRental", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Tanger Rent" }, defaultLocation: { city: "Tanger" }, country: "MA" });
    await createVehicleDoc({ owner: p._id, title: "Clio 5", pricePerDayEntered: 250, priceEntryCurrency: "MAD", pricePerDay: 25 });
    await createVehicleDoc({ owner: p._id, title: "Annonce en attente", status: "pending" });
    cacheClear();
    const res = await appel(apercuPartenaire, { id: String(p._id) });
    expect(balise(res.body, "og:title")).toBe("Tanger Rent — Tanger — sur VIT AUTO");
    expect(res.body).toMatch(/<link rel="canonical" href="https:\/\/vit-auto\.com\/partner\//);
    expect(texte(res.body)).toMatch(/Clio 5 — à louer · 250\sMAD \/ jour/);
    expect(res.body).not.toMatch(/Annonce en attente/);
    const ld = donnees(res.body);
    expect(ld).toMatchObject({ "@type": "AutoRental", name: "Tanger Rent", address: { addressLocality: "Tanger", addressCountry: "MA" } });
    expect(ld.makesOffer).toHaveLength(1);
    expect(balise(res.body, "robots")).toBeUndefined();
  });

  // 31/12/2026 : la clause des comptes de test (sur `_id`) écrasait le filtre
  // de /partner/:id dès qu'il existait un compte de test ou un loueur
  // injoignable — l'aperçu montrait alors le premier compte venu
  // (« Admin VIT AUTO » en production). Les tests précédents passaient parce
  // que leur base n'en contenait aucun.
  it("vitrine /partner/:id quand la base contient un administrateur et un loueur injoignable : c'est bien CE partenaire", async () => {
    await createUser({ role: "admin", firstName: "Admin", lastName: "VIT AUTO" });
    const injoignable = await createUser({ role: "partenaire", lastLogin: null, business: { companyName: "Loueur Injoignable" } });
    const p = await createUser({ role: "partenaire", firstName: "Isaac", business: { companyName: "Casa Changan" } });
    await createVehicleDoc({ owner: p._id, title: "Changan CS35+" });
    cacheClear();
    const res = await appel(apercuPartenaire, { id: String(p._id) });
    expect(balise(res.body, "og:title")).toBe("Casa Changan — sur VIT AUTO");
    expect(res.body).not.toMatch(/Admin VIT AUTO|Loueur Injoignable/);
    // Le loueur injoignable, lui, reste hors des aperçus : page générique.
    const masque = await appel(apercuPartenaire, { id: String(injoignable._id) });
    expect(masque.body).not.toMatch(/Loueur Injoignable|Admin VIT AUTO/);
  });

  it("vitrine avec adresse courte demandée par /partner/:id : le canonique reste l'adresse courte", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Atlas Duo" } });
    await User.updateOne({ _id: p._id }, { $set: { vitrineSlug: "atlas-duo" } });
    await createVehicleDoc({ owner: p._id });
    cacheClear();
    const res = await appel(apercuPartenaire, { id: String(p._id) });
    expect(res.body).toContain('<link rel="canonical" href="https://vit-auto.com/p/atlas-duo">');
  });

  it("vitrine sans annonce : partageable mais en noindex ; identifiant invalide : page générique", async () => {
    const p = await createUser({ role: "partenaire", business: { companyName: "Vide SARL" } });
    cacheClear();
    const vide = await appel(apercuPartenaire, { id: String(p._id) });
    expect(balise(vide.body, "robots")).toBe("noindex, follow");
    const invalide = await appel(apercuPartenaire, { id: "nimporte-quoi" });
    expect(invalide.statusCode).toBe(200);
    expect(balise(invalide.body, "robots")).toBe("noindex, follow");
  });
});
