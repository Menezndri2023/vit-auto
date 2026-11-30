import express from "express";
import { authenticate } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import logger from "../utils/logger.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { uploadImage, FOLDERS } from "../config/imagekit.js";
import DocumentPartenaire from "../models/DocumentPartenaire.js";
import {
  emettre, lireAvecDroits, documentsDeReservation, envoyerBrouillon, signer, annuler,
  lireProfil, majProfil, mesDocuments,
} from "../services/documentsPro/documentsPro.js";
import { contratLocationPDF, facturePDF } from "../utils/pdfDocumentsPro.js";

// Documents pro (2026-11-30) : contrat de location et facture du partenaire à
// son client. Voir services/documentsPro/documentsPro.js.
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
  const r = await majProfil(req.user, req.body || {}, { televerserLogo });
  if (r.statut >= 400) return repondre(res, r);
  res.json({ profil: r.profil, manque: r.manque });
}));

router.get("/mes-documents", garde(async (req, res) => {
  const r = await mesDocuments(req.user, { limite: req.query.limite });
  res.json({ documents: r.documents });
}));

router.get("/reservation/:id", validateObjectId(), garde(async (req, res) => {
  const { statut, ...r } = await documentsDeReservation(req.params.id, req.user);
  res.status(statut).json(r);
}));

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

router.get("/:id/pdf", validateObjectId(), garde(async (req, res) => {
  const r = await lireAvecDroits(req.params.id, req.user);
  if (r.statut >= 400) return repondre(res, r);
  const d = r.document;
  const pdf = d.type === "facture"
    ? await facturePDF(d)
    : await contratLocationPDF(d, { signatureImage: d.statut === "signe" ? d.signature?.image : null });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${d.type === "facture" ? "facture" : "contrat"}-${d.numero}.pdf"`);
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
