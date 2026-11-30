// PDF des documents pro (2026-11-30) : contrat de location et facture émis AU
// NOM du partenaire. En-tête à son identité (et à son logo s'il l'a fourni) ;
// VIT AUTO n'apparaît qu'en pied de page, comme outil d'édition — jamais comme
// partie, jamais avec sa commission.
import PDFDocument from "pdfkit";

const NAVY = "#0f1b3f";
const GRAY = "#64748b";
const LGRAY = "#f8fafc";
const LIGNE = "#e2e8f0";

const propre = (t) => String(t ?? "")
  .replace(/[\u202f\u00a0]/g, " ")   // espaces insécables : Helvetica les dessine « / »
  .replace(/\s*→\s*/g, " au ")
  .replace(/[←-⇿⌀-⏿☀-➿]|️|‍|[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")
  .trim();
const date = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const dateHeure = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const SYMB = { MAD: "DH", XOF: "FCFA", EUR: "EUR", USD: "USD" };
export function montant(n, devise) {
  const x = Number(n || 0);
  const entier = Math.abs(x - Math.round(x)) < 0.005;
  const t = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: entier ? 0 : 2, maximumFractionDigits: 2 }).format(x).replace(/\u202f|\u00a0/g, " ");
  return `${t} ${SYMB[devise] || devise || ""}`.trim();
}

async function logoBuffer(url) {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length < 1_500_000 ? buf : null;
  } catch { return null; }
}

function enTete(doc, d, titre, logo) {
  const e = d.emetteur || {};
  const y0 = 36;
  let x = 40;
  if (logo) {
    try { doc.image(logo, 40, y0, { fit: [70, 50] }); x = 120; } catch { /* image illisible */ }
  }
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(14).text(propre(e.raisonSociale || e.nom || "Partenaire"), x, y0, { width: 260 });
  doc.font("Helvetica").fontSize(8).fillColor(GRAY);
  const lignes = [
    [e.formeJuridique, e.adresse, e.ville].filter(Boolean).join(" · "),
    [e.telephone, e.email].filter(Boolean).join(" · "),
    [e.ice && `ICE ${e.ice}`, e.identifiantFiscal && `IF ${e.identifiantFiscal}`, e.rc && `RC ${e.rc}`, e.patente && `Patente ${e.patente}`].filter(Boolean).join(" · "),
  ].filter(Boolean);
  for (const l of lignes) doc.text(propre(l), x, doc.y + 1, { width: 280 });
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(13).text(titre, 330, y0, { width: doc.page.width - 370, align: "right" });
  doc.font("Helvetica").fontSize(9).fillColor(GRAY)
    .text(`N° ${d.numero}`, 330, y0 + 20, { width: doc.page.width - 370, align: "right" })
    .text(`Émis le ${date(d.envoyeLe || d.createdAt)}`, 330, y0 + 32, { width: doc.page.width - 370, align: "right" });
  doc.y = Math.max(doc.y, y0 + 62) + 10;
  doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor(LIGNE).lineWidth(1).stroke();
  doc.y += 10;
}

function titreSection(doc, t) {
  if (doc.y > doc.page.height - 140) doc.addPage();
  const y = doc.y;
  doc.rect(40, y, doc.page.width - 80, 20).fill(LGRAY);
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9.5).text(propre(t).toUpperCase(), 48, y + 6, { lineBreak: false });
  doc.y = y + 26;
}
function ligne(doc, libelle, valeur) {
  const y = doc.y;
  doc.fillColor(GRAY).font("Helvetica").fontSize(9).text(propre(libelle), 48, y, { width: 170 });
  const h1 = doc.y;
  doc.fillColor(NAVY).font("Helvetica-Bold").text(propre(valeur) || "—", 225, y, { width: doc.page.width - 270 });
  doc.y = Math.max(doc.y, h1) + 3;
}

function piedDePage(doc, d) {
  const marge = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  const y = doc.page.height - 40;
  doc.moveTo(40, y).lineTo(doc.page.width - 40, y).strokeColor(LIGNE).stroke();
  doc.fillColor(GRAY).font("Helvetica").fontSize(7)
    .text(`Document émis par ${propre(d.emetteur?.raisonSociale || d.emetteur?.nom || "le partenaire")} via VIT AUTO (vit-auto.com). VIT AUTO fournit l'outil d'édition et n'est pas partie à ce document.`,
      40, y + 6, { width: doc.page.width - 80, align: "center" });
  doc.page.margins.bottom = marge;
}

