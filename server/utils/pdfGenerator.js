import PDFDocument from "pdfkit";

// Libellés des lignes de la facture mensuelle (formules et mises en avant
// depuis le 01/01/2027 ; les autres reprennent le type de la commande).
const LIBELLES_LIGNE = {
  location: "Location", essai: "Essai", chauffeur: "Chauffeur", leasing: "Leasing", activite: "Loisirs",
  piece: "Pièces", vente: "Vente", "import-export": "Import-export",
  abonnement: "Abonnement", mise_en_avant: "Mise en avant",
};
import { COMPANY, COMPANY_ADDRESS } from "../constants/company.js";

const BRAND   = "#ff4d2d";
const NAVY    = "#0f1b3f";
const GRAY    = "#64748b";
const LGRAY   = "#f8fafc";
const WHITE   = "#ffffff";

function header(doc, title, ref) {
  // Fond bleu marine en haut
  doc.rect(0, 0, doc.page.width, 90).fill(NAVY);

  // Logo texte
  doc.fillColor(WHITE).font("Helvetica-Bold").fontSize(26).text("VIT AUTO", 40, 22);
  doc.fillColor(BRAND).font("Helvetica").fontSize(10).text("Plateforme Automobile", 40, 52);

  // Titre document
  doc.fillColor(WHITE).font("Helvetica-Bold").fontSize(14).text(title, 0, 30, { align: "right", width: doc.page.width - 40 });
  doc.fillColor(BRAND).font("Helvetica").fontSize(10).text(ref, 0, 50, { align: "right", width: doc.page.width - 40 });

  // Reset
  doc.fillColor(NAVY);
  doc.moveDown(3.5);
}

function footer(doc) {
  const bottom = doc.page.height - 50;
  const opts = { align: "center", width: doc.page.width - 80, lineBreak: false };
  // Le pied de page s'écrit SOUS la marge basse (40) : sans la lever le temps
  // de l'écrire, PDFKit considère la page pleine et en ouvre une autre.
  const margeBasse = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.moveTo(40, bottom).lineTo(doc.page.width - 40, bottom).strokeColor("#e2e8f0").lineWidth(1).stroke();
  doc.fillColor(GRAY).font("Helvetica").fontSize(7)
    // Art. 50 de la loi 5-96 : dénomination, forme, capital, siège et RC sur
    // tout document destiné aux tiers ; IF et ICE sur les factures (CGI 145).
    .text(`${COMPANY.name} — édité par ${COMPANY.legalName} ${COMPANY.legalForm} au capital de ${COMPANY.capital}`, 40, bottom + 5, opts)
    .text(COMPANY_ADDRESS, 40, bottom + 13, opts)
    .text(`RC ${COMPANY.rc} Casablanca · ICE ${COMPANY.ice} · IF ${COMPANY.taxId} · TP ${COMPANY.tp} | ${COMPANY.website} | ${COMPANY.email}`, 40, bottom + 21, opts)
    .text("Ce document est généré automatiquement et ne nécessite pas de signature manuscrite.", 40, bottom + 29, opts);
  doc.page.margins.bottom = margeBasse;
}

