import { Router } from "express";
import { authenticate as protect, authorizeAdmin, requireAnyAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import logger from "../utils/logger.js";
import {
  vueClients, creerCampagneClient, modifierCampagneClient, statutCampagneClient, envoyerLotClient,
  apercuClient, testClient, reglerAutomatisation, desinscrireClient,
} from "../services/contactsClients.js";

// Contacts clients (CRM lot 5, 20/12/2026) : segments, campagnes et messages
// automatiques vers les clients inscrits. Même portée que le CRM Partenaires
// (suivi commercial) ; l'admin général passe toujours.
const router = Router();
const isAdmin = [protect, authorizeAdmin, requireAnyAdminScope("partners")];

// Erreurs métier (400/404/409/502) renvoyées telles quelles, le reste en 500.
const route = (nom, action) => async (req, res) => {
  try {
    res.json(await action(req));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    logger.error(`contactsClients ${nom}:`, err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Public, sans compte : le lien porte un jeton signé propre au client
// (page /desinscription?type=client, ou clic « se désabonner » de la messagerie).
router.post("/desinscription", route("desinscription", async (req) => {
  const id = req.query.id || req.body?.id;
  const t = req.query.t || req.body?.t;
  const r = await desinscrireClient(typeof id === "string" ? id : "", typeof t === "string" ? t : "");
  return { ok: true, deja: r.deja };
}));

router.get   ("/admin",                     isAdmin, route("vue", () => vueClients()));
router.post  ("/admin/apercu",              isAdmin, route("apercu", (req) => apercuClient({ cible: req.body?.cible, textes: req.body?.textes })));
router.post  ("/admin/test",                isAdmin, route("test", (req) => testClient({ textes: req.body?.textes }, req.user.id)));
router.patch ("/admin/automatiques/:cle",   isAdmin, route("automatique", async (req) => {
  const r = await reglerAutomatisation(String(req.params.cle), { actif: req.body?.actif, textes: req.body?.textes }, req.user.id);
  logger.info("contactsClients automatique", { admin: String(req.user.id), cle: r.cle, actif: r.actif });
  return r;
}));
router.post  ("/admin/campagnes",           isAdmin, route("creer", (req) => creerCampagneClient(req.body || {}, req.user.id)));
router.patch ("/admin/campagnes/:id",       isAdmin, validateObjectId(), route("modifier", (req) => modifierCampagneClient(req.params.id, req.body || {}, req.user.id)));
router.patch ("/admin/campagnes/:id/statut", isAdmin, validateObjectId(), route("statut", async (req) => {
  const doc = await statutCampagneClient(req.params.id, req.body?.statut, req.user.id);
  logger.info("contactsClients campagne statut", { admin: String(req.user.id), campagne: req.params.id, statut: doc.statut });
  return doc;
}));
router.post  ("/admin/campagnes/:id/envoyer", isAdmin, validateObjectId(), route("envoyer", (req) =>
  envoyerLotClient(req.params.id, { taille: req.body?.taille, adminId: req.user.id })));

export default router;