function construire(builder) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const morceaux = [];
    doc.on("data", (c) => morceaux.push(c));
    doc.on("end", () => resolve(Buffer.concat(morceaux)));
    doc.on("error", reject);
    Promise.resolve(builder(doc)).then(() => doc.end(), reject);
  });
}

function parties(doc, d, libEmetteur, libDestinataire) {
  const e = d.emetteur || {}, c = d.destinataire || {};
  const largeur = (doc.page.width - 90) / 2;
  const y = doc.y;
  doc.rect(40, y, largeur, 84).fill(LGRAY);
  doc.rect(50 + largeur, y, largeur, 84).fill(LGRAY);
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(8.5).text(libEmetteur, 48, y + 6).text(libDestinataire, 58 + largeur, y + 6);
  doc.font("Helvetica").fontSize(8.5).fillColor("#334155");
  doc.text(propre([e.raisonSociale || e.nom, e.adresse, e.ville, e.telephone].filter(Boolean).join("\n")), 48, y + 20, { width: largeur - 16 });
  doc.text(propre([
    c.nom, c.telephone, c.email,
    c.pieceNumero && `${(c.pieceType || "pièce").toUpperCase()} : ${c.pieceNumero}`,
    c.permisNumero && `Permis : ${c.permisNumero}`,
  ].filter(Boolean).join("\n")), 58 + largeur, y + 20, { width: largeur - 16 });
  doc.y = y + 94;
}

// ── Contrat de location ──────────────────────────────────────────────────────
export async function contratLocationPDF(d, { signatureImage = null } = {}) {
  const logo = await logoBuffer(d.emetteur?.logo);
  return construire((doc) => {
    enTete(doc, d, d.modeleUrl ? "CONTRAT DE LOCATION — CONDITIONS PARTICULIÈRES" : "CONTRAT DE LOCATION", logo);
    parties(doc, d, "LE LOUEUR", "LE LOCATAIRE");

    titreSection(doc, "Véhicule loué");
    ligne(doc, "Véhicule", d.objet?.designation);
    ligne(doc, "Immatriculation", d.objet?.immatriculation);
    if (d.objet?.couleur) ligne(doc, "Couleur", d.objet.couleur);
    ligne(doc, "Kilométrage au départ", d.objet?.kilometrageDepart != null ? `${Number(d.objet.kilometrageDepart).toLocaleString("fr-FR")} km` : null);
    ligne(doc, "Carburant au départ", d.objet?.carburantDepart);

    titreSection(doc, "Durée et lieux");
    ligne(doc, "Départ", `${dateHeure(d.objet?.debut)}${d.objet?.lieuDepart ? ` — ${d.objet.lieuDepart}` : ""}`);
    ligne(doc, "Retour", `${dateHeure(d.objet?.fin)}${d.objet?.lieuRetour ? ` — ${d.objet.lieuRetour}` : ""}`);
    if (d.objet?.jours) ligne(doc, "Durée", `${d.objet.jours} jour(s)`);

    titreSection(doc, "Prix");
    for (const l of d.lignes || []) ligne(doc, l.libelle, `${l.quantite} × ${montant(l.prixUnitaire, d.devise)}${d.tauxTva ? " HT" : ""}`);
    if (d.tauxTva) ligne(doc, `TVA ${d.tauxTva} %`, montant(d.montantTva, d.devise));
    ligne(doc, "Total de la location", montant(d.totalTTC, d.devise) + (d.tauxTva ? " TTC" : ""));
    ligne(doc, "Caution (restituée au retour, hors total)", montant(d.caution, d.devise));

    titreSection(doc, "Conditions");
    doc.fillColor("#334155").font("Helvetica").fontSize(8.5);
    (d.clauses || []).forEach((c, i) => { doc.text(`${i + 1}. ${propre(c)}`, 48, doc.y, { width: doc.page.width - 96, align: "justify" }); doc.y += 2; });
    doc.y += 8;

    cadresSignature(doc, d, "LE LOUEUR (signature et cachet)", "LE LOCATAIRE", signatureImage);
    piedDePage(doc, d);
  });
}

