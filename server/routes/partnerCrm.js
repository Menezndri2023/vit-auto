import { Router } from "express";
import { authenticate as protect, authorizeAdmin, requireGeneralAdmin, requireAnyAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import {
  adminList,
  adminStats,
  adminGetOne,
  adminCreate,
  adminUpdate,
  adminUpdateStatut,
  adminLink,
  adminDelete,
  adminAddEchange,
  adminImport,
  adminCampagneEtat,
  adminCampagneApercu,
  adminCampagneEnvoyer,
  adminCampagneAuto,
  adminCampagnesListe, adminCampagnesOptions, adminCampagnesModele, adminCampagnesApercu, adminCampagnesTest,
  adminCampagnesCreer, adminCampagnesModifier, adminCampagnesStatut, adminCampagnesEnvoyer,
  adminWhatsAppEtat, adminWhatsAppRegler, adminWhatsAppEnvoyer, adminWhatsAppRepondre, adminWhatsAppConversation,
  adminReponsesListe, adminReponsesMode, adminReponsesEnvoyer, adminReponsesIgnorer, adminReponsesRepondue,
  adminTableauBord,
  adminTaches,
  adminTachesCompteur,
  adminAContacter,
  adminSuivi,
  adminScript,
  adminHistorique,
  adminChercherComptes,
  desinscriptionPublique,
} from "../controllers/partnerCrmController.js";

const router = Router();

// Portée « partners » (Onboarding, certification, vérification, CRM — voir
// constants/adminScopes.js) : un admin KYC ou support n'a pas à lire le
// pipeline commercial. L'admin général passe toujours.
const isAdmin = [protect, authorizeAdmin, requireAnyAdminScope("partners")];

// Public, sans compte : le lien porte un jeton signé propre à la fiche.
router.post  ("/desinscription",      desinscriptionPublique);

router.get   ("/admin/list",          isAdmin, adminList);
// Avant « /admin/:id », qui sinon prendrait « campagne » pour un identifiant.
router.get   ("/admin/campagne",          isAdmin, adminCampagneEtat);
router.get   ("/admin/campagne/apercu",   isAdmin, adminCampagneApercu);
router.post  ("/admin/campagne/envoyer",  isAdmin, adminCampagneEnvoyer);
router.patch ("/admin/campagne/auto",     isAdmin, adminCampagneAuto);
router.get   ("/admin/campagne/whatsapp",         isAdmin, adminWhatsAppEtat);
router.patch ("/admin/campagne/whatsapp",         isAdmin, adminWhatsAppRegler);
router.post  ("/admin/campagne/whatsapp/envoyer", isAdmin, adminWhatsAppEnvoyer);
// Réponses des prospects aux campagnes (23/12/2026) : file, mode, envoi en un clic.
router.get   ("/admin/reponses",              isAdmin, adminReponsesListe);
router.patch ("/admin/reponses/mode",         isAdmin, adminReponsesMode);
router.post  ("/admin/reponses/:id/envoyer",  isAdmin, validateObjectId(), adminReponsesEnvoyer);
router.patch ("/admin/reponses/:id/ignorer",  isAdmin, validateObjectId(), adminReponsesIgnorer);
router.patch ("/admin/reponses/:id/repondue", isAdmin, validateObjectId(), adminReponsesRepondue); // déjà répondu par e-mail (25/12/2026)
// Campagnes créées dans l'admin (CRM lot 4).
router.get   ("/admin/campagnes",             isAdmin, adminCampagnesListe);
router.get   ("/admin/campagnes/options",     isAdmin, adminCampagnesOptions);
router.get   ("/admin/campagnes/modele",      isAdmin, adminCampagnesModele);
router.post  ("/admin/campagnes/apercu",      isAdmin, adminCampagnesApercu);
router.post  ("/admin/campagnes/test",        isAdmin, adminCampagnesTest);
router.post  ("/admin/campagnes",             isAdmin, adminCampagnesCreer);
router.patch ("/admin/campagnes/:id",         isAdmin, validateObjectId(), adminCampagnesModifier);
router.patch ("/admin/campagnes/:id/statut",  isAdmin, validateObjectId(), adminCampagnesStatut);
router.post  ("/admin/campagnes/:id/envoyer", isAdmin, validateObjectId(), adminCampagnesEnvoyer);
router.get   ("/admin/tableau-bord",      isAdmin, adminTableauBord);
router.get   ("/admin/taches",            isAdmin, adminTaches);
router.get   ("/admin/taches/compteur",   isAdmin, adminTachesCompteur);
router.get   ("/admin/a-contacter",       isAdmin, adminAContacter);
router.get   ("/admin/comptes",           isAdmin, adminChercherComptes);
router.get   ("/admin/stats",         isAdmin, adminStats);
router.get   ("/admin/:id",           isAdmin, validateObjectId(), adminGetOne);
router.post  ("/admin",               isAdmin, adminCreate);
router.post  ("/admin/import",        isAdmin, adminImport);
router.patch ("/admin/:id",           isAdmin, validateObjectId(), adminUpdate);
router.patch ("/admin/:id/statut",    isAdmin, validateObjectId(), adminUpdateStatut);
router.patch ("/admin/:id/link",      isAdmin, validateObjectId(), adminLink);
router.get   ("/admin/:id/historique", isAdmin, validateObjectId(), adminHistorique);
router.post  ("/admin/:id/suivi",     isAdmin, validateObjectId(), adminSuivi);
router.get   ("/admin/:id/script",    isAdmin, validateObjectId(), adminScript); // script d'appel (30/12/2026)
router.post  ("/admin/:id/echanges",  isAdmin, validateObjectId(), adminAddEchange);
router.get   ("/admin/:id/whatsapp",          isAdmin, validateObjectId(), adminWhatsAppConversation);
router.post  ("/admin/:id/whatsapp/repondre", isAdmin, validateObjectId(), adminWhatsAppRepondre);
// Suppression réservée au super admin — nettoyage de doublons, pas un usage courant.
// Suppression d'un prospect : action irréversible réservée à
// l'administrateur général (requireGeneralAdmin exprime cette intention
// directement, au lieu de passer "super_admin" comme un domaine parmi les
// autres — ce n'est pas un domaine, c'est un niveau).
router.delete("/admin/:id", protect, authorizeAdmin, requireGeneralAdmin, validateObjectId(), adminDelete);

export default router;