// Helvetica (police standard du PDF, encodage WinAnsi) ne dessine ni les
// émojis ni les flèches : « 🕐 À payer » sortait « Ø=ÝP À payer », « → » sortait
// « ↑ ». Nettoyage appliqué à tout texte passé par section/row/bandeau.
function nettoyer(t) {
  return String(t ?? "")
    .replace(/\s*→\s*/g, " au ")
    .replace(/[\u2190-\u21FF\u2300-\u23FF\u2600-\u27BF]|\uFE0F|\u200D|[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Positions EXPLICITES (2026-10-05) : rect() ne déplace pas le curseur ; écrire
// le titre à `doc.y - 22` le plaçait AU-DESSUS du rectangle — le titre de la
// première section disparaissait sous l'en-tête, les suivants chevauchaient
// la ligne précédente (« RÉCAPITULATIF FINANCIER » sur « Moyen de paiement »).
function section(doc, title) {
  const y = doc.y;
  doc.rect(40, y, doc.page.width - 80, 24).fill(LGRAY);
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(11)
    .text(nettoyer(title).toUpperCase(), 50, y + 7, { width: doc.page.width - 100, lineBreak: false });
  doc.y = y + 32;
  doc.fillColor(NAVY).font("Helvetica").fontSize(10);
}

function row(doc, label, value, highlight = false) {
  const y = doc.y;
  if (highlight) doc.rect(40, y, doc.page.width - 80, 20).fill("#fff8f0");
  doc.fillColor(GRAY).font("Helvetica").fontSize(10).text(nettoyer(label), 50, y + 4, { continued: false, width: 200 });
  const apresLibelle = doc.y;
  doc.fillColor(highlight ? BRAND : NAVY).font("Helvetica-Bold")
    .text(nettoyer(value) || "—", 260, y + 4, { width: doc.page.width - 300 });
  // Hauteur de ligne au moins 22 pt, plus si le libellé ou la valeur passe à la ligne.
  doc.y = Math.max(doc.y, apresLibelle, y + 22) + 2;
  doc.font("Helvetica").fillColor(NAVY);
}

// Bandeau plein (total, net à percevoir…) : texte BLANC centré verticalement
// DANS le rectangle — l'ancien `doc.y - 22` l'écrivait au-dessus, en blanc sur
// blanc : le bandeau « NET À PERCEVOIR » apparaissait vide.
function bandeau(doc, { hauteur = 30, couleur = NAVY, taille = 12, gauche = "", droite = "", centre = null }) {
  const y = doc.y;
  const ty = y + (hauteur - taille) / 2;
  doc.rect(40, y, doc.page.width - 80, hauteur).fill(couleur);
  doc.fillColor(WHITE).font("Helvetica-Bold").fontSize(taille);
  if (centre != null) {
    doc.text(nettoyer(centre), 40, ty, { align: "center", width: doc.page.width - 80, lineBreak: false });
  } else {
    doc.text(nettoyer(gauche), 50, ty, { width: 300, lineBreak: false });
    doc.text(nettoyer(droite), 50, ty, { align: "right", width: doc.page.width - 100, lineBreak: false });
  }
  doc.y = y + hauteur + 10;
  doc.fillColor(NAVY).font("Helvetica").fontSize(10);
}

// Montant lisible par Helvetica : toLocaleString("fr-FR") sépare les milliers
// par une espace fine insécable (U+202F) que la police standard du PDF ne sait
// pas dessiner — « 12 500 » sortait « 12 /500 ». Espace ordinaire à la place.
function fmtAmount(n, currency = "USD") {
  return n != null && n !== 0
    ? `${Number(n).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} ${({ MAD: "DH", XOF: "FCFA", XAF: "FCFA" })[currency] || currency}`
    : "—";
}

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}

// ══════════════════════════════════════════════════════════════════════════════
// 1. FACTURE PARTENAIRE
// ══════════════════════════════════════════════════════════════════════════════
// Libellés sans émoji : Helvetica (police standard du PDF) ne les dessine pas.
const STATUTS_FACTURE = {
  pending: "À payer", partially_paid: "Partiellement réglée", paid: "Réglée",
  overdue: "En retard", disputed: "Contestée", cancelled: "Annulée",
};

function drawInvoice(doc, invoice, { coordonnees = null } = {}) {
  header(doc, "FACTURE DE COMMISSION", invoice.reference);

  // ── Période ──────────────────────────────────────────────────────────────
  section(doc, "Période de facturation");
  row(doc, "Période", `${["", "Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"][invoice.month] || ""} ${invoice.year}`);
  row(doc, "Date d'émission", fmtDate(invoice.createdAt || new Date()));
  row(doc, "Échéance", fmtDate(invoice.dueDate));
  row(doc, "Statut", STATUTS_FACTURE[invoice.status] || "À payer");
  doc.moveDown();

  // ── Partenaire ──────────────────────────────────────────────────────────
  if (invoice.partner) {
    section(doc, "Informations partenaire");
    row(doc, "Nom", `${invoice.partner.firstName || ""} ${invoice.partner.lastName || ""}`.trim());
    row(doc, "Email", invoice.partner.email);
    row(doc, "Téléphone", invoice.partner.phone);
    doc.moveDown();
  }

  // ── Lignes de commission ─────────────────────────────────────────────────
  if (invoice.lines?.length > 0) {
    section(doc, "Détail des sommes dues");
    const colRef  = 50;
    const colType = 180;
    const colMont = 310;
    const colComm = 450;

    // En-tête tableau
    const hy = doc.y;
    doc.rect(40, hy, doc.page.width - 80, 22).fill(NAVY);
    doc.fillColor(WHITE).font("Helvetica-Bold").fontSize(9);
    doc.text("Référence",  colRef,  hy + 7, { lineBreak: false });
    doc.text("Type",       colType, hy + 7, { lineBreak: false });
    doc.text("Montant",    colMont, hy + 7, { lineBreak: false });
    doc.text("À régler",   colComm, hy + 7, { lineBreak: false });
    doc.fillColor(NAVY).font("Helvetica").fontSize(9);
    doc.y = hy + 26;

    invoice.lines.forEach((line, i) => {
      const rowY = doc.y;
      if (i % 2 === 0) doc.rect(40, rowY, doc.page.width - 80, 18).fill("#f8fafc");
      doc.fillColor(GRAY).text(line.bookingRef || "—",    colRef,  rowY + 4);
      doc.fillColor(NAVY).text(line.libelle || LIBELLES_LIGNE[line.serviceType] || line.serviceType || "—", colType, rowY + 4, { width: colMont - colType - 8, lineBreak: false, ellipsis: true });
      doc.fillColor(NAVY).text(fmtAmount(line.montantTransaction, line.devise || invoice.devise), colMont, rowY + 4);
      doc.fillColor(BRAND).font("Helvetica-Bold").text(fmtAmount(line.commissionAmount, line.devise || invoice.devise), colComm, rowY + 4);
      doc.font("Helvetica");
      doc.moveDown(0.8);
    });
    doc.moveDown();
  }

  // ── Total ──────────────────────────────────────────────────────────────
  bandeau(doc, { hauteur: 40, taille: 14, gauche: "TOTAL DÛ À VIT AUTO :", droite: fmtAmount(invoice.totalCommission, invoice.devise) });
  if (invoice.montantRegle > 0 && invoice.status !== "paid") {
    row(doc, "Déjà réglé (confirmé)", fmtAmount(invoice.montantRegle, invoice.devise));
    row(doc, "Reste à régler", fmtAmount(Math.max((invoice.totalCommission || 0) - invoice.montantRegle, 0), invoice.devise), true);
  }

  // ── Règlement par virement (référentiel financier v1.0, §4) ──────────────
  if (!["paid", "cancelled"].includes(invoice.status)) {
    doc.moveDown();
    section(doc, "Règlement par virement");
    row(doc, "Référence à indiquer", invoice.reference, true);
    if (coordonnees) {
      row(doc, "Bénéficiaire", coordonnees.beneficiaire);
      row(doc, "Banque", coordonnees.banque);
      if (coordonnees.rib) row(doc, "RIB", coordonnees.rib);
      if (coordonnees.iban) row(doc, "IBAN", coordonnees.iban);
      if (coordonnees.bic) row(doc, "BIC / SWIFT", coordonnees.bic);
      row(doc, "Devises acceptées", (coordonnees.devises || []).join(", "));
      if (coordonnees.instructions) row(doc, "Instructions", coordonnees.instructions);
    } else {
      row(doc, "Coordonnées", "Communiquées par le support VIT AUTO sur demande");
    }
    doc.fontSize(8).fillColor(GRAY).text("Après votre virement, déclarez-le dans votre espace (Tableau de bord › Finances). La facture est réglée lorsque l'équipe a constaté la réception des fonds.", 40, doc.y + 4, { width: doc.page.width - 80 });
    doc.fillColor(NAVY).fontSize(10);
  }

  footer(doc);
}

export function generateInvoicePDF(invoice, res, options = {}) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="facture-${invoice.reference}.pdf"`);
  doc.pipe(res);
  drawInvoice(doc, invoice, options);
  doc.end();
}

// Variante Buffer — pour pièce jointe email (facture mensuelle de commission
// envoyée au partenaire, voir invoiceController.js).
export function generateInvoicePDFBuffer(invoice, options = {}) {
  return buildPDFBuffer((doc) => drawInvoice(doc, invoice, options));
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. CONTRAT LOCATION / VENTE / LEASING
// ══════════════════════════════════════════════════════════════════════════════
export function generateContractPDF(contract, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  // Restructuration réservation (2026-09) : ce document n'est plus présenté
  // comme un contrat de location définitif — c'est un REÇU DE RÉSERVATION
  // établi par VIT AUTO entre les trois parties, à présenter au partenaire
  // lors de la récupération du véhicule (voir ContractPage.jsx pour la même
  // reformulation côté page imprimable).
  const typeLabels = {
    location:  "REÇU DE RÉSERVATION — LOCATION",
    essai:     "BON DE RENDEZ-VOUS",
    chauffeur: "REÇU DE RÉSERVATION — CHAUFFEUR",
    leasing:   "REÇU DE RÉSERVATION — LEASING",
    // Pièces détachées : une vente, pas une réservation (2026-10-30).
    piece:     "BON DE COMMANDE — PIÈCES DÉTACHÉES",
  };
  const ref = contract.reference || `VIT-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="recu-${ref}.pdf"`);
  doc.pipe(res);

  header(doc, typeLabels[contract.type] || "REÇU DE RÉSERVATION", ref);

  // ── Parties (3 : client / VIT AUTO / partenaire) ────────────────────────
  const colWidth = (doc.page.width - 100) / 3;
  const col1X = 50;
  const col2X = col1X + colWidth + 5;
  const col3X = col2X + colWidth + 5;
  const topY = doc.y;

  doc.rect(40, topY, doc.page.width - 80, 110).fill(LGRAY).stroke("#e2e8f0");
  doc.moveTo(col2X - 5, topY).lineTo(col2X - 5, topY + 110).stroke("#e2e8f0");
  doc.moveTo(col3X - 5, topY).lineTo(col3X - 5, topY + 110).stroke("#e2e8f0");

  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text("CLIENT", col1X, topY + 6, { width: colWidth - 8 });
  doc.font("Helvetica").fontSize(8).fillColor(GRAY);
  doc.text(`${contract.client?.firstName || ""} ${contract.client?.lastName || ""}`, col1X, topY + 20, { width: colWidth - 8 });
  doc.text(contract.client?.email  || "—", col1X, topY + 34, { width: colWidth - 8 });
  doc.text(contract.client?.phone  || "—", col1X, topY + 48, { width: colWidth - 8 });
  if (contract.client?.idType) doc.text(`${contract.client.idType?.toUpperCase()} : ${contract.client.idNumber || "—"}`, col1X, topY + 62, { width: colWidth - 8 });

  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text("VIT AUTO (intermédiaire)", col2X, topY + 6, { width: colWidth - 8 });
  doc.font("Helvetica").fontSize(8).fillColor(GRAY);
  doc.text("VIT AUTO", col2X, topY + 20, { width: colWidth - 8 });
  doc.text("contact@vit-auto.com", col2X, topY + 34, { width: colWidth - 8 });
  doc.text("Met en relation client et partenaire, sans être partie au contrat de location définitif.", col2X, topY + 48, { width: colWidth - 8 });

  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text("PARTENAIRE (LOUEUR)", col3X, topY + 6, { width: colWidth - 8 });
  doc.font("Helvetica").fontSize(8).fillColor(GRAY);
  doc.text(contract.vendor?.name  || "—", col3X, topY + 20, { width: colWidth - 8 });
  doc.text(contract.vendor?.email || "—", col3X, topY + 34, { width: colWidth - 8 });
  doc.text(contract.vendor?.phone || "—", col3X, topY + 48, { width: colWidth - 8 });

  doc.y = topY + 110;
  doc.moveDown(1);

  // ── Avis : reçu tripartite, pas un contrat définitif ─────────────────────
  doc.rect(40, doc.y, doc.page.width - 80, 34).fill("#eff6ff").stroke("#bfdbfe");
  doc.fillColor("#1e3a8a").font("Helvetica").fontSize(7.5)
    .text(
      "Ce document est un reçu de réservation établi par VIT AUTO entre les trois parties ci-dessus, à présenter au partenaire lors de la " +
      "récupération du véhicule. Il ne remplace pas un contrat de location définitif — le partenaire peut, s'il le souhaite, en délivrer un au client.",
      48, doc.y + 8, { width: doc.page.width - 96, align: "justify" }
    );
  doc.moveDown(2.5);

  // ── Véhicule ─────────────────────────────────────────────────────────────
  section(doc, "Véhicule concerné");
  row(doc, "Véhicule",     contract.vehicle?.name  || "—");
  row(doc, "Marque",       contract.vehicle?.brand || "—");
  row(doc, "Année",        contract.vehicle?.year?.toString() || "—");
  row(doc, "Couleur",      contract.vehicle?.color || "—");
  row(doc, "Kilométrage",  contract.vehicle?.mileage ? `${Number(contract.vehicle.mileage).toLocaleString("fr-FR")} km` : "—");
  doc.moveDown();

  // ── Conditions ───────────────────────────────────────────────────────────
  section(doc, "Conditions de la prestation");
  if (contract.type === "location" || contract.type === "leasing") {
    row(doc, "Date de début",     fmtDate(contract.terms?.startDate));
    row(doc, "Date de fin",       fmtDate(contract.terms?.endDate));
    row(doc, "Durée",             contract.terms?.days ? `${contract.terms.days} jour(s)` : "—");
    row(doc, "Lieu de prise",     contract.terms?.pickupLocation || "—");
    row(doc, "Lieu de retour",    contract.terms?.returnLocation || "—");
    row(doc, "Tarif journalier",  fmtAmount(contract.terms?.dailyRate, contract.currency));
    // Rangée dans les conditions, JAMAIS dans le récapitulatif financier :
    // elle se règle au partenaire et n'entre pas dans le total.
    row(doc, "Caution (au partenaire)", fmtAmount(contract.terms?.caution, contract.currency));
  }
  if (contract.type === "leasing") {
    row(doc, "Apport initial",    fmtAmount(contract.terms?.apportInitial, contract.currency));
    row(doc, "Mensualité",        fmtAmount(contract.terms?.mensualite, contract.currency));
    row(doc, "Durée leasing",     contract.terms?.dureeLeasing ? `${contract.terms.dureeLeasing} mois` : "—");
    row(doc, "Taux d'intérêt",   contract.terms?.tauxInteret ? `${contract.terms.tauxInteret}%` : "—");
  }
  doc.moveDown();

  // ── Récapitulatif financier ───────────────────────────────────────────────
  section(doc, "Récapitulatif financier");
  row(doc, "Montant de base",    fmtAmount(contract.terms?.base, contract.currency));
  row(doc, "Options",            fmtAmount(contract.terms?.options, contract.currency));
  // Frais de service suspendus (2026-10-30) : la ligne n'apparaît que s'il y en a un.
  if (Number(contract.terms?.fraisService) > 0) row(doc, "Frais de service",   fmtAmount(contract.terms?.fraisService, contract.currency));
  // Plus de ligne « Commission VIT AUTO » (audit 2026-11-30) : ce reçu est
  // remis au client, et la commission ne regarde que VIT AUTO et le partenaire.
  doc.moveDown(0.3);
  bandeau(doc, { hauteur: 30, taille: 12, gauche: "TOTAL À RÉGLER :", droite: fmtAmount(contract.terms?.total || contract.terms?.totalLeasing, contract.currency) });
  doc.moveDown(2);

  // ── Mentions légales ─────────────────────────────────────────────────────
  doc.rect(40, doc.y, doc.page.width - 80, 1).fill("#e2e8f0");
  doc.moveDown(0.5);
  doc.fillColor(GRAY).font("Helvetica").fontSize(8)
    .text(
      "Ce reçu a été généré automatiquement par la plateforme VIT AUTO conformément aux conditions générales d'utilisation. " +
      "Le client reconnaît avoir pris connaissance des conditions ci-dessus et s'engage à respecter le véhicule mis à " +
      "disposition. Tout dommage causé au véhicule sera prélevé sur la caution. La sous-location est strictement interdite. " +
      "En cas de litige, les parties conviennent de recourir à la médiation VIT AUTO avant toute procédure judiciaire.",
      40, doc.y, { width: doc.page.width - 80, align: "justify" }
    );

  doc.moveDown(1.5);

  // ── Signatures ───────────────────────────────────────────────────────────
  const sigY = doc.y;
  doc.rect(40, sigY, 200, 70).fill(LGRAY).stroke("#e2e8f0");
  doc.rect(doc.page.width - 240, sigY, 200, 70).fill(LGRAY).stroke("#e2e8f0");

  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9)
    .text("SIGNATURE CLIENT", 50, sigY + 6)
    .text("SIGNATURE PARTENAIRE", doc.page.width - 230, sigY + 6);

  if (contract.isSigned && contract.clientSignature) {
    try {
      const sigData = contract.clientSignature.replace(/^data:image\/\w+;base64,/, "");
      const sigBuf  = Buffer.from(sigData, "base64");
      doc.image(sigBuf, 50, sigY + 18, { width: 160, height: 44, fit: [160, 44] });
    } catch { /* image invalide */ }
    doc.fillColor(BRAND).font("Helvetica").fontSize(8)
      .text(`Signé le ${fmtDate(contract.signedAt)}`, 50, sigY + 55);
  } else {
    doc.fillColor(GRAY).font("Helvetica-Oblique").fontSize(9)
      .text("Signature électronique requise", 50, sigY + 35);
  }
  doc.fillColor(GRAY).font("Helvetica-Oblique").fontSize(9)
    .text("Signature + cachet", doc.page.width - 230, sigY + 35);

  footer(doc);
  doc.end();
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPER — retourne un Buffer (pour email attachment ou réponse HTTP)
// ══════════════════════════════════════════════════════════════════════════════
function buildPDFBuffer(builderFn) {
  return new Promise((resolve, reject) => {
    const pdfDoc = new PDFDocument({ margin: 40, size: "A4", autoFirstPage: true });
    const chunks = [];
    pdfDoc.on("data",  (c) => chunks.push(c));
    pdfDoc.on("end",   ()  => resolve(Buffer.concat(chunks)));
    pdfDoc.on("error", reject);
    builderFn(pdfDoc);
    pdfDoc.end();
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. DOCUMENT ONBOARDING (LOI / ACCORD) — Buffer pour email ou téléchargement
// ══════════════════════════════════════════════════════════════════════════════
export function buildOnboardingPDFBuffer(content, docTitle, ref, signatureBlock = null) {
  return buildPDFBuffer((pdfDoc) => {
    header(pdfDoc, docTitle, ref);

    // Corps du document en monospace (préserve le formatage ASCII)
    pdfDoc
      .font("Courier")
      .fontSize(7.5)
      .fillColor("#1e293b")
      .text(content || "", 40, pdfDoc.y, {
        width: pdfDoc.page.width - 80,
        lineGap: 1.5,
        paragraphGap: 0,
      });

    // Bloc signature électronique (si le document a déjà été signé)
    if (signatureBlock) {
      pdfDoc.moveDown(2);
      const sy = pdfDoc.y;
      pdfDoc.rect(40, sy, pdfDoc.page.width - 80, 70).fill("#f0fdf4").stroke("#bbf7d0");
      pdfDoc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9)
        .text("SIGNATURE ÉLECTRONIQUE ENREGISTRÉE", 50, sy + 8);
      pdfDoc.font("Helvetica").fontSize(8).fillColor(GRAY);
      pdfDoc.text(`Signataire : ${signatureBlock.signerName || "—"}`, 50, sy + 22);
      if (signatureBlock.signerPosition) pdfDoc.text(`Poste : ${signatureBlock.signerPosition}`, 50, sy + 33);
      pdfDoc.text(`Date : ${signatureBlock.signedAt ? new Date(signatureBlock.signedAt).toLocaleString("fr-FR") : "—"}`, 50, sy + 44);
      if (signatureBlock.documentHash) {
        pdfDoc.text(`Hash SHA-256 : ${signatureBlock.documentHash.slice(0, 32)}…`, 50, sy + 55);
      }
    }

    footer(pdfDoc);
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. REÇU DE PAIEMENT
// ══════════════════════════════════════════════════════════════════════════════
// Reçu d'un paiement en ligne précis (lot 7, 2026-11-28) : acompte, solde ou
// intégral — voir paymentController.recuDuPaiement. Absent pour un règlement
// enregistré par le partenaire (espèces) : reçu de la commande, comme avant.
const TITRES_RECU = { acompte: "REÇU D'ACOMPTE", solde: "REÇU DE SOLDE", integral: "REÇU DE PAIEMENT" };
const LIBELLES_NATURE = { acompte: "Acompte", solde: "Solde", integral: "Paiement intégral" };

function drawReceipt(doc, booking) {
  const ref = booking.reference || `VIT-REC-${Date.now()}`;
  const recu = booking.recuPaiement || null;

  header(doc, recu ? (TITRES_RECU[recu.nature] || TITRES_RECU.integral) : "REÇU DE PAIEMENT", ref);

  section(doc, "Transaction");
  row(doc, "Référence",      ref);
  if (recu) {
    row(doc, "Paiement n°",  recu.referencePaiement || "—");
    row(doc, "Date",         fmtDate(recu.date));
    row(doc, "Nature",       LIBELLES_NATURE[recu.nature] || recu.nature);
    row(doc, "Statut",       Number(recu.reste) > 0 ? "Réglé partiellement — solde à venir" : "Intégralement réglé");
  } else {
    row(doc, "Date",         fmtDate(booking.paidAt || booking.updatedAt));
    row(doc, "Statut",       booking.status === "completed" ? "✅ Payé" : "⏳ En attente");
  }
  row(doc, "Mode de paiement", PAYMENT_METHOD_LABELS[booking.transaction?.paymentMethod || booking.paidWith] || booking.transaction?.paymentMethod || booking.paidWith || "—");
  doc.moveDown();

  section(doc, "Client");
  row(doc, "Nom",   `${booking.clientInfo?.firstName || ""} ${booking.clientInfo?.lastName || ""}`.trim());
  row(doc, "Email", booking.clientInfo?.email || "—");
  row(doc, "Tél",   booking.clientInfo?.phone || "—");
  doc.moveDown();

  section(doc, "Prestation");
  const TYPE_LIBELLE = { location: "Location de véhicule", essai: "Essai / Vente", chauffeur: "Service Chauffeur", activite: "Activité & loisirs", piece: "Pièce détachée (livrée)", leasing: "Financement" };
  row(doc, "Type",     TYPE_LIBELLE[booking.type] || booking.type || "—");
  // Le reçu affichait « Véhicule — » pour une activité ou une pièce : l'objet de
  // la prestation est celui de la commande, quel qu'en soit le type.
  const objet = booking.vehicle?.title || booking.activity?.title || booking.part?.title
    || (booking.driver ? `${booking.driver.firstName || ""} ${booking.driver.lastName || ""}`.trim() : null);
  row(doc, booking.type === "piece" ? "Pièce" : booking.type === "activite" ? "Activité" : booking.type === "chauffeur" ? "Chauffeur" : "Véhicule", objet || "—");
  if (booking.type === "piece" && booking.piece) {
    row(doc, "Quantité",  String(booking.piece.quantity || 1));
    row(doc, "Livraison", [booking.piece.delivery?.address, booking.piece.delivery?.ville, booking.piece.delivery?.country].filter(Boolean).join(", ") || "—");
  }
  if (booking.location?.startDate) {
    row(doc, "Période",  `${fmtDate(booking.location.startDate)} → ${fmtDate(booking.location.endDate)}`);
    row(doc, "Durée",    `${booking.location.days || "?"} jour(s)`);
  }
  doc.moveDown();

  if (recu) {
    section(doc, "Règlement");
    row(doc, "Total dû", fmtAmount(recu.totalDu, recu.devise));
    row(doc, "Réglé à ce jour", fmtAmount(recu.dejaRegle, recu.devise));
    row(doc, "Reste à payer", Number(recu.reste) > 0 ? fmtAmount(recu.reste, recu.devise) : `0 ${recu.devise}`, true);
    if (recu.conversion?.taux) {
      row(doc, "Conversion", `${recu.conversion.montantTransaction != null ? `${fmtAmount(recu.conversion.montantTransaction, recu.conversion.deviseTransaction)} → ` : ""}${fmtAmount(recu.montant, recu.devise)} (taux ${recu.conversion.taux}${recu.conversion.source ? `, source : ${recu.conversion.source}` : ""}), acceptée par le client`);
    }
    doc.moveDown();
    bandeau(doc, { hauteur: 40, taille: 14, gauche: `${(LIBELLES_NATURE[recu.nature] || "Montant").toUpperCase()} RÉGLÉ :`, droite: fmtAmount(recu.montant, recu.devise) });
  } else {
    bandeau(doc, { hauteur: 40, taille: 14, gauche: "MONTANT TOTAL :", droite: fmtAmount(booking.montantTotal, booking.devise) });
  }

  footer(doc);
}

export function generateReceiptPDF(booking, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const ref = booking.reference || `VIT-REC-${Date.now()}`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="recu-${ref}.pdf"`);
  doc.pipe(res);
  drawReceipt(doc, booking);
  doc.end();
}

