import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import MonDossier from "./MonDossier";
import VendorPro from "./VendorPro";
import VendorPublish from "./VendorPublish";
import DemarragePartenaire from "../components/DemarragePartenaire/DemarragePartenaire";
import VitrinePartage from "../components/VitrinePartage/VitrinePartage";
import BandeauActivation from "../components/BandeauActivation/BandeauActivation";

// 27/12/2026 : l'espace partenaire (Mon dossier, Outils Pro, gestion des
// publications, carte « Démarrer », vitrine, bandeau d'activation) restait en
// français pour un partenaire qui utilisait le site en arabe. Les libellés de
// pièces envoyés par le serveur sont traduits par leur code (et leur variante).
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

const partenaire = (extra = {}) => {
  const u = utilisateurTest("partenaire", { firstName: "Karim", lastName: "Alaoui", entityType: "entreprise", partnerActivity: "chauffeur", country: "MA", ...extra });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  return u;
};

const VALIDATION = {
  statut: "a_completer",
  exiges: [{ code: "permis", libelle: "Permis de conduire de vos chauffeurs (joint à la fiche de chaque chauffeur)", variante: "societe", lien: "/vendor?type=chauffeur" }],
  manquants: [{ code: "permis", libelle: "Permis de conduire de vos chauffeurs (joint à la fiche de chaque chauffeur)", variante: "societe", lien: "/vendor?type=chauffeur" }],
  facultatifs: [{ code: "registre", libelle: "Registre de commerce (RCCM, patente ou équivalent)", fournie: false }],
  entrepriseVerifiee: false,
  registre: null,
};

describe("Espace partenaire — écrans traduits en arabe", () => {
  it("mon dossier : pièces (variante société), badge et formulaire du registre", async () => {
    choisirLangue("ar");
    const u = partenaire(); connecter(u);
    simulerApi({ user: u, routes: { "/api/users/me/validation": { validation: VALIDATION } } });
    const { container } = renderPage(<MonDossier />, { route: "/ar/vendor/dossier", path: "/ar/vendor/dossier" });

    expect(await screen.findByText("رخص سياقة سائقيك (مرفقة بملف كل سائق)")).toBeTruthy();
    expect(container.textContent).toMatch(/ملفي/);
    expect(container.textContent).toMatch(/شارة «شركة موثَّقة»/);
    expect(container.textContent).toMatch(/رقم السجل التجاري \(RC\)/);
    expect(container.textContent).not.toMatch(/Mon dossier|Permis de conduire|Registre de commerce|À fournir|Badge|Dénomination|Envoyer pour vérification|Chauffeur|Entreprise/);
  });

  it("outils Pro : onglets, cartes et tableau des statistiques", async () => {
    choisirLangue("ar");
    const u = partenaire(); connecter(u);
    simulerApi({ user: u, routes: {
      "/api/subscriptions/insights": { resume: { annonces: 1, vuesTotales: 40, reservations: 2, favoris: 3, aCorriger: 0 },
        annonces: [{ id: "a1", titre: "Dacia Logan", ville: "Rabat", vues: 40, favoris: 3, reservations: 2, tauxConversion: 5, ecartMediane: -3 }] },
      "/api/subscriptions/me": { subscription: { plan: "free" } },
    } });
    const { container } = renderPage(<VendorPro />, { route: "/ar/vendor/pro", path: "/ar/vendor/pro" });

    expect(await screen.findByText("مجموع المشاهدات")).toBeTruthy();
    expect(container.textContent).toMatch(/أدوات Pro/);
    expect(container.textContent).toMatch(/أدوات متقدمة/);
    expect(container.textContent).toMatch(/الباقة الحالية:\s*مجاني/);
    expect(container.textContent).not.toMatch(/Outils Pro|Statistiques|Équipe|Assistance|Vues cumulées|Réservations|Formule en cours|Gratuit|Tableau de bord/);
  });

  it("gestion des publications : en-tête, indicateurs, filtres, état vide", async () => {
    choisirLangue("ar");
    const u = partenaire({ partnerActivity: "loueur" }); connecter(u);
    simulerApi({ user: u });
    const { container } = renderPage(<VendorPublish />, { route: "/ar/vendor/publish", path: "/ar/vendor/publish" });

    expect(await screen.findByText("إدارة المنشورات")).toBeTruthy();
    expect(container.textContent).toMatch(/مجموع الإعلانات/);
    expect(container.textContent).toMatch(/المسودات/);
    expect(container.textContent).toMatch(/انشر إعلانك الأول لتبدأ في تلقي الحجوزات/);
    expect(container.textContent).not.toMatch(/Gestion des publications|Total annonces|Brouillons|Aucune annonce|Importer ma flotte|Nouvelle annonce|Véhicules|Revenus/);
  });

  it("carte « Démarrer », vitrine à partager et bandeau d'activation", async () => {
    choisirLangue("ar");
    const u = partenaire(); connecter(u);
    simulerApi({ user: u, routes: {
      "/api/users/me/validation": { validation: VALIDATION },
      "/api/users/me/activation": { activation: { statut: "verifie", manquants: [{ code: "profilComplet", libelle: "Profil complet (nom, prénom, pays, téléphone)" }] } },
      "/api/partner-onboarding/my/all": { onboardings: [] },
      "/api/partner-onboarding/availability": { available: true },
      "/api/partenaires/ma-vitrine": { lien: "https://vit-auto.com/partner/1", lienCourt: null, qr: null, annonces: 2, partenaire: { id: "1", nom: "Atlas" }, lienCourtOuvert: false, planRequis: "business" },
    } });
    const { container } = renderPage(
      <>
        <BandeauActivation token="jeton-de-test" styles={{}} />
        <DemarragePartenaire token="jeton-de-test" user={u} nbAnnonces={0} />
        <VitrinePartage />
      </>,
      { route: "/ar/vendor/dashboard", path: "/ar/vendor/dashboard" },
    );

    expect(await screen.findByText("البدء كشريك")).toBeTruthy();
    expect(await screen.findByText("واجهتي للمشاركة")).toBeTruthy();
    expect(await screen.findByText("على وشك التفعيل", { exact: false })).toBeTruthy();
    expect(container.textContent).toMatch(/يتبقى: رخص سياقة سائقيك/);
    expect(container.textContent).toMatch(/انشر ملفك كسائق/);
    expect(container.textContent).toMatch(/ملف شخصي كامل/);
    expect(container.textContent).toMatch(/2 إعلانات ظاهرة في هذه الصفحة/);
    expect(container.textContent).toMatch(/مشمول في فضاء Pro/);
    expect(container.textContent).not.toMatch(/Démarrer comme partenaire|Il reste|Publier votre profil|Presque activé|profil complet|Ma vitrine|annonces visibles|Copier|Partager|Inclus dans/);
  });
});