// ── Facture ──────────────────────────────────────────────────────────────────
export async function facturePDF(d) {
  const logo = await logoBuffer(d.emetteur?.logo);
  return construire((doc) => {
    const titre = d.type === "avoir" ? "AVOIR" : "FACTURE";
    enTete(doc, d, d.statut === "annule" ? `${titre} (ANNULÉ${d.type === "avoir" ? "" : "E"})` : titre, logo);
    parties(doc, d, "ÉMETTEUR", "CLIENT");
    for (const r of d.objet?.details || []) {
      doc.fillColor(GRAY).font("Helvetica").fontSize(8.5).text(`${propre(r.libelle)} : ${propre(r.valeur)}`, 40, doc.y);
    }
    if ((d.objet?.details || []).length) doc.y += 6;
    if (d.objet?.debut) {
      doc.fillColor(GRAY).font("Helvetica").fontSize(8.5)
        .text(`Prestation : ${propre(d.objet?.designation)} — du ${date(d.objet.debut)}${d.objet?.fin ? ` au ${date(d.objet.fin)}` : ""}`, 40, doc.y);
      doc.y += 8;
    }

    const x = [48, 300, 360, 450];
    const y = doc.y;
    doc.rect(40, y, doc.page.width - 80, 20).fill(NAVY);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8.5)
      .text("Désignation", x[0], y + 6).text("Qté", x[1], y + 6).text(d.tauxTva ? "PU HT" : "Prix unitaire", x[2], y + 6).text(d.tauxTva ? "Montant HT" : "Montant", x[3], y + 6);
    doc.y = y + 26;
    for (const l of d.lignes || []) {
      const yl = doc.y;
      doc.fillColor(NAVY).font("Helvetica").fontSize(8.5).text(propre(l.libelle), x[0], yl, { width: 245 });
      const h = doc.y;
      doc.text(String(l.quantite), x[1], yl).text(montant(l.prixUnitaire, d.devise), x[2], yl).text(montant(l.montant, d.devise), x[3], yl);
      doc.y = Math.max(h, doc.y) + 4;
      doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor(LIGNE).stroke();
      doc.y += 4;
    }
    doc.y += 6;
    const total = (lib, val, gras = false) => {
      const yt = doc.y;
      doc.fillColor(gras ? NAVY : GRAY).font(gras ? "Helvetica-Bold" : "Helvetica").fontSize(gras ? 10.5 : 9)
        .text(lib, 300, yt).text(val, x[3], yt);
      doc.y = yt + (gras ? 18 : 14);
    };
    if (d.tauxTva) {
      total("Total HT", montant(d.totalHT, d.devise));
      total(`TVA ${d.tauxTva} %`, montant(d.montantTva, d.devise));
      total("Total TTC", montant(d.totalTTC, d.devise), true);
    } else {
      total("Total", montant(d.totalTTC, d.devise), true);
      doc.fillColor(GRAY).font("Helvetica").fontSize(7.5).text("TVA non applicable — émetteur non assujetti.", 300, doc.y);
      doc.y += 10;
    }
    doc.y += 10;
    doc.fillColor(GRAY).font("Helvetica").fontSize(8)
      .text(d.type === "avoir"
        ? "Avoir émis par le partenaire, à déduire de la facture d'origine ou à rembourser directement par lui. VIT AUTO n'encaisse ni ne rembourse aucune somme pour le compte du partenaire."
        : "Facture émise par le partenaire, réglée directement auprès de lui. VIT AUTO n'encaisse aucune somme pour le compte du partenaire.", 40, doc.y, { width: doc.page.width - 80 });
    if (d.tauxChange) doc.text(`Montants convertis depuis la réservation au taux VIT AUTO du jour (taux appliqué : ${d.tauxChange}).`, 40, doc.y + 2, { width: doc.page.width - 80 });
    if (d.mentions) doc.text(propre(d.mentions), 40, doc.y + 4, { width: doc.page.width - 80 });
    if (d.statut === "annule") doc.fillColor("#b91c1c").font("Helvetica-Bold").text(`Annulée le ${date(d.annuleLe)} : ${propre(d.motifAnnulation)}`, 40, doc.y + 8);
    piedDePage(doc, d);
  });
}