// Variante Buffer — pour pièce jointe email (voir queue/workers/pdf.worker.js,
// job "receipt" déclenché après validation d'une transaction, cash ou en ligne).
export function generateReceiptPDFBuffer(booking) {
  return buildPDFBuffer((doc) => drawReceipt(doc, booking));
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. CONTRAT D'EMBAUCHE CHAUFFEUR CDD/CDI (DriverEmployment)
// ══════════════════════════════════════════════════════════════════════════════
// Document récapitulatif des conditions proposées et acceptées — ne remplace
// pas un contrat de travail en bonne et due forme (mentions légales locales,
// cotisations sociales...), volontairement hors périmètre d'une marketplace :
// sert de trace écrite des conditions négociées via la plateforme, à formaliser
// ensuite entre les parties.
const DEFAULT_EMPLOYMENT_CONDITIONS = [
  "1. Le chauffeur s'engage à exécuter sa mission avec professionnalisme, ponctualité et respect du code de la route.",
  "2. L'employeur s'engage à régler la rémunération convenue selon la périodicité définie d'un commun accord.",
  "3. La période d'essai, le préavis et les conditions de rupture sont à définir entre les parties conformément au droit du travail applicable.",
  "4. Toute modification substantielle des conditions ci-dessus doit faire l'objet d'un avenant écrit signé des deux parties.",
  "5. VIT AUTO n'est ni employeur ni partie au contrat de travail : sa responsabilité se limite à la mise en relation.",
].join("\n");

function drawEmploymentContract(doc, request) {
  const ref = `VIT-EMP-${request._id.toString().slice(-8).toUpperCase()}`;
  header(doc, request.contractType === "cdi" ? "PROPOSITION D'EMBAUCHE — CDI" : "PROPOSITION D'EMBAUCHE — CDD", ref);

  // ── Parties ──────────────────────────────────────────────────────────────
  // Positions explicites : `doc.y - 98` remontait le bloc des parties dans
  // l'en-tête de la page (2026-10-05).
  const topY = doc.y;
  const leftX = 50;
  const rightX = (doc.page.width / 2) + 10;
  doc.rect(40, topY, (doc.page.width - 90) / 2, 100).fill(LGRAY);

  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text("EMPLOYEUR", leftX, topY + 6);
  doc.font("Helvetica").fontSize(9).fillColor(GRAY);
  doc.text(`${request.employerInfo?.firstName || ""} ${request.employerInfo?.lastName || ""}`, leftX, topY + 20);
  doc.text(request.employerInfo?.email || "—", leftX, topY + 32);
  doc.text(request.employerInfo?.phone || "—", leftX, topY + 44);

  doc.rect(rightX - 10, topY, (doc.page.width - 90) / 2, 100).fill(LGRAY);
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text("CHAUFFEUR", rightX, topY + 6);
  doc.font("Helvetica").fontSize(9).fillColor(GRAY);
  doc.text(`${request.driver?.firstName || ""} ${request.driver?.lastName || ""}`, rightX, topY + 20);
  doc.text(request.driver?.phone || "—", rightX, topY + 32);

  doc.y = topY + 112;

  // ── Conditions du contrat ─────────────────────────────────────────────────
  section(doc, "Conditions proposées");
  row(doc, "Type de contrat", request.contractType.toUpperCase());
  row(doc, "Date de début", fmtDate(request.startDate));
  if (request.contractType === "cdd") row(doc, "Date de fin", fmtDate(request.endDate));
  row(doc, "Salaire mensuel", fmtAmount(request.proposedSalary, request.currency), true);
  row(doc, "Horaires / rythme", request.workSchedule || "—");
  if (request.location?.ville) row(doc, "Lieu de mission", [request.location.ville, request.location.country].filter(Boolean).join(", "));
  doc.moveDown();

  if (request.missionDescription) {
    section(doc, "Description du poste");
    doc.fillColor(NAVY).font("Helvetica").fontSize(9)
      .text(request.missionDescription, 50, doc.y, { width: doc.page.width - 100, align: "justify" });
    doc.moveDown();
  }

  // ── Statut ───────────────────────────────────────────────────────────────
  doc.moveDown(0.5);
  bandeau(doc, { hauteur: 28, taille: 11, couleur: request.status === "accepted" ? "#059669" : NAVY,
    centre: request.status === "accepted" ? "PROPOSITION ACCEPTÉE PAR LE CHAUFFEUR" : "PROPOSITION EN ATTENTE" });
  doc.moveDown(2);

  // ── Clauses du contrat — texte par défaut, personnalisable par l'admin lors
  // du traitement de la demande (voir driverEmploymentController.processEmploymentRequest) ──
  section(doc, "Clauses du contrat");
  doc.fillColor(NAVY).font("Helvetica").fontSize(9)
    .text(request.contractConditions || DEFAULT_EMPLOYMENT_CONDITIONS, 50, doc.y, { width: doc.page.width - 100, align: "justify" });
  doc.moveDown();

  // ── Mentions légales ─────────────────────────────────────────────────────
  doc.rect(40, doc.y, doc.page.width - 80, 1).fill("#e2e8f0");
  doc.moveDown(0.5);
  doc.fillColor(GRAY).font("Helvetica").fontSize(8)
    .text(
      "Ce document récapitule les conditions d'embauche proposées via la plateforme VIT AUTO et acceptées par le chauffeur " +
      "concerné. Il ne constitue pas un contrat de travail en bonne et due forme : la rédaction du contrat définitif " +
      "(mentions légales, cotisations sociales, clauses spécifiques) et sa signature restent à la charge des deux parties, " +
      "en dehors de la plateforme. VIT AUTO n'intervient ni comme employeur ni comme intermédiaire d'embauche.",
      40, doc.y, { width: doc.page.width - 80, align: "justify" }
    );

  footer(doc);
}

export function generateEmploymentContractPDF(request, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const ref = `contrat-embauche-${request._id.toString().slice(-8)}`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${ref}.pdf"`);
  doc.pipe(res);
  drawEmploymentContract(doc, request);
  doc.end();
}

// Variante Buffer — pour pièce jointe email envoyée aux deux parties à l'acceptation.
export function generateEmploymentContractPDFBuffer(request) {
  return buildPDFBuffer((doc) => drawEmploymentContract(doc, request));
}

// ══════════════════════════════════════════════════════════════════════════════
// 5. FACTURE DE PRESTATION AU PARTENAIRE (ServiceInvoice) — après service rendu
// ══════════════════════════════════════════════════════════════════════════════
// Distincte de generateInvoicePDF (facture MENSUELLE que le partenaire doit à
// VIT AUTO) : ici, document remis au partenaire juste après une commande
// terminée, détaillant ce qu'IL a encaissé/à percevoir pour cette prestation.
const PAYMENT_METHOD_LABELS = {
  cash: "Espèces", card: "Carte bancaire", orange_money: "Orange Money",
  wave: "Wave", mtn: "MTN Mobile Money", moov: "Moov Money",
  virement: "Virement bancaire", paypal: "PayPal", applepay: "Apple Pay", test: "Test",
};

function drawServiceInvoice(doc, invoice) {
  const ref = invoice.reference || `VIT-SRV-${invoice._id.toString().slice(-8).toUpperCase()}`;
  // Récapitulatif, pas une facture : le client a réglé le partenaire
  // directement ; VIT AUTO n'a rien encaissé et ne reverse rien. Seule la
  // commission est due à VIT AUTO, via la facture mensuelle.
  header(doc, "RÉCAPITULATIF DE PRESTATION", ref);

  section(doc, "Prestation");
  row(doc, "Commande",         invoice.bookingReference || "—");
  row(doc, "Type de service",  { location: "Location", essai: "Essai/Vente", chauffeur: "Mission chauffeur", leasing: "Leasing", activite: "Activité de loisirs", piece: "Pièces détachées" }[invoice.serviceType] || invoice.serviceType || "—");
  row(doc, "Terminée le",      fmtDate(invoice.serviceCompletedAt));
  row(doc, "Moyen de paiement", PAYMENT_METHOD_LABELS[invoice.paymentMethod] || invoice.paymentMethod || "—");
  doc.moveDown();

  section(doc, "Récapitulatif financier");
  row(doc, "Réglé par le client au partenaire", fmtAmount(invoice.grossAmount, invoice.currency));
  row(doc, "Taux de commission",   `${Math.round((invoice.commissionRate || 0) * 100)} %`);
  doc.moveDown(0.3);
  bandeau(doc, { hauteur: 30, taille: 12, gauche: "COMMISSION DUE À VIT AUTO :", droite: fmtAmount(invoice.commissionAmount, invoice.currency) });
  doc.moveDown(2);

  doc.rect(40, doc.y, doc.page.width - 80, 1).fill("#e2e8f0");
  doc.moveDown(0.5);
  doc.fillColor(GRAY).font("Helvetica").fontSize(8)
    .text(
      "Le client a réglé le partenaire directement : VIT AUTO n'a rien encaissé et ne reverse aucune somme. La commission " +
      "ci-dessus est reportée sur la facture mensuelle de commissions, réglée par virement à VIT GLOBAL. Ce récapitulatif, " +
      "généré automatiquement à l'issue de la commande, ne remplace pas la facture que le partenaire doit lui-même émettre " +
      "à son client si la réglementation locale l'exige.",
      40, doc.y, { width: doc.page.width - 80, align: "justify" }
    );

  footer(doc);
}

export function generateServiceInvoicePDF(invoice, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const ref = invoice.reference || `facture-${invoice._id}`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${ref}.pdf"`);
  doc.pipe(res);
  drawServiceInvoice(doc, invoice);
  doc.end();
}

// Variante Buffer — pièce jointe email envoyée au partenaire après service.
export function generateServiceInvoicePDFBuffer(invoice) {
  return buildPDFBuffer((doc) => drawServiceInvoice(doc, invoice));
}

// ══════════════════════════════════════════════════════════════════════════════
// 6. REÇU GÉNÉRIQUE (assurance, service, Import/Export) — jusqu'ici seul un
// Booking (location/vente/essai/chauffeur) produisait un reçu PDF téléchargeable
// par le client. Un client payant une prime d'assurance, un devis de service, ou
// un acompte/solde Import/Export n'avait aucun reçu — manque réel trouvé en audit.
// ══════════════════════════════════════════════════════════════════════════════
function drawGenericReceipt(doc, data) {
  const ref = data.reference || `VIT-REC-${Date.now()}`;
  header(doc, data.titreDocument || "REÇU DE PAIEMENT", ref);

  section(doc, "Transaction");
  row(doc, "Référence",       ref);
  row(doc, "Date",            fmtDate(data.paidAt || new Date()));
  row(doc, "Mode de paiement", data.method || "—");
  if (data.referencePayeur) row(doc, "Réf. du payeur", data.referencePayeur);
  if (data.beneficiaire)    row(doc, "Bénéficiaire", data.beneficiaire);
  doc.moveDown();

  section(doc, "Client");
  row(doc, "Nom",   data.clientName  || "—");
  row(doc, "Email", data.clientEmail || "—");
  doc.moveDown();

  section(doc, "Prestation");
  row(doc, "Type", data.title || "—");
  if (data.description) row(doc, "Détail", data.description);
  doc.moveDown();

  bandeau(doc, { hauteur: 40, taille: 14, gauche: "MONTANT PAYÉ :", droite: fmtAmount(data.amount, data.currency) });

  if (data.mention) { doc.moveDown(); doc.fontSize(9).fillColor("#555").text(data.mention); doc.fillColor("#000"); }

  footer(doc);
}

export function generateGenericReceiptPDF(data, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const ref = data.reference || `VIT-REC-${Date.now()}`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="recu-${ref}.pdf"`);
  doc.pipe(res);
  drawGenericReceipt(doc, data);
  doc.end();
}

// ══════════════════════════════════════════════════════════════════════════════
// RELEVÉ DE COMPTE DU PARTENAIRE (lot F4, 02/01/2027)
// ══════════════════════════════════════════════════════════════════════════════
// Une section par devise (jamais de conversion) : solde d'ouverture, mouvements
// datés (facture = débit, règlement confirmé = crédit) avec solde courant,
// totaux et solde de clôture. Solde positif = somme due à VIT AUTO.
function drawReleve(doc, releve, partenaire = {}) {
  // Dates en UTC : le Maroc est à GMT toute l'année, et les bornes de période
  // sont des minuits UTC (sans cela, un serveur en avance ou en retard sur UTC
  // affichait la veille).
  const jourUTC = (d, long = true) => (d ? new Date(d).toLocaleDateString("fr-FR", long
    ? { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" } : { timeZone: "UTC" }) : "");
  const unite = (d) => ({ MAD: "DH", XOF: "FCFA", XAF: "FCFA" })[d] || d;
  const solde = (n, d) => (n ? fmtAmount(n, d) : `0 ${unite(d)}`);
  const ref = `Du ${jourUTC(releve.depuis)} au ${jourUTC(releve.jusqua)}`;
  header(doc, "RELEVÉ DE COMPTE", ref);
  section(doc, "Titulaire du compte");
  row(doc, "Partenaire", partenaire.nom || "—");
  if (partenaire.email) row(doc, "E-mail", partenaire.email);
  row(doc, "Établi le", jourUTC(releve.genereLe));
  doc.moveDown(0.5);

  const L = doc.page.width - 80;
  const COL = { date: 40, libelle: 110, debit: 330, credit: 405, solde: 480 };
  const montant = (n, d) => (n ? fmtAmount(n, d) : "");
  const sautSiBesoin = (h = 18) => {
    if (doc.y + h > doc.page.height - 70) { footer(doc); doc.addPage(); header(doc, "RELEVÉ DE COMPTE", ref); }
  };
  const ligne = (cells, { gras = false, fond = null } = {}) => {
    sautSiBesoin();
    const y = doc.y;
    const hLib = doc.font(gras ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).heightOfString(nettoyer(cells.libelle), { width: 215 });
    const h = Math.max(16, hLib + 6);
    if (fond) doc.rect(40, y, L, h).fill(fond);
    doc.fillColor(NAVY).font(gras ? "Helvetica-Bold" : "Helvetica").fontSize(8.5);
    doc.text(nettoyer(cells.date), COL.date + 4, y + 4, { width: 66, lineBreak: false });
    doc.text(nettoyer(cells.libelle), COL.libelle, y + 4, { width: 215 });
    doc.text(nettoyer(cells.debit), COL.debit, y + 4, { width: 70, align: "right", lineBreak: false });
    doc.text(nettoyer(cells.credit), COL.credit, y + 4, { width: 70, align: "right", lineBreak: false });
    doc.text(nettoyer(cells.solde), COL.solde, y + 4, { width: doc.page.width - 40 - COL.solde - 4, align: "right", lineBreak: false });
    doc.y = y + h;
  };
  const court = (d) => jourUTC(d, false);

  if (!releve.devises?.length) {
    section(doc, "Mouvements");
    doc.fillColor(GRAY).fontSize(10).text("Aucun mouvement sur cette période.", 50, doc.y);
  }
  for (const c of releve.devises || []) {
    sautSiBesoin(80);
    section(doc, `Compte en ${unite(c.devise)}`);
    ligne({ date: "Date", libelle: "Opération", debit: "Débit", credit: "Crédit", solde: "Solde" }, { gras: true, fond: "#eef1f8" });
    ligne({ date: court(releve.depuis), libelle: "Solde d'ouverture", debit: "", credit: "", solde: solde(c.soldeOuverture, c.devise) }, { fond: LGRAY });
    for (const l of c.lignes) {
      ligne({ date: court(l.date), libelle: `${l.libelle}${l.reference ? ` (${l.reference})` : ""}`, debit: montant(l.debit, c.devise), credit: montant(l.credit, c.devise), solde: solde(l.solde, c.devise) });
    }
    sautSiBesoin(70); // totaux et solde final sur la même page
    ligne({ date: "", libelle: "Totaux de la période", debit: montant(c.totalDebit, c.devise), credit: montant(c.totalCredit, c.devise), solde: "" }, { gras: true, fond: LGRAY });
    doc.y += 4;
    sautSiBesoin(40);
    bandeau(doc, {
      couleur: c.soldeCloture > 0 ? BRAND : NAVY,
      gauche: c.soldeCloture > 0 ? "SOLDE DÛ À VIT AUTO" : c.soldeCloture < 0 ? "SOLDE EN VOTRE FAVEUR" : "COMPTE SOLDÉ",
      droite: solde(Math.abs(c.soldeCloture), c.devise),
    });
  }
  sautSiBesoin(30);
  doc.fontSize(8).fillColor(GRAY).text("Débit : factures émises. Crédit : règlements dont la réception a été constatée sur le compte de VIT AUTO (un virement déclaré mais pas encore vérifié n'y figure pas). Aucun montant n'est converti d'une devise à l'autre.", 40, doc.y + 4, { width: L });
  doc.fillColor(NAVY).fontSize(10);
  footer(doc);
}

export function generateRelevePDF(releve, partenaire, res) {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="releve-vit-auto-${new Date(releve.genereLe).toISOString().slice(0, 10)}.pdf"`);
  doc.pipe(res);
  drawReleve(doc, releve, partenaire);
  doc.end();
}

export function generateRelevePDFBuffer(releve, partenaire) {
  return buildPDFBuffer((doc) => drawReleve(doc, releve, partenaire));
}
