import express from "express";
import { authenticate } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import logger from "../utils/logger.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { uploadImage, uploadDocument, signedDocumentUrl, FOLDERS } from "../config/imagekit.js";
import DocumentPartenaire from "../models/DocumentPartenaire.js";
import {
  emettre, lireAvecDroits, documentsDeReservation, documentsDeSource, envoyerBrouillon, signer, annuler,
  lireProfil, majProfil, mesDocuments, exportComptable,
} from "../services/documentsPro/documentsPro.js";
import { contratLocationPDF, facturePDF, documentGeneriquePDF, annexerModele, verifierModelePDF } from "../utils/pdfDocumentsPro.js";

// Documents pro (lots 1 à 3, 2026-11-30) : documents du partenaire à son
// client. Voir services/documentsPro/documentsPro.js et catalogue.js.
const router = express.Router();
router.use(authenticate);

const repondre = (res, r, cle = "document") => {
  if (r.statut >= 400) {
    const { statut, ...corps } = r;
    return res.status(statut).json(corps);
  }
  return res.status(r.statut).json(r[cle] !== undefined ? { [cle]: r[cle], ...(r.droits ? { droits: r.droits } : {}) } : r);
};
const garde = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) { logger.error("documentsPro:", err); res.status(500).json({ message: "Erreur serveur." }); }
};

// Téléchargement borné d'un fichier privé (modèle de contrat, photos).
async function telecharger(url, { max = 3_500_000, delai = 6000 } = {}) {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), delai);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length <= max ? buf : null;
  } catch { return null; }
}

router.get("/profil", garde(async (req, res) => {
  const { statut, ...r } = await lireProfil(req.user);
  res.status(statut).json(r);
}));

router.put("/profil", garde(async (req, res) => {
  const televerserLogo = async (dataUri) => {
    const v = validateImageDataUri(dataUri, 1_000_000);
    if (!v.ok) return null;
    const up = await uploadImage(dataUri, { folder: FOLDERS.partners, fileName: `logo_${req.user._id}` });
    return up?.url || null;
  };
  // Contrat du partenaire : PDF vérifié AVANT tout téléversement, rangé dans
  // le dossier privé des documents de réservation.
  const televerserModele = async (dataUri) => {
    const m = /^data:application\/pdf;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUri || ""));
    if (!m) return { message: "Le contrat doit être un fichier PDF." };
    const buffer = Buffer.from(m[1], "base64");
    const v = await verifierModelePDF(buffer);
    if (!v.ok) return { message: v.message };
    const up = await uploadDocument(dataUri, `${FOLDERS.bookingDocs}/contrats`, `contrat_${req.user._id}.pdf`);
    return up?.url ? { url: up.url, pages: v.pages } : { message: "Téléversement impossible pour le moment : réessayez." };
  };
  const r = await majProfil(req.user, req.body || {}, { televerserLogo, televerserModele });
  if (r.statut >= 400) return repondre(res, r);
  res.json({ profil: r.profil, manque: r.manque });
}));

router.get("/mes-documents", garde(async (req, res) => {
  const r = await mesDocuments(req.user, { limite: req.query.limite });
  res.json({ documents: r.documents });
}));