// ── Cadres de signature (commun aux documents signables) ─────────────────────
function cadresSignature(doc, d, gauche, droite, signatureImage) {
  if (doc.y > doc.page.height - 150) doc.addPage();
  const y = doc.y;
  const l = (doc.page.width - 90) / 2;
  doc.rect(40, y, l, 80).strokeColor(LIGNE).stroke();
  doc.rect(50 + l, y, l, 80).stroke();
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(8.5).text(gauche, 48, y + 6).text(droite, 58 + l, y + 6);
  if (signatureImage) {
    try {
      doc.image(Buffer.from(signatureImage.replace(/^data:image\/\w+;base64,/, ""), "base64"), 58 + l, y + 18, { fit: [l - 20, 40] });
    } catch { /* signature illisible */ }
    doc.fillColor(GRAY).font("Helvetica").fontSize(7).text(`Signé électroniquement le ${dateHeure(d.signeLe)}`, 58 + l, y + 64);
  } else {
    doc.fillColor(GRAY).font("Helvetica-Oblique").fontSize(8).text("Lu et approuvé", 58 + l, y + 40);
  }
  doc.y = y + 90;
}

// Titres, intitulés des parties et cadres de signature de chaque type.
const MISE_EN_PAGE = {
  etat_des_lieux: { titre: (d) => `ÉTAT DES LIEUX — ${d.objet?.phase === "retour" ? "RETOUR" : "DÉPART"}`, parties: ["LE LOUEUR", "LE LOCATAIRE"], signature: ["LE LOUEUR", "LE LOCATAIRE"] },
  devis: { titre: () => "DEVIS", parties: ["LE VENDEUR", "LE CLIENT"] },
  bon_livraison: { titre: () => "BON DE LIVRAISON", parties: ["L'EXPÉDITEUR", "LE DESTINATAIRE"], signature: ["L'EXPÉDITEUR", "LE DESTINATAIRE (réception)"] },
  ordre_mission: { titre: () => "ORDRE DE MISSION", parties: ["LE PRESTATAIRE", "LE CLIENT"] },
  decharge: { titre: () => "DÉCHARGE DE RESPONSABILITÉ", parties: ["L'ORGANISATEUR", "LE PARTICIPANT"], signature: ["L'ORGANISATEUR", "LE PARTICIPANT"] },
  bon_commande: { titre: () => "BON DE COMMANDE", parties: ["LE VENDEUR", "L'ACHETEUR"], signature: ["LE VENDEUR (signature et cachet)", "L'ACHETEUR"] },
  recu_acompte: { titre: () => "REÇU D'ACOMPTE", parties: ["LE VENDEUR", "L'ACHETEUR"] },
  proforma: { titre: () => "FACTURE PROFORMA", parties: ["LE VENDEUR", "L'ACHETEUR"] },
  mandat_import: { titre: () => "MANDAT D'IMPORTATION", parties: ["LE MANDATAIRE", "LE MANDANT"], signature: ["LE MANDATAIRE", "LE MANDANT"] },
  liste_colisage: { titre: () => "LISTE DE COLISAGE", parties: ["L'EXPÉDITEUR", "LE DESTINATAIRE"] },
};

/**
 * Document générique (lots 2-3) : rubriques figées, lignes de prix s'il y en
 * a, textes standard, photos (état des lieux), cadres de signature.
 * `photos` : tampons JPEG/PNG déjà téléchargés par l'appelant.
 */
