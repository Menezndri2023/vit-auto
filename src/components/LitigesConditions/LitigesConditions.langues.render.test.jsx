import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import LitigesTransaction from "./LitigesTransaction";
import ConditionsLiberation from "./ConditionsLiberation";
import { texteEcheance } from "../../utils/echeanceLitige";

// Réclamations et conditions dans la langue de l'interface (28/12/2026).
// Descriptions, messages, décisions et contenu enregistré des conditions
// restent tels qu'écrits ; hors du français, « la version française fait foi ».
const LITIGE = {
  _id: "l1", reference: "VA-LIT-2026-000001", motif: "endommage", etat: "under_review", partieOuvrante: "acheteur",
  description: "Pare-choc arrière enfoncé à la livraison.", ouvertLe: "2026-10-31", echeanceReponse: null,
  contexte: { fondsLiberes: true }, pieces: [], messages: [{ _id: "m1", partie: "vendeur", texte: "Le véhicule est parti intact.", le: "2026-10-31" }], issue: {},
};
const CONDITIONS = {
  courante: { version: 2, hash: "abc123", contenu: { montant: 28300, devise: "USD", livraison: { incoterm: "CIF", lieuNomme: "Port d'Abidjan" }, documentsRequis: ["Connaissement"], delaiReclamationJours: 7, roleVitAuto: "VIT AUTO ne reçoit, ne conserve, ne bloque ni ne libère aucun fonds." } },
  acceptations: { acheteur: { le: "2026-10-31" }, vendeur: null }, accepteeParLesDeux: false,
  versions: [{ version: 2, acceptations: [{}] }, { version: 1, creeLe: "2026-10-30", acceptations: [{}, {}] }],
};

describe("Réclamations et conditions — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("réclamation en arabe : motif, état, parties et échéance traduits ; textes saisis inchangés", async () => {
    localStorage.setItem("vit_lang", "ar");
    const acheteur = utilisateurTest("client");
    connecter(acheteur);
    simulerApi({ user: acheteur, routes: { "/api/import-export/transactions/t1/litiges": { litiges: [LITIGE] } } });
    renderPage(<LitigesTransaction txId="t1" role="client" ouvrable />);
    expect(await screen.findByText("VA-LIT-2026-000001")).toBeTruthy();
    expect(screen.getByText(/— البضاعة متضررة/)).toBeTruthy();
    expect(screen.getByText("قيد الدراسة")).toBeTruthy();
    expect(screen.getByText(/من طرف: المشتري/)).toBeTruthy();
    expect(screen.getByTestId("echeance-litige").textContent).toBe("الأجل غير محدد");
    expect(screen.getByText("Pare-choc arrière enfoncé à la livraison.")).toBeTruthy();
    expect(screen.getByText("البائع")).toBeTruthy();
    expect(screen.getByText(/لا تحتفظ VIT AUTO بهذه الأموال/)).toBeTruthy();
    expect(screen.getByLabelText("رسالتك")).toBeTruthy();
    expect(screen.queryByText(/En cours d'examen|Réclamations|Votre message/)).toBeNull();
  });

  it("conditions en arabe : interface traduite, contenu et rôle de VIT AUTO tels qu'enregistrés, version française qui fait foi", async () => {
    localStorage.setItem("vit_lang", "ar");
    const vendeur = utilisateurTest("partenaire");
    connecter(vendeur);
    simulerApi({ user: vendeur, routes: { "/api/import-export/transactions/t2/conditions": CONDITIONS } });
    renderPage(<ConditionsLiberation txId="t2" role="partner" />);
    expect(await screen.findByText("النسخة 2")).toBeTruthy();
    expect(screen.getByText("في انتظار القبول")).toBeTruthy();
    expect(screen.getByText(/المشتري: قَبِل في .* · البائع: لم يقبل بعد/)).toBeTruthy();
    expect(screen.getByText("7 أيام")).toBeTruthy();
    expect(screen.getByText("VIT AUTO ne reçoit, ne conserve, ne bloque ni ne libère aucun fonds.")).toBeTruthy();
    expect(screen.getByText(/النسخة الفرنسية هي المعتمدة/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "قبول النسخة 2" })).toBeTruthy();
    expect(screen.getByText(/abc123/)).toBeTruthy();
  });

  it("en français : textes identiques, pas de mention de la version qui fait foi", async () => {
    const vendeur = utilisateurTest("partenaire");
    connecter(vendeur);
    simulerApi({ user: vendeur, routes: { "/api/import-export/transactions/t2/conditions": CONDITIONS } });
    renderPage(<ConditionsLiberation txId="t2" role="partner" />);
    expect(await screen.findByText("Version 2")).toBeTruthy();
    expect(screen.getByText(/^Acheteur : accepté le .* · Vendeur : pas encore accepté$/)).toBeTruthy();
    expect(screen.getByText("7 jours")).toBeTruthy();
    expect(screen.getByText(/Règlement direct : ces conditions encadrent la livraison/)).toBeTruthy();
    expect(screen.queryByText(/version française fait foi/)).toBeNull();
  });

  it("échéance : traduite avec t, française sans", () => {
    const l = { etat: "opened", echeanceReponse: "2026-12-01T10:00:00.000Z", relanceEnvoyeeLe: null };
    const maintenant = new Date("2026-12-05T00:00:00.000Z");
    expect(texteEcheance(l, maintenant)).toMatch(/^avant le .* — délai dépassé$/);
    const t = (cle, p = {}) => ({ "lit.ech.avant": `before ${p.date}`, "lit.ech.depasse": `${p.base} — deadline passed` }[cle] ?? cle);
    expect(texteEcheance(l, maintenant, t, "en")).toMatch(/^before Dec 1, 2026.* — deadline passed$/);
  });
});