router.get("/export-comptable", garde(async (req, res) => {
  const r = await exportComptable(req.user, { du: req.query.du, au: req.query.au });
  if (r.statut >= 400) return repondre(res, r);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="registre-documents-${req.query.du || "debut"}-${req.query.au || "aujourdhui"}.csv"`);
  res.send(r.csv);
}));

router.get("/reservation/:id", validateObjectId(), garde(async (req, res) => {
  const { statut, ...r } = await documentsDeReservation(req.params.id, req.user);
  res.status(statut).json(r);
}));
// Demande d'achat (vente) et dossier d'import.
router.get("/source/:kind/:id", validateObjectId(), garde(async (req, res) => {
  if (!["booking", "lead", "ie"].includes(req.params.kind)) return res.status(400).json({ message: "Source inconnue." });
  const { statut, ...r } = await documentsDeSource(req.params.kind, req.params.id, req.user);
  res.status(statut).json(r);
}));

// Émission générique : { type, source: { kind, id }, ...champs }.
router.post("/emission", garde(async (req, res) => {
  const { type, source, ...corps } = req.body || {};
  repondre(res, await emettre({ type, source, user: req.user, corps }));
}));
// Lot 1, conservés.
router.post("/contrats", garde(async (req, res) => {
  repondre(res, await emettre({ type: "contrat_location", bookingId: req.body?.bookingId, user: req.user, corps: req.body || {} }));
}));
router.post("/factures", garde(async (req, res) => {
  repondre(res, await emettre({ type: "facture", bookingId: req.body?.bookingId, user: req.user, corps: req.body || {} }));
}));

router.post("/:id/envoi", validateObjectId(), garde(async (req, res) => {
  repondre(res, await envoyerBrouillon(req.params.id, req.user));
}));
router.post("/:id/signature", validateObjectId(), garde(async (req, res) => {
  repondre(res, await signer({ documentId: req.params.id, user: req.user, image: req.body?.signature, ip: req.ip, userAgent: req.headers["user-agent"] }));
}));
router.post("/:id/annulation", validateObjectId(), garde(async (req, res) => {
  repondre(res, await annuler({ documentId: req.params.id, user: req.user, motif: req.body?.motif }));
}));
router.post("/:id/avoir", validateObjectId(), garde(async (req, res) => {
  repondre(res, await emettre({ type: "avoir", user: req.user, corps: { ...(req.body || {}), factureId: req.params.id } }));
}));

const NOM_FICHIER = {
  contrat_location: "contrat", etat_des_lieux: "etat-des-lieux", facture: "facture", avoir: "avoir", devis: "devis",
  bon_livraison: "bon-de-livraison", ordre_mission: "ordre-de-mission", decharge: "decharge", bon_commande: "bon-de-commande",
  recu_acompte: "recu-acompte", proforma: "proforma", mandat_import: "mandat-importation", liste_colisage: "liste-de-colisage",
};

router.get("/:id/pdf", validateObjectId(), garde(async (req, res) => {
  const r = await lireAvecDroits(req.params.id, req.user);
  if (r.statut >= 400) return repondre(res, r);
  const d = r.document;
  const signatureImage = d.statut === "signe" ? d.signature?.image : null;
  let pdf;
  if (d.type === "facture" || d.type === "avoir") pdf = await facturePDF(d);
  else if (d.type === "contrat_location") {
    pdf = await contratLocationPDF(d, { signatureImage });
    if (d.modeleUrl) {
      const modele = await telecharger(signedDocumentUrl(d.modeleUrl));
      if (!modele) return res.status(503).json({ message: "Les conditions générales du loueur sont momentanément indisponibles : réessayez dans un instant." });
      pdf = await annexerModele(pdf, modele);
    }
  } else {
    const photos = [];
    for (const url of (d.objet?.photos || []).slice(0, 12)) {
      const buf = await telecharger(signedDocumentUrl(url, { largeur: 600 }), { max: 1_500_000, delai: 4000 });
      if (buf) photos.push(buf);
    }
    pdf = await documentGeneriquePDF(d, { signatureImage, photos });
  }
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${NOM_FICHIER[d.type] || "document"}-${d.numero}.pdf"`);
  res.send(pdf);
}));

// Lecture de la fiche (sans l'image de signature).
router.get("/:id", validateObjectId(), garde(async (req, res) => {
  const r = await lireAvecDroits(req.params.id, req.user);
  if (r.statut >= 400) return repondre(res, r);
  const { signature, ...doc } = r.document;
  res.json({ document: { ...doc, signature: signature ? { ip: signature.ip, userAgent: signature.userAgent } : null }, role: r.role });
}));

export { DocumentPartenaire };
export default router;