export async function documentGeneriquePDF(d, { signatureImage = null, photos = [] } = {}) {
  const logo = await logoBuffer(d.emetteur?.logo);
  const m = MISE_EN_PAGE[d.type] || { titre: () => "DOCUMENT", parties: ["ÉMETTEUR", "DESTINATAIRE"] };
  return construire((doc) => {
    enTete(doc, d, `${m.titre(d)}${d.statut === "annule" ? " (ANNULÉ)" : ""}`, logo);
    parties(doc, d, m.parties[0], m.parties[1]);

    let rubrique = null;
    for (const r of d.objet?.details || []) {
      if (r.rubrique !== rubrique) { titreSection(doc, r.rubrique || "Objet"); rubrique = r.rubrique; }
      ligne(doc, r.libelle, r.valeur);
    }

    if ((d.lignes || []).length && d.type !== "bon_commande") {
      titreSection(doc, d.type === "recu_acompte" ? "Montant" : "Prix");
      for (const l of d.lignes) ligne(doc, l.libelle, `${l.quantite} × ${montant(l.prixUnitaire, d.devise)}${d.tauxTva ? " HT" : ""}`);
      if (d.tauxTva) ligne(doc, `TVA ${d.tauxTva} %`, montant(d.montantTva, d.devise));
      ligne(doc, "Total", montant(d.totalTTC, d.devise) + (d.tauxTva ? " TTC" : ""));
      if (d.tauxChange) ligne(doc, "Conversion", `au taux VIT AUTO du jour (taux appliqué : ${d.tauxChange})`);
    }

    if (photos.length) {
      titreSection(doc, "Photos horodatées");
      const largeur = (doc.page.width - 80 - 20) / 3;
      let x = 40, y = doc.y;
      photos.forEach((p, i) => {
        if (y + largeur * 0.75 > doc.page.height - 60) { doc.addPage(); y = doc.y; }
        try { doc.image(p, x, y, { fit: [largeur, largeur * 0.75], align: "center", valign: "center" }); } catch { /* photo illisible */ }
        doc.rect(x, y, largeur, largeur * 0.75).strokeColor(LIGNE).stroke();
        x += largeur + 10;
        if ((i + 1) % 3 === 0) { x = 40; y += largeur * 0.75 + 10; }
      });
      doc.y = y + (photos.length % 3 ? largeur * 0.75 + 10 : 0);
      doc.x = 40;
    }

    if ((d.clauses || []).length) {
      titreSection(doc, "Conditions");
      doc.fillColor("#334155").font("Helvetica").fontSize(8.5);
      d.clauses.forEach((c, i) => { doc.text(`${i + 1}. ${propre(c)}`, 48, doc.y, { width: doc.page.width - 96, align: "justify" }); doc.y += 2; });
      doc.y += 8;
    }
    if (d.statut === "annule") {
      doc.fillColor("#b91c1c").font("Helvetica-Bold").fontSize(9).text(`Annulé le ${date(d.annuleLe)} : ${propre(d.motifAnnulation)}`, 40, doc.y);
      doc.y += 8;
    }
    if (m.signature) cadresSignature(doc, d, m.signature[0], m.signature[1], signatureImage);
    piedDePage(doc, d);
  });
}

/**
 * Contrat téléversé (Business) : la page de conditions particulières remplie
 * par VIT AUTO, suivie du PDF du partenaire. Si le modèle est illisible ou
 * injoignable, rien n'est envoyé à moitié : l'appelant reçoit une erreur.
 */
export async function annexerModele(pdfConditions, modeleBuffer) {
  const { PDFDocument: PdfLib } = await import("pdf-lib");
  const sortie = await PdfLib.load(pdfConditions);
  const modele = await PdfLib.load(modeleBuffer);
  const pages = await sortie.copyPages(modele, modele.getPageIndices());
  for (const p of pages) sortie.addPage(p);
  return Buffer.from(await sortie.save());
}

/** Vérifie un PDF téléversé : signature %PDF, lisible, non chiffré, 30 pages au plus. */
export async function verifierModelePDF(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100 || buffer.length > 3_000_000) return { ok: false, message: "Le contrat doit être un PDF de 3 Mo au plus." };
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, message: "Ce fichier n'est pas un PDF." };
  try {
    const { PDFDocument: PdfLib } = await import("pdf-lib");
    const p = await PdfLib.load(buffer);
    const pages = p.getPageCount();
    if (pages < 1 || pages > 30) return { ok: false, message: "Le contrat doit compter de 1 à 30 pages." };
    return { ok: true, pages };
  } catch (e) {
    return { ok: false, message: /encrypt/i.test(e.message) ? "Ce PDF est protégé par un mot de passe : enregistrez-en une version non protégée." : "Ce PDF est illisible." };
  }
}
