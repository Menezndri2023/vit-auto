import Ico from "../components/Icone/Ico";
import ChoixDansListe from "../components/ChoixDansListe/ChoixDansListe";
import { villesDuPays, zonesProposees } from "../constants/villes";
import DemarragePartenaire from "../components/DemarragePartenaire/DemarragePartenaire";
import MissionsChauffeur from "../components/MissionsChauffeur/MissionsChauffeur";
import BandeauValidation from "../components/BandeauValidation/BandeauValidation";
import { FileSpreadsheet, Star, RefreshCw, LayoutDashboard, ClipboardList, Target, Sailboat, Wrench, CarFront, Building2, CalendarDays, Users, Wallet, Ticket, Hourglass, Rocket, Flag, Banknote, AlertTriangle, Baby, Ban, BarChart3, Bell, BookOpen, Briefcase, Camera, Car, CheckCircle2, Clock, Compass, CreditCard, DollarSign, FileText, Globe, Hand, HandCoins, Handshake, IdCard, Inbox, Landmark, Mail, MailOpen, MapPin, MessageCircle, MessageSquare, Navigation, OctagonAlert, Package, PenLine, Pencil, Phone, Plane, Plus, Radio, Receipt, Repeat, Route, Save, Search, Settings, Shield, Ship, Snowflake, Sprout, Sun, Tag, Timer, Trash2, TrendingUp, Trophy, Truck, UserRound, Waves, XCircle, Zap, Pause, Play, Lock, Store, KeyRound, LifeBuoy, UsersRound } from "lucide-react";
import BandeauActivation from "../components/BandeauActivation/BandeauActivation";
import { useEffect, useState, useMemo, useCallback, useRef, lazy, Suspense } from "react";
import { useOngletVisible } from "../hooks/useOngletVisible";
import { useAuth } from "../context/AuthContext";
import { ETAPES_CHAUFFEUR, tropTot } from "../constants/parcoursChauffeur";
import SuiviLivraison from "../components/SuiviLivraison/SuiviLivraison";
import IntervenantMission from "../components/IntervenantMission/IntervenantMission";
import { SaisieCodeRemise } from "../components/ControleService/ControleService";
import DocumentsReservation from "../components/DocumentsPro/DocumentsReservation";
import EspaceDocuments from "../components/DocumentsPro/EspaceDocuments";
import InviterAvis from "../components/InviterAvis/InviterAvis";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import ChampMontant, { SymboleDevise } from "../components/ChampMontant/ChampMontant";
import { convertirSaisie, deviseDeSaisie, montantDeSaisie } from "../utils/saisieDevise";
import { COUNTRIES_ALL, CURRENCIES as IE_CURRENCIES, getCountryFlag } from "../data/autocomplete";
import { useToast } from "../context/ToastContext";
import { useSocket } from "../context/SocketContext";
import { useChat } from "../context/ChatContext";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PAYMENTS_ENABLED_FALLBACK, PAYMENTS_DISABLED_NOTICE } from "../config/featureFlags";
import { achatsNumeriquesPermis, MESSAGE_ACHAT_HORS_APP } from "../utils/achatsNumeriques";
// Palier de la mise en avant incluse dans un plan (server/constants/subscriptionPlans.js INCLUDED_BOOST_TIER).
const TIER_BOOST_INCLUS = "7d";
import PartnerCalendar from "../components/PartnerCalendar/PartnerCalendar";
import PartnerBusinessManager from "../components/PartnerBusinessManager/PartnerBusinessManager";
import PartnerOpportunities from "../components/PartnerOpportunities/PartnerOpportunities";
import { libelleDureeChauffeur } from "../constants/chauffeur";
import { statutEcheance, LIBELLE_ECHEANCE, COULEUR_ECHEANCE } from "../constants/echeancier";
import { geocodeAddress } from "../utils/geo";
import { noterOuvertureEspace } from "../utils/mesureEspace";
import { PARTNER_CANCEL_REASONS } from "../constants/bookingCancelReasons";
import { LICENSE_CATEGORIES, LICENSE_CATEGORY_LABELS } from "../constants/licenseCategories";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, ACTIVITY_PRICE_UNITS, isWeatherDependent } from "../constants/activityTypes";
import { PART_CATEGORY_LABELS, PART_CATEGORY_ICONS, PART_CONDITIONS, PART_CONDITION_LABELS, PART_SALE_MODE_LABELS, PART_SHIPPING_MODES, PART_SHIPPING_MODE_LABELS } from "../constants/spareParts";
import { estUniquementLoisirs, estUniquementPieces, couvreSecteur, ENTITY_TYPE_LABELS } from "../constants/partnerTaxonomy";
import { ongletsDuPartenaire, TOUS_LES_ONGLETS, LIBELLES_PAR_METIER, ONGLETS_OUTILS_PRO, outilsProDuPartenaire } from "../constants/espacePartenaire";
// Groupe « Outils Pro » (un seul espace partenaire, 01/01/2027) : chargé à
// l'ouverture d'un de ses onglets seulement.
const OutilsProEspace = lazy(() => import("../components/OutilsProEspace/OutilsProEspace.jsx"));
import ATraiter from "../components/ATraiter/ATraiter";

const TOUS_ONGLETS_CONNUS = new Set([...TOUS_LES_ONGLETS, ...ONGLETS_OUTILS_PRO]);
import PartnerSectors from "../components/PartnerSectors/PartnerSectors";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu, pluriel } from "../utils/localeLangue";
import { ecrirePrefillActivite, ecrirePrefill, ecrireBrouillonChauffeur, brouillonEnCours } from "../utils/brouillonImport";
import { MODELE_IMPORT_CHAUFFEURS } from "../constants/importChauffeurs";
import { MODELE_IMPORT_ACTIVITES } from "../constants/importActivites";
import { libelleVehicule, CLE_CARBURANT } from "../utils/libellesVehicule";
import styles from "./VendorDashboard.module.css";
import VitrinePartage from "../components/VitrinePartage/VitrinePartage.jsx";
import VerrouOutil from "../components/VerrouOutil/VerrouOutil.jsx";
import VerrouPanneau from "../components/VerrouOutil/VerrouPanneau.jsx";
import ConditionsIncoterm from "../components/ConditionsIncoterm/ConditionsIncoterm";
import LitigesTransaction from "../components/LitigesConditions/LitigesTransaction";
import { useOutils } from "../hooks/useOutils";
import { avecStatutAffiche } from "../utils/contestation";
import SommesDuesVitAuto from "../components/SommesDuesVitAuto/SommesDuesVitAuto.jsx";
import { deviseDesPrix, transformerMontants } from "../utils/prixAnnonce";
import { EQUIPEMENTS_VENTE, RE_VIN, normaliserVin } from "../constants/ficheVente";

/* ── Utilitaires ────────────────────────────────────────────────────────── */
// fmtXOF n'existe plus en tant que constante module — chaque composant qui en
// a besoin l'obtient via useCurrency().fmt (alias fmtUSD, voir CurrencyContext.jsx)
// puisque Vehicle/Booking/Driver sont désormais stockés en USD (migration Phase 2).
// `lang` facultatif : sans lui, format français (parties pas encore traduites).
const fmtDate = (d, lang) => d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtDateTime = (d, lang) => d ? new Date(d).toLocaleString(localeDe(lang), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

// Tarification saisonnière (voir handleOpenSeasonal plus bas) — mois 1-12.
// Clé de traduction de l'état d'un véhicule — la valeur enregistrée reste en français.
const ETAT_CLE = { "Neuf": "neuf", "Comme neuf": "commeNeuf", "Bon état": "bonEtat", "À réparer": "aReparer" };
const MONTH_NAMES = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

// Repli si /api/pricing/config n'a pas encore répondu — valeurs par défaut de
// PricingConfig (server/config/defaultPricingConfig.js), remplacées dès que
// commissionRates est chargé pour ne jamais afficher un taux périmé si
// l'admin modifie les commissions depuis le panneau Configuration métier.
const LIBELLE_ANCIENNETE = { moins_1_an: "moins d'un an", "1_3_ans": "de 1 à 3 ans", plus_3_ans: "plus de 3 ans" };
const DEFAULT_COMM_RATE = { location: 0.10, essai: 0.02, vente: 0.02, chauffeur: 0.10, leasing: 0.05, activite: 0.10, piece: 0.05 };
// Frais de service suspendus (2026-10-30) : repli d'affichage à zéro — le frais
// réel, s'il existe un jour, vient de la réservation (fraisService).
const SERVICE_FEE = 0;

const MOIS = ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];
// Libellés des lignes de facture de commission (codes stockés → texte lisible),
// ventes de véhicules et import-export compris depuis le 13/12/2026.
const LIBELLE_LIGNE_FACTURE = {
  location: "Location", chauffeur: "Chauffeur", essai: "Essai", vente: "Vente", leasing: "Leasing",
  activite: "Loisirs", piece: "Pièce détachée", "import-export": "Import-export",
};


/* ── Config statuts de réservation ────────────────────────────────────────── */
const BS = {
  "À confirmer":             { label: "Nouvelle",             color: "#d97706", bg: "#fef3c7", dot: "#f59e0b" },
  pending:                   { label: "Nouvelle",             color: "#d97706", bg: "#fef3c7", dot: "#f59e0b" },
  confirmed:                 { label: "Acceptée",             color: "#059669", bg: "#d1fae5", dot: "#10b981" },
  preparing:                 { label: "En préparation",       color: "#0891b2", bg: "#e0f2fe", dot: "#06b6d4" },
  ready:                     { label: "Prête",                color: "#1e3a6e", bg: "#eef1f8", dot: "#33508f" },
  in_progress:               { label: "En route",             color: "#2563eb", bg: "#dbeafe", dot: "#3b82f6" },
  client_arrived:            { label: "Client présent",       color: "#0284c7", bg: "#e0f2fe", dot: "#0ea5e9" },
  client_absent:             { label: "Client absent",        color: "#dc2626", bg: "#fee2e2", dot: "#ef4444" },
  transaction_concluded:     { label: "Transaction",          color: "#059669", bg: "#dcfce7", dot: "#22c55e" },
  transaction_not_concluded: { label: "Non conclue",          color: "#9ca3af", bg: "#f3f4f6", dot: "#d1d5db" },
  waiting_client_validation: { label: "Validation client",   color: "#b45309", bg: "#fef3c7", dot: "#f59e0b" },
  completed:                 { label: "Terminée",             color: "#475569", bg: "#f1f5f9", dot: "#94a3b8" },
  cancelled:                 { label: "Annulée",              color: "#dc2626", bg: "#fee2e2", dot: "#ef4444" },
  disputed:                  { label: "Litige",               color: "#dc2626", bg: "#fee2e2", dot: "#ef4444" },
};

/* ── Config KYC ────────────────────────────────────────────────────────────── */
const KYC_CFG = {
  VERIFIE:               { label: "KYC Vérifié",       color: "#059669", bg: "#d1fae5", icon: <CheckCircle2 size={16} aria-hidden="true" /> },
  EN_ATTENTE:            { label: "KYC En attente",    color: "#d97706", bg: "#fef3c7", icon: <Hourglass size={16} aria-hidden="true" /> },
  A_REVOIR_MANUELLEMENT: { label: "KYC En révision",   color: "#2563eb", bg: "#dbeafe", icon: <Search size={16} aria-hidden="true" /> },
  REFUSE:                { label: "KYC Refusé",        color: "#dc2626", bg: "#fee2e2", icon: <XCircle size={16} aria-hidden="true" /> },
};

const PAY_LABELS = {
  cash: "Espèces", card: "Carte bancaire", orange_money: "Orange Money",
  wave: "Wave", mtn: "MTN Money", moov: "Moov Money", paypal: "PayPal", virement: "Virement",
};

/* ══════════════════════════════════════════════════════════════════════════════
   CONFIGURATION WORKFLOWS PAR TYPE DE COMMANDE VIT AUTO
   ══════════════════════════════════════════════════════════════════════════════ */

// Style des champs des modales d'édition (même rendu que la modale activité).
const MI = { width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem", marginTop: 4 };

const getOrderSubType = (order) => {
  if (order.vehicleMode === "Import/Export" || order.mode === "Import/Export") return "import_export";
  if (order.type === "leasing")   return "leasing";
  if (order.type === "chauffeur") return "chauffeur";
  if (order.type === "piece")     return "piece";
  if (order.type === "essai")     return "vente";
  if (order.type === "location") {
    // Priorité : pickupMethod persisté en DB → GPS présent → absence de "Retrait" dans l'adresse
    const pm = order.pickupMethod || order.location?.pickupMethod;
    const isDelivery = pm === "livraison"
      || (pm == null && order.pickupLat != null)
      || (pm == null && order.pickupAddress && !order.pickupAddress.startsWith("Retrait")
          && !!(order.pickupAddress || order.pickupLocation));
    return isDelivery ? "location_domicile" : "location_agence";
  }
  return "location_agence";
};

const libChauffeur = (statut) => ETAPES_CHAUFFEUR.find((e) => e.statut === statut)?.chauffeur || statut;
// Traductions (27/12/2026) : les tables de ce fichier gardent leur texte
// français, qui sert de repli ; src/i18n/gestionCommande.fr.test.js vérifie
// qu'il est identique au français du module de traductions.
const statutCle = (s) => (s === "À confirmer" ? "pending" : s);
const libChauffeurT = (t, statut) => libelleOu(t, `gc.ch.${statut}`, libChauffeur(statut));
const libStatut = (t, statut) => libelleOu(t, `gc.bs.${statutCle(statut)}`, (BS[statut] || BS.pending).label);
const libKyc = (t, code) => (KYC_CFG[code] ? libelleOu(t, `gc.kyc.${code}`, KYC_CFG[code].label) : null);
const libPay = (t, code) => (code && PAY_LABELS[code] ? libelleOu(t, `gc.pay.${code}`, PAY_LABELS[code]) : null);
// Badge de statut dans le vocabulaire du service (mission chauffeur).
const badgeStatut = (o, t) => {
  const b = BS[o?.status] || BS.pending;
  const chauffeur = o?.type === "chauffeur" && ETAPES_CHAUFFEUR.some((e) => e.statut === o.status);
  return { ...b, label: chauffeur ? libChauffeurT(t, o.status) : libelleOu(t, `gc.bs.${statutCle(o?.status)}`, b.label) };
};

const ORDER_WORKFLOWS = {
  // Simplification des parcours partenaire (2026-09) : l'étape "Commencer la
  // préparation" a été retirée des deux parcours location — elle ne faisait
  // que déplacer un statut sans action métier, et allongeait le parcours de
  // 6-7 étapes là où 3-4 suffisent. La préparation elle-même n'est pas
  // perdue : elle est devenue une checklist affichée dès l'acceptation (voir
  // le panneau "À faire avant la remise du véhicule" plus bas). Le statut
  // "preparing" reste géré : une réservation déjà à ce statut s'affiche et
  // avance normalement (voir PREPARING_FALLBACK_BTN).
  location_agence: {
    badge: "Location · À l'agence", color: "#1e3a6e",
    steps: [
      { s:"confirmed",    l:"Acceptée",          i:"✓",  c:"#059669", desc:"Réservation confirmée — préparez le véhicule" },
      { s:"ready",        l:"Prêt à l'agence",   i:<Building2 size={16} aria-hidden="true" />, c:"#1e3a6e", desc:"Véhicule prêt, client attendu" },
      { s:"client_arrived",l:"Remise au client", i:<Handshake size={16} aria-hidden="true" />, c:"#0284c7", desc:"Client présent — remise et transaction" },
      // Étape MANQUANTE : recordTransaction fait systématiquement passer la
      // commande par "waiting_client_validation" (côté serveur), statut absent
      // de cette liste — le suivi du partenaire retombait alors sur curIdx=-1
      // et TOUTES ses étapes repassaient en gris « à venir », barre de
      // progression à 0 %, juste après qu'il ait enregistré la transaction.
      // Le suivi du client, lui, affichait correctement « Validation ».
      { s:"waiting_client_validation", l:"Validation client", i:<Hand size={16} aria-hidden="true" />, c:"#b45309", desc:"En attente de confirmation par le client" },
      { s:"completed",    l:"Terminée",           i:<Flag size={16} aria-hidden="true" />, c:"#475569", desc:"Location terminée avec succès" },
    ],
    nextBtn: {
      confirmed: { fn:"onReady",         label:"Véhicule prêt à l'agence", icon:<Building2 size={16} aria-hidden="true" /> },
      preparing: { fn:"onReady",         label:"Véhicule prêt à l'agence", icon:<Building2 size={16} aria-hidden="true" /> },
      ready:     { fn:"onClientArrived", label:"Client arrivé — remise",   icon:<Handshake size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: null,
  },
  location_domicile: {
    badge: "Location · Livraison domicile", color: "#2563eb",
    steps: [
      { s:"confirmed",    l:"Acceptée",       i:"✓",  c:"#059669", desc:"Réservation confirmée — préparez le véhicule" },
      { s:"in_progress",  l:"En livraison",   i:<Truck size={16} aria-hidden="true" />, c:"#2563eb", desc:"En route vers le client" },
      { s:"client_arrived",l:"Livré",         i:<MapPin size={16} aria-hidden="true" />, c:"#0284c7", desc:"Véhicule remis au client" },
      { s:"waiting_client_validation",l:"Transaction",i:<Banknote size={16} aria-hidden="true" />,c:"#b45309",desc:"Remise véhicule + transaction" },
      { s:"completed",    l:"Terminée",       i:<Flag size={16} aria-hidden="true" />, c:"#475569", desc:"Location terminée avec succès" },
    ],
    nextBtn: {
      confirmed: { fn:"onInProgress", label:"Partir en livraison",    icon:<Truck size={16} aria-hidden="true" /> },
      preparing: { fn:"onInProgress", label:"Partir en livraison",    icon:<Truck size={16} aria-hidden="true" /> },
      ready:     { fn:"onInProgress", label:"Partir en livraison",    icon:<Truck size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: "in_progress",
    rdvLabel: "Êtes-vous arrivé chez le client ?",
    rdvPresentLabel: "Arrivé — Remise du véhicule",
    rdvAbsentLabel: "Client introuvable",
  },
  vente: {
    badge: "Essai / Vente", color: "#059669",
    steps: [
      { s:"confirmed",    l:"RDV confirmé",     i:<CalendarDays size={16} aria-hidden="true" />, c:"#059669", desc:"Rendez-vous fixé" },
      { s:"in_progress",  l:"Essai en cours",   i:<Car size={16} aria-hidden="true" />, c:"#2563eb", desc:"Le client teste le véhicule" },
      { s:"client_arrived",l:"Négociation",     i:<Handshake size={16} aria-hidden="true" />, c:"#0284c7", desc:"Discussion sur la vente" },
      { s:"waiting_client_validation",l:"Conclusion",i:<Banknote size={16} aria-hidden="true" />,c:"#b45309",desc:"Finalisation de la transaction" },
      { s:"completed",    l:"Vente conclue",    i:<Flag size={16} aria-hidden="true" />, c:"#059669", desc:"Vente finalisée avec succès" },
    ],
    nextBtn: {
      confirmed: { fn:"onInProgress", label:"Démarrer l'essai", icon:<Car size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: "in_progress",
    rdvLabel: "L'essai est-il terminé ?",
    rdvPresentLabel: "Essai terminé — Passer à la négociation",
    rdvAbsentLabel: "Client ne s'est pas présenté",
  },
  // Libellés de constants/parcoursChauffeur.js — les mêmes que le suivi du
  // client et la carte (2026-12-10). « preparing » = parti chercher le client
  // (position partagée), « in_progress » = client à bord.
  chauffeur: {
    badge: "Service Chauffeur", color: "#1e3a6e",
    steps: [
      { s:"confirmed",    l:libChauffeur("confirmed"),   i:"✓",   c:"#059669", desc:"Mission acceptée. Au départ, appuyez sur « Je pars chercher le client » (possible 3 h avant la prise en charge)." },
      { s:"preparing",    l:libChauffeur("preparing"),   i:<Rocket size={16} aria-hidden="true" />,  c:"#0891b2", desc:"Votre position est partagée avec le client jusqu'à sa prise en charge." },
      { s:"in_progress",  l:libChauffeur("in_progress"), i:<IdCard size={16} aria-hidden="true" />, c:"#2563eb", desc:"Mission en cours." },
      { s:"client_arrived",l:libChauffeur("client_arrived"), i:<MapPin size={16} aria-hidden="true" />,  c:"#0284c7", desc:"Trajet terminé : enregistrez le montant de la mission." },
      { s:"waiting_client_validation",l:libChauffeur("waiting_client_validation"),i:<Banknote size={16} aria-hidden="true" />,c:"#b45309",desc:"Le client confirme la fin de mission." },
      { s:"completed",    l:libChauffeur("completed"),   i:<Flag size={16} aria-hidden="true" />,  c:"#475569", desc:"Mission accomplie" },
    ],
    nextBtn: {
      confirmed: { fn:"onPrepare",    label:"Je pars chercher le client",         icon:<Rocket size={16} aria-hidden="true" /> },
      preparing: { fn:"onInProgress", label:"Client à bord — démarrer la mission", icon:<IdCard size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: "in_progress",
    rdvLabel: "La mission est-elle terminée ?",
    rdvPresentLabel: "Mission terminée — client déposé",
    rdvAbsentLabel: "Mission interrompue",
  },
  leasing: {
    badge: "Leasing", color: "#d97706",
    steps: [
      { s:"confirmed",    l:"Financement accepté",  i:"✓",  c:"#059669", desc:"Financement accepté par vous et votre organisme" },
      { s:"preparing",    l:"Contrat en préparation", i:<BarChart3 size={16} aria-hidden="true" />, c:"#0891b2", desc:"Contrat de financement en préparation" },
      { s:"ready",        l:"Contrat prêt",         i:<FileText size={16} aria-hidden="true" />, c:"#1e3a6e", desc:"Contrat prêt à signer" },
      { s:"client_arrived",l:"Signature client",    i:<PenLine size={16} aria-hidden="true" />, c:"#0284c7", desc:"Client présent pour signer" },
      { s:"waiting_client_validation",l:"Validation finale",i:<Hand size={16} aria-hidden="true" />,c:"#b45309",desc:"Validation de la transaction de leasing" },
      { s:"completed",    l:"Leasing actif",        i:<CheckCircle2 size={16} aria-hidden="true" />, c:"#059669", desc:"Leasing en cours" },
    ],
    nextBtn: {
      confirmed: { fn:"onPrepare",       label:"Préparer le contrat",         icon:<BarChart3 size={16} aria-hidden="true" /> },
      preparing: { fn:"onReady",         label:"Contrat finalisé",           icon:<FileText size={16} aria-hidden="true" /> },
      ready:     { fn:"onClientArrived", label:"Client présent pour signature",icon:<PenLine size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: "client_arrived",
    rdvLabel: "Le contrat a-t-il été signé ?",
    rdvPresentLabel: "Signé — Enregistrer la transaction",
    rdvAbsentLabel: "Client absent — Reporter",
  },
  // Pièce détachée (secteur « pièces », 2026-09-14) : commande livrée. Les
  // deux dernières étapes (expédiée / livrée) ont leur propre bloc dans la
  // modale (suivi d'expédition, acompte) — voir ACTION "piece_progress".
  piece: {
    badge: "Pièce détachée · Livraison", color: "#0f766e",
    steps: [
      { s:"confirmed",    l:"Confirmée",        i:"✓",  c:"#059669", desc:"Commande confirmée — préparez la pièce (ou commandez-la chez votre fournisseur)" },
      { s:"preparing",    l:"En préparation",   i:<Package size={16} aria-hidden="true" />, c:"#0891b2", desc:"Pièce en préparation / en cours d'importation" },
      { s:"in_progress",  l:"Expédiée",         i:<Truck size={16} aria-hidden="true" />, c:"#2563eb", desc:"En cours de livraison chez le client" },
      { s:"waiting_client_validation", l:"Livrée", i:<Hand size={16} aria-hidden="true" />, c:"#b45309", desc:"Le client confirme la réception" },
      { s:"completed",    l:"Terminée",         i:<Flag size={16} aria-hidden="true" />, c:"#475569", desc:"Réception confirmée — commande terminée" },
    ],
    nextBtn: {
      confirmed: { fn:"onPrepare", label:"Pièce en préparation", icon:<Package size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: null,
  },
  import_export: {
    badge: "Import / Export", color: "#dc2626",
    steps: [
      { s:"confirmed",    l:"Commande reçue",   i:"✓",  c:"#059669", desc:"Commande d'import/export reçue" },
      { s:"preparing",    l:"En traitement",    i:<Settings size={16} aria-hidden="true" />, c:"#0891b2", desc:"Traitement administratif & logistique" },
      { s:"in_progress",  l:"En transit",       i:<Ship size={16} aria-hidden="true" />, c:"#2563eb", desc:"Véhicule en transit international" },
      { s:"client_arrived",l:"À l'inspection",  i:<Search size={16} aria-hidden="true" />, c:"#0284c7", desc:"Inspection à la réception" },
      { s:"waiting_client_validation",l:"Confirmation",i:<Hand size={16} aria-hidden="true" />,c:"#b45309",desc:"Confirmation client de réception" },
      { s:"completed",    l:"Livraison OK",     i:<Flag size={16} aria-hidden="true" />, c:"#475569", desc:"Import/Export finalisé" },
    ],
    nextBtn: {
      confirmed: { fn:"onPrepare",    label:"Lancer le traitement",     icon:<Settings size={16} aria-hidden="true" /> },
      preparing: { fn:"onInProgress", label:"Expédition en cours",      icon:<Ship size={16} aria-hidden="true" /> },
    },
    rdvAtStatus: "in_progress",
    rdvLabel: "Le véhicule est-il arrivé à destination ?",
    rdvPresentLabel: "Arrivé — Inspection en cours",
    rdvAbsentLabel: "Problème de livraison",
  },
};

// Réservations créées avant la simplification des parcours (2026-09) : leur
// statut peut ne plus figurer dans `steps` ("preparing" dans les deux
// parcours location, "ready" en livraison). On le ramène sur l'étape affichée
// qui lui correspond — sans ça, indexOf renverrait -1 et le suivi visuel
// afficherait toutes les étapes comme "à venir" pour ces commandes.
const LEGACY_STATUS_MAP = {
  location_agence:   { preparing: "confirmed" },
  location_domicile: { preparing: "confirmed", ready: "confirmed" },
};
const displayStatus = (subType, status) => LEGACY_STATUS_MAP[subType]?.[status] || status;
// Textes d'un parcours traduits (repli : le texte français de ORDER_WORKFLOWS).
const wfTexte = (t, sub, cle, repli) => libelleOu(t, `gc.wf.${sub}.${cle}`, repli);
const etapeLib = (t, sub, step) => (sub === "chauffeur" ? libChauffeurT(t, step.s) : wfTexte(t, sub, `s.${step.s}`, step.l));
const etapeDesc = (t, sub, step) => (step?.desc ? wfTexte(t, sub, `d.${step.s}`, step.desc) : undefined);

// Défini au niveau du module, et non dans le rendu de GererModal comme
// auparavant : un composant recréé à chaque rendu est, pour React, un composant
// DIFFÉRENT à chaque fois. Il est donc démonté puis remonté — l'arbre DOM est
// reconstruit à chaque frappe dans la modale, et tout état interne qu'on
// viendrait à y ajouter serait réinitialisé sans explication. Il ne dépend que
// de ses props, sa sortie est donc rigoureusement identique.
const InfoLine = ({ label, value, color, mono }) => value ? (
  <div style={{ display:"flex", justifyContent:"space-between", fontSize:".82rem", padding:"4px 0", borderBottom:"1px solid #f1f5f9" }}>
    <span style={{ color:"#64748b", marginRight:8 }}>{label}</span>
    <strong style={{ color: color||"#0f172a", fontFamily:mono?"monospace":undefined, textAlign:"right" }}>{value}</strong>
  </div>
) : null;

/* ══════════════════════════════════════════════════════════════════════════════
   MODAL GÉRER — Gestion complète, identité intégrée, workflow par type VIT AUTO
   ══════════════════════════════════════════════════════════════════════════════ */
// Compression et lecture d'image — HISSÉES au niveau module (2026-09-27) :
// elles étaient locales au composant parent, donc invisibles depuis
// GererModal, qui en a besoin pour les photos d'état des lieux. Les
// redéclarer là-bas aurait fait deux implémentations à maintenir.
//
// Bug réel corrigé (audit) : appelée aussi sur `images[0]` déjà existant
// (URL externe — ImageKit ou autre), pas seulement un nouvel upload en data
// URI. Sans `crossOrigin` ni try/catch, un canvas "tainted" (hôte sans CORS)
// fait lever toDataURL() une SecurityError SYNCHRONE dans img.onload, jamais
// catchée — la Promise (resolve-only) ne se réglait alors JAMAIS : le
// formulaire d'édition restait bloqué sur "Enregistrement…" indéfiniment.
const compressImageEdit = (dataUrl, maxDim, quality) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width  = Math.round(img.width  * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

const readFileEdit = (file) =>
  new Promise((resolve) => {
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return resolve(null);
    const reader = new FileReader();
    reader.onload = async (e) => resolve(await compressImageEdit(e.target.result, 1600, 0.78));
    reader.readAsDataURL(file);
  });

function GererModal({ order, orderDetail, detailLoading, detailError, onClose, onConfirm, onPrepare, onReady, onInProgress,
  onClientArrived, onClientAbsent, onRecordTransaction, onPartnerConfirm, onReject, onTransactionNotConcluded, onRespondToDispute, onContactClient,
  onClaimCaution, onRateClient, onShipPart, onDeliverPart,
  onEtatDesLieux, onReportSeance, onReglerEcheance, onFinancing, commRates = DEFAULT_COMM_RATE }) {
  const { token: jetonSuivi } = useAuth();
  const { t, lang } = useI18n();
  // Pièce détachée : suivi d'expédition saisi à l'expédition, acompte déclaré reçu.
  const [shipForm, setShipForm] = useState({ carrier: "", trackingNumber: "", depositReceived: false });
  // ── Outils de palier (2026-09-27) ──────────────────────────────────────
  const [edlForm, setEdlForm] = useState({ moment: "depart", photos: [], kilometrage: "", carburant: "", notes: "" });
  const [edlBusy, setEdlBusy] = useState(false);
  const [reportForm, setReportForm] = useState({ nouvelleDate: "", motif: "meteo", note: "" });
  const [reportBusy, setReportBusy] = useState(false);
  const [echeanceBusy, setEcheanceBusy] = useState(null);
  // Tous les hooks AVANT tout return conditionnel (règles des hooks React)
  // Montants de la commande dans SA devise (lot 3, 2026-12-03 : DH au Maroc) ;
  // ancienne commande en USD : convertie à l'affichage comme avant.
  const { fmtResa } = useCurrency();
  const fmtXOF = (m) => fmtResa(order, m);
  const [cautionForm, setCautionForm] = useState({ retain: false, amount: "", reason: "" });
  const [cautionSubmitting, setCautionSubmitting] = useState(false);
  const [txForm, setTxForm] = useState({
    finalAmount:   order?.transaction?.finalAmount || order?.montantTotal || order?.total || "",
    paymentMethod: order?.transaction?.paymentMethod || "cash",
    comment:       order?.transaction?.comment || "",
    // Mode de financement réellement conclu (véhicules en vente uniquement) —
    // négocié sur place, peut différer des conditions publiées sur l'annonce.
    financing: {
      type:          order?.transaction?.financing?.type || "comptant",
      apportInitial: order?.transaction?.financing?.apportInitial || "",
      mensualite:    order?.transaction?.financing?.mensualite    || "",
      duree:         order?.transaction?.financing?.duree         || 36,
      tauxInteret:   order?.transaction?.financing?.tauxInteret   || 8,
    },
  });
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txError, setTxError]           = useState("");
  const [fastMode, setFastMode]         = useState(null);
  const [disputeMsg, setDisputeMsg]           = useState("");
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  // Booking Engine Phase 5 — le partenaire note le client (une fois la
  // commande terminée) ; état local pour éviter de refetch orderDetail juste
  // pour refléter l'avis qui vient d'être soumis.
  const [showRateClient, setShowRateClient]   = useState(false);
  const [clientRatingForm, setClientRatingForm] = useState({ note: 5, commentaire: "" });
  const [clientRatingSubmitting, setClientRatingSubmitting] = useState(false);
  const [clientRated, setClientRated]         = useState(false);

  if (!order) return null;

  // ── Sous-type et workflow ─────────────────────────────────────────────────
  const subType = getOrderSubType(order);
  const wf      = ORDER_WORKFLOWS[subType] || ORDER_WORKFLOWS.location_agence;
  const wfBadge = wfTexte(t, subType, "badge", wf.badge);
  const etape   = (st) => wf.steps.find((x) => x.s === st);
  // Statut ramené sur une étape réellement affichée (voir LEGACY_STATUS_MAP) —
  // utilisé uniquement pour l'affichage du suivi, jamais pour les actions.
  const stepStatus = displayStatus(subType, order.status);

  // ── Statut ────────────────────────────────────────────────────────────────
  const bst    = badgeStatut(order, t);
  const kycCfg = KYC_CFG[order.clientInfo?.kycStatus] || null;
  const kycLib = libKyc(t, order.clientInfo?.kycStatus);
  const isNew  = !order.status || order.status === "À confirmer" || order.status === "pending";
  const isActive = !isNew && !["cancelled","disputed","completed"].includes(order.status);

  // Action unique selon statut + sous-type (AUCUN doublon)
  const ACTION =
    isNew                                                      ? "decision"
    : order.status === "client_absent"                         ? "client_absent"
    : order.status === "client_arrived"                        ? "transaction"
    : order.status === "transaction_not_concluded"              ? "transaction_failed"
    // Contestée par le client : l'étape reste « à valider » côté serveur
    // (2026-11-01) mais le partenaire doit voir la réclamation et y répondre.
    : order.status === "waiting_client_validation" && order.clientValidation?.disputedAt ? "disputed"
    : order.status === "waiting_client_validation"             ? "waiting"
    : subType === "piece" && ["preparing", "in_progress"].includes(order.status) ? "piece_progress"
    : order.status === "completed"                             ? "done"
    : order.status === "cancelled"                             ? "cancelled"
    : order.status === "disputed"                              ? "disputed"
    : wf.rdvAtStatus && order.status === wf.rdvAtStatus        ? "rdv"
    : (wf.nextBtn && wf.nextBtn[order.status])                 ? "progress"
    : "info";  // fallback pour statuts non mappés

  // ── Actions progression ───────────────────────────────────────────────────
  const FN_MAP = { onPrepare, onReady, onInProgress, onClientArrived: (id) => onClientArrived(id) };
  const nextBtnCfg = wf.nextBtn?.[order.status] || null;

  // Fast-mode uniquement quand le prochain pas est la remise directe au client
  const showFastMode = nextBtnCfg?.fn === "onClientArrived";

  // ── GPS / Livraison ───────────────────────────────────────────────────────
  const hasGps  = order.pickupLat != null && order.pickupLng != null;
  const pickupAddr = order.pickupAddress || order.pickupLocation || order.location?.pickupLocation;
  const isLiv   = subType === "location_domicile" || !!pickupAddr;
  const mapsUrl = hasGps
    ? `https://www.google.com/maps?q=${order.pickupLat},${order.pickupLng}`
    : pickupAddr ? `https://www.google.com/maps/search/${encodeURIComponent(pickupAddr)}` : null;

  // ── Données identité (restructuration réservation, 2026-09) ──────────────
  // Le partenaire reçoit désormais le document (recto/verso pièce d'identité +
  // permis) lié À CETTE RÉSERVATION — uploadé par le client à la conclusion de
  // sa commande, sans OCR ni revue manuelle (voir bookingController.
  // createBooking/getBookingDetail, docSelect côté isPartnerOwner). Objectif :
  // le partenaire n'a plus jamais à redemander un document déjà transmis avec
  // la réservation. Le selfie et les données OCR brutes (nom/naissance/sexe/
  // pays, score de correspondance visage) restent exclus (select:false),
  // réservés à l'admin en cas de litige.
  const snap       = orderDetail?.clientKycSnapshot || {};
  const clientUser = orderDetail?.client || {};
  const idType     = snap.idType    || order.clientVerification?.idType   || null;
  const idNumber   = snap.idNumber  || order.clientVerification?.idNumber || null;
  const identityVerified = clientUser?.kycStatus === "VERIFIE";
  const kycScore   = snap.kycScore || order.clientInfo?.kycScore || clientUser?.kycScore || 0;
  const licNumber  = snap.licenseNumber     || null;
  const licExpiry  = snap.licenseExpiry     || null;
  const licCats    = snap.licenseCategories || null;
  const licExpired = licExpiry ? new Date(licExpiry) < new Date() : false;
  const licenseVerified = !!licNumber && !licExpired;

  // ── Contrat & finances ────────────────────────────────────────────────────
  const contractId = orderDetail?.contract?._id || order.contract || null;
  // Taux RÉEL de la commande quand il est connu (pièce : 5 % sur la pièce
  // seule ; une ancienne commande garde le taux figé à sa création) — le barème par type affichait « 15 % » à côté d'un montant
  // calculé à 10 %.
  const commRate   = order.commissionRate ?? commRates[order.type] ?? DEFAULT_COMM_RATE[order.type] ?? 0.10;
  const totalAmt   = order.montantTotal || order.total || 0;
  const commAmt    = order.commissionAmount || Math.round(totalAmt * commRate);
  const netAmt     = order.partnerPayout    || Math.max(totalAmt - commAmt, 0);

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.modalSheet} onClick={(e) => e.stopPropagation()}>

        {/* ══ HEADER ══════════════════════════════════════════════════════════ */}
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.modalRef}>{order.reference || `#${String(order.id).slice(-6)}`}</div>
            <div className={styles.modalVehicle}>{order.vehicleName || t("gc.m.commande")}</div>
            <div className={styles.modalMeta}>
              <span className={styles.typePill} style={{ background: wf.color + "18", color: wf.color }}>{wfBadge}</span>
              <span className={styles.statusPill} style={{ background: bst.bg, color: bst.color }}>{bst.label}</span>
              {kycCfg && <span className={styles.kycPill} style={{ background: kycCfg.bg, color: kycCfg.color }}><Ico e={kycCfg.icon} /> {kycLib}</span>}
            </div>
          </div>
          <button className={styles.modalClose} onClick={onClose} aria-label={t("gc.m.fermer")}>✕</button>
        </div>

        <div className={styles.modalBody}>

          {/* ══ BLOC 1 : CLIENT + IDENTITÉ | RÉSERVATION ════════════════════ */}
          <div className={styles.modalCols}>

            {/* ─ COL GAUCHE : Client + Identité complète ───────────────────── */}
            <div className={styles.modalCol}>
              <div className={styles.sectionCard}>
                <div className={styles.sectionCardTitle}><UserRound size={16} aria-hidden="true" /> {t("gc.m.clientId")}</div>

                {/* Avatar + Nom + KYC */}
                <div className={styles.clientAvatar}>
                  <div className={styles.avatarCircle}>{(order.firstName || "?").charAt(0).toUpperCase()}</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div className={styles.clientName}>{order.firstName} {order.lastName}</div>
                    {kycCfg
                      ? <div className={styles.kycBadgeLarge} style={{ background:kycCfg.bg, color:kycCfg.color }}><Ico e={kycCfg.icon} /> {kycLib} · {kycScore}/100</div>
                      : <div className={styles.kycBadgeLarge} style={{ background:"#f1f5f9", color:"#94a3b8" }}>{t("gc.m.kycNon")}</div>
                    }
                    <div className={styles.verifiedRow}>
                      <span style={{ color:clientUser?.emailVerified?"#059669":"#94a3b8" }}>{clientUser?.emailVerified?<CheckCircle2 size={16} aria-hidden="true" />:"○"} {t("gc.m.email")}</span>
                      <span style={{ color:clientUser?.phoneVerified?"#059669":"#94a3b8" }}>{clientUser?.phoneVerified?<CheckCircle2 size={16} aria-hidden="true" />:"○"} {t("gc.m.tel")}</span>
                    </div>
                  </div>
                </div>

                {/* Contacts */}
                <div className={styles.contactList}>
                  {order.contactsMasques && (
                    <p className={styles.contactItem} role="note">
                      <span className={styles.contactIcon}><Lock size={16} aria-hidden="true" /></span>
                      <span>{t("gc.m.masques")}</span>
                    </p>
                  )}
                  {order.phone && <a href={`tel:${order.phone}`} className={styles.contactItem}><span className={styles.contactIcon}><Phone size={16} aria-hidden="true" /></span><span>{order.phone}</span><span className={styles.contactAction}>{t("gc.m.appeler")}</span></a>}
                  {order.email && <a href={`mailto:${order.email}`} className={styles.contactItem}><span className={styles.contactIcon}><Mail size={16} aria-hidden="true" /></span><span className={styles.ellipsis}>{order.email}</span><span className={styles.contactAction}>{t("gc.m.email")}</span></a>}
                  {order.phone && <a href={`https://wa.me/${order.phone?.replace(/[\s+-]/g,"")}`} target="_blank" rel="noopener noreferrer" className={styles.contactItem}><span className={styles.contactIcon}><MessageCircle size={16} aria-hidden="true" /></span><span>WhatsApp</span><span className={styles.contactAction}>{t("gc.m.chat")}</span></a>}
                  {/* Messagerie VIT AUTO — n'était accessible que via une petite
                      icône sur la carte de commande, jamais depuis la fiche
                      détaillée où le partenaire passe pourtant l'essentiel de
                      son temps. Conversation tracée et supervisable par
                      l'admin, contrairement à WhatsApp/téléphone. */}
                  {onContactClient && (
                    <button type="button" className={styles.contactItem} onClick={() => onContactClient(order.id)} style={{ width: "100%", border: "none", cursor: "pointer", font: "inherit", textAlign: "left" }}>
                      <span className={styles.contactIcon}><MessageSquare size={16} aria-hidden="true" /></span>
                      <span>{t("gc.m.messagerie")}</span>
                      <span className={styles.contactAction}>{t("gc.m.ecrire")}</span>
                    </button>
                  )}
                </div>

                {/* ── Passeport (obligatoire à la réservation) ──────────────── */}
                <div className={styles.idCardBlock}>
                  <div className={styles.idCardHeader}>
                    <span className={styles.idCardBadge}><BookOpen size={16} aria-hidden="true" /> {t("gc.m.passeport")}</span>
                    <span className={styles.idCardNum}>{order.clientInfo?.passportNumber || t("gc.m.numNon")}</span>
                  </div>
                </div>

                {/* ── Pièce d'identité ─────────────────────────────────────── */}
                <div className={styles.idCardBlock} style={{ marginTop:10 }}>
                  <div className={styles.idCardHeader}>
                    <span className={styles.idCardBadge}><IdCard size={16} aria-hidden="true" /> {idType ? idType.toUpperCase() : t("gc.m.pieceId")}</span>
                    <span className={styles.idCardNum}>{idNumber || t("gc.m.numNon")}</span>
                  </div>

                  {detailLoading ? (
                    <div style={{ fontSize:".8rem", color:"#94a3b8", padding:"8px 0" }}><Hourglass size={16} aria-hidden="true" /> {t("gc.m.chargement")}</div>
                  ) : detailError ? (
                    <div style={{ fontSize:".78rem", color:"#b91c1c", background:"#fef2f2", border:"1px solid #fecaca", borderRadius:8, padding:"8px 10px", marginTop:8 }}>
                      <AlertTriangle size={16} aria-hidden="true" /> {detailError}
                    </div>
                  ) : (
                    // Restructuration réservation (2026-09) : le document est
                    // désormais lié À CETTE RÉSERVATION (uploadé à la conclusion,
                    // sans OCR ni revue manuelle — voir bookingController.
                    // createBooking) et transmis directement au partenaire pour
                    // qu'il n'ait jamais à le redemander (remplace la politique
                    // "statut seulement, jamais la photo" de l'audit précédent).
                    <div style={{ marginTop: 8 }}>
                      <div className={styles.kycBadgeLarge} style={{ background: identityVerified ? "#dcfce7" : "#fef3c7", color: identityVerified ? "#059669" : "#d97706" }}>
                        {identityVerified ? t("gc.m.idVerifiee") : (snap.frontImage ? t("gc.m.docFourni") : t("gc.m.aucunDoc"))}
                      </div>
                      {(snap.frontImage || snap.backImage) && (
                        <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                          {snap.frontImage && (
                            <div style={{ textAlign: "center" }}>
                              <a href={snap.frontImage} target="_blank" rel="noopener noreferrer"><img src={snap.frontImage} alt={t("gc.m.rectoId")} style={{ maxHeight: 90, borderRadius: 8, border: "1px solid #e2e8f0" }} /></a>
                              <a href={snap.frontImage} download={`identite-recto-${order.reference || order.id}.jpg`} style={{ display: "block", fontSize: ".72rem", color: "#2563eb", marginTop: 2 }}><Save size={16} aria-hidden="true" /> {t("gc.m.telecharger")}</a>
                            </div>
                          )}
                          {snap.backImage && (
                            <div style={{ textAlign: "center" }}>
                              <a href={snap.backImage} target="_blank" rel="noopener noreferrer"><img src={snap.backImage} alt={t("gc.m.versoId")} style={{ maxHeight: 90, borderRadius: 8, border: "1px solid #e2e8f0" }} /></a>
                              <a href={snap.backImage} download={`identite-verso-${order.reference || order.id}.jpg`} style={{ display: "block", fontSize: ".72rem", color: "#2563eb", marginTop: 2 }}><Save size={16} aria-hidden="true" /> {t("gc.m.telecharger")}</a>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Permis de conduire (location uniquement) ─────────────── */}
                {(subType === "location_agence" || subType === "location_domicile") && (
                  <div className={styles.idCardBlock} style={{ marginTop:10 }}>
                    <div className={styles.idCardHeader}>
                      <span className={styles.idCardBadge}><Car size={16} aria-hidden="true" /> {t("gc.m.permis")}</span>
                      <span className={styles.idCardNum}>{licNumber || t("gc.m.numNonFourni")}</span>
                    </div>
                    {detailLoading ? (
                      <div style={{ fontSize:".8rem", color:"#94a3b8", padding:"4px 0" }}><Hourglass size={16} aria-hidden="true" /></div>
                    ) : detailError ? (
                      <div style={{ fontSize:".78rem", color:"#b91c1c", padding:"4px 0" }}><AlertTriangle size={16} aria-hidden="true" /> {t("gc.m.docsNonCharges")}</div>
                    ) : (
                      // Restructuration réservation (2026-09) — voir commentaire
                      // ci-dessus (pièce d'identité) : même logique pour le permis.
                      <div style={{ marginTop: 6 }}>
                        <div className={styles.kycBadgeLarge} style={{ background: licenseVerified ? "#dcfce7" : "#fef3c7", color: licenseVerified ? "#059669" : "#d97706" }}>
                          {licenseVerified ? t("gc.m.permisVerifie") : (snap.licenseFrontImage ? t("gc.m.docFourni") : t("gc.m.aucunDoc"))}
                        </div>
                        {licExpired && <div style={{ fontSize:".75rem", color:"#dc2626", fontWeight:700, marginTop:4 }}><AlertTriangle size={16} aria-hidden="true" /> {t("gc.m.permisExpire")}</div>}
                        <InfoLine label={t("gc.m.categories")} value={licCats} />
                        {(snap.licenseFrontImage || snap.licenseBackImage) && (
                          <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                            {snap.licenseFrontImage && (
                              <div style={{ textAlign: "center" }}>
                                <a href={snap.licenseFrontImage} target="_blank" rel="noopener noreferrer"><img src={snap.licenseFrontImage} alt={t("gc.m.rectoPermis")} style={{ maxHeight: 90, borderRadius: 8, border: "1px solid #e2e8f0" }} /></a>
                                <a href={snap.licenseFrontImage} download={`permis-recto-${order.reference || order.id}.jpg`} style={{ display: "block", fontSize: ".72rem", color: "#2563eb", marginTop: 2 }}><Save size={16} aria-hidden="true" /> {t("gc.m.telecharger")}</a>
                              </div>
                            )}
                            {snap.licenseBackImage && (
                              <div style={{ textAlign: "center" }}>
                                <a href={snap.licenseBackImage} target="_blank" rel="noopener noreferrer"><img src={snap.licenseBackImage} alt={t("gc.m.versoPermis")} style={{ maxHeight: 90, borderRadius: 8, border: "1px solid #e2e8f0" }} /></a>
                                <a href={snap.licenseBackImage} download={`permis-verso-${order.reference || order.id}.jpg`} style={{ display: "block", fontSize: ".72rem", color: "#2563eb", marginTop: 2 }}><Save size={16} aria-hidden="true" /> {t("gc.m.telecharger")}</a>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ─ COL DROITE : Détails réservation ──────────────────────────── */}
            <div className={styles.modalCol}>
              <div className={styles.sectionCard}>
                <div className={styles.sectionCardTitle}><ClipboardList size={16} aria-hidden="true" /> {t("gc.m.details")}</div>
                <div className={styles.detailGrid}>
                  <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.reference")}</span><span className={styles.detailValue} style={{ fontFamily:"monospace", fontWeight:800, color:"#1e3a6e" }}>{order.reference||"—"}</span></div>
                  <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.recueLe")}</span><span className={styles.detailValue}>{fmtDateTime(order.createdAt, lang)}</span></div>
                  <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.paiement")}</span><span className={styles.detailValue} style={{ color:order.isPaid?"#059669":"#d97706" }}>{order.isPaid?t("gc.m.paye"):t("gc.m.enAttente")}</span></div>
                  {order.paidWith && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.methode")}</span><span className={styles.detailValue}>{libPay(t, order.paidWith)||order.paidWith}</span></div>}

                  {/* Champs spécifiques au type */}
                  {(subType==="location_agence"||subType==="location_domicile") && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.debut")}</span><span className={styles.detailValue}>{fmtDate(order.startDate||order.location?.startDate, lang)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.fin")}</span><span className={styles.detailValue}>{fmtDate(order.endDate||order.location?.endDate, lang)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.duree")}</span><span className={styles.detailValue}>{t("gc.m.jours", { n: order.days||order.location?.days||"—" })}</span></div>
                    {order.location?.returnLocation && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.retour")}</span><span className={styles.detailValue}>{order.location.returnLocation}</span></div>}
                    {order.pickupMethod === "livraison" && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.adresseLiv")}</span><span className={styles.detailValue}>{order.pickupAddress||"—"}</span></div>}
                    {order.pickupLat != null && order.pickupLng != null && (
                      <div className={styles.detailItem}>
                        <span className={styles.detailLabel}>{t("gc.m.gps")}</span>
                        <span className={styles.detailValue}>
                          <a href={`https://www.google.com/maps?q=${order.pickupLat},${order.pickupLng}`} target="_blank" rel="noopener noreferrer"><Navigation size={16} aria-hidden="true" /> {t("gc.m.voirCarte")}</a>
                        </span>
                      </div>
                    )}
                  </>}
                  {subType==="vente" && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.dateRdv")}</span><span className={styles.detailValue}>{fmtDate(order.preferredDate||order.essai?.preferredDate, lang)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.heure")}</span><span className={styles.detailValue}>{order.preferredTime||order.essai?.preferredTime||"—"}</span></div>
                    {order.essai?.notes && <div className={styles.detailItem} style={{gridColumn:"span 2"}}><span className={styles.detailLabel}>{t("gc.m.notes")}</span><span className={styles.detailValue}>{order.essai.notes}</span></div>}
                  </>}
                  {subType==="chauffeur" && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.date")}</span><span className={styles.detailValue}>{fmtDate(order.chauffeur?.date||order.startDate, lang)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.duree")}</span><span className={styles.detailValue}>{libelleDureeChauffeur(order.chauffeur)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.depart")}</span><span className={styles.detailValue}>{order.chauffeur?.lieuDepart||"—"}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.destination")}</span><span className={styles.detailValue}>{order.chauffeur?.destination||"—"}</span></div>
                    {order.chauffeur?.notes && <div className={styles.detailItem} style={{gridColumn:"span 2"}}><span className={styles.detailLabel}>{t("gc.m.notes")}</span><span className={styles.detailValue}>{order.chauffeur.notes}</span></div>}
                  </>}
                  {subType==="piece" && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.quantite")}</span><span className={styles.detailValue}>{order.piece?.quantity||1} × {fmtXOF(order.piece?.unitPrice||0)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.mode")}</span><span className={styles.detailValue}>{order.piece?.saleMode==="import" ? t("gc.m.importation") : t("gc.m.venteDirecte")}</span></div>
                    <div className={styles.detailItem} style={{gridColumn:"span 2"}}><span className={styles.detailLabel}>{t("gc.m.adresseLivraison")}</span><span className={styles.detailValue}>{order.piece?.delivery?.address}, {order.piece?.delivery?.ville} ({order.piece?.delivery?.country})</span></div>
                    {order.piece?.delivery?.instructions && <div className={styles.detailItem} style={{gridColumn:"span 2"}}><span className={styles.detailLabel}>{t("gc.m.instructions")}</span><span className={styles.detailValue}>{order.piece.delivery.instructions}</span></div>}
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.livraison")}</span><span className={styles.detailValue}>{fmtXOF(order.piece?.delivery?.fee||0)}{order.piece?.delivery?.distanceKm ? ` (${order.piece.delivery.distanceKm} km)` : ""}</span></div>
                    {order.piece?.importFees > 0 && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.fraisImport")}</span><span className={styles.detailValue}>{fmtXOF(order.piece.importFees)}</span></div>}
                    {order.piece?.deposit > 0 && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.acompte")}</span><span className={styles.detailValue} style={{ color: order.piece.depositReceivedAt ? "#059669" : "#b45309" }}>{fmtXOF(order.piece.deposit)} — {order.piece.depositReceivedAt ? t("gc.m.recu") : t("gc.m.aRecevoir")}</span></div>}
                    {order.piece?.tracking?.trackingNumber && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.suivi")}</span><span className={styles.detailValue}>{order.piece.tracking.carrier || ""} {order.piece.tracking.trackingNumber}</span></div>}
                    {/* Vente transfrontalière : conditions Incoterms® convenues avec l'acheteur. */}
                    {order.piece?.international && <div style={{ gridColumn: "1 / -1" }}><ConditionsIncoterm type="booking" id={order.id || order._id} /></div>}
                    {/* VIT AUTO Logistique : le vendeur peut organiser le transport
                        de sa vente, ou suivre celui que l'acheteur a demandé. */}
                    {!["cancelled", "rejected"].includes(order.status) && (
                      <div className={styles.detailItem} style={{ gridColumn: "1 / -1" }}>
                        <span className={styles.detailLabel}>{t("gc.m.transport")}</span>
                        <span className={styles.detailValue}>
                          <Link to={`/logistique?commande=booking:${order.id || order._id}`}><Package size={16} aria-hidden="true" /> {t("gc.m.organiser")}</Link> · <Link to="/logistique/vendeur">{t("gc.m.transportsVentes")}</Link>
                        </span>
                      </div>
                    )}
                  </>}
                  {subType==="leasing" && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.apport")}</span><span className={styles.detailValue}>{fmtXOF(order.leasing?.apportInitial||0)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.mensualite")}</span><span className={styles.detailValue}>{fmtXOF(order.leasing?.mensualite||0)}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.duree")}</span><span className={styles.detailValue}>{t("gc.m.mois", { n: order.leasing?.duree||"—" })}</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.taux")}</span><span className={styles.detailValue}>{order.leasing?.tauxInteret||"—"}%</span></div>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.totalLeasing")}</span><span className={styles.detailValue}>{fmtXOF(order.leasing?.totalLeasing||0)}</span></div>
                    {order.leasing?.organisme && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.organisme")}</span><span className={styles.detailValue}>{order.leasing.organisme}</span></div>}
                    {order.leasing?.fraisDossier != null && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.fraisDossier")}</span><span className={styles.detailValue}>{fmtXOF(order.leasing.fraisDossier)}</span></div>}
                    {order.leasing?.optionAchat != null && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.optionAchat")}</span><span className={styles.detailValue}>{fmtXOF(order.leasing.optionAchat)}</span></div>}
                    {order.leasing?.kmAnnuel != null && <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.kmAn")}</span><span className={styles.detailValue}>{order.leasing.kmAnnuel.toLocaleString(localeDe(lang))} km</span></div>}
                    {order.leasing?.situation?.profession && (
                      <div className={styles.detailItem} style={{ gridColumn: "1 / -1" }} data-testid="situation-declaree">
                        <span className={styles.detailLabel}>{t("gc.m.situation")}</span>
                        <span className={styles.detailValue}>
                          {t("gc.m.situationTxt", { prof: order.leasing.situation.profession, rev: fmtXOF(order.leasing.situation.revenusMensuels || 0), anc: libelleOu(t, `gc.anc.${order.leasing.situation.anciennete}`, LIBELLE_ANCIENNETE[order.leasing.situation.anciennete]) || "—" })}
                        </span>
                      </div>
                    )}
                  </>}
                  {subType==="import_export" && <>
                    <div className={styles.detailItem}><span className={styles.detailLabel}>{t("gc.m.dateDemande")}</span><span className={styles.detailValue}>{fmtDate(order.preferredDate||order.createdAt, lang)}</span></div>
                    {order.essai?.notes && <div className={styles.detailItem} style={{gridColumn:"span 2"}}><span className={styles.detailLabel}>{t("gc.m.detailsIe")}</span><span className={styles.detailValue}>{order.essai.notes}</span></div>}
                  </>}
                </div>

                {/* Finances */}
                <div className={styles.finBreakdown}>
                  <div className={styles.finTitle}>{t("gc.m.decomposition")}</div>
                  <div className={styles.finRow}><span>{t("gc.m.totalClient")}</span><strong>{fmtXOF(totalAmt)}</strong></div>
                  {order.deliveryFee > 0 && <div className={styles.finRow}><span>{t("gc.m.dontLiv")}</span><strong>{fmtXOF(order.deliveryFee)}</strong></div>}
                  {order.piece?.delivery?.fee > 0 && <div className={styles.finRow}><span>{t("gc.m.dontLivRev")}</span><strong>{fmtXOF(order.piece.delivery.fee)}</strong></div>}
                  {order.piece?.importFees > 0 && <div className={styles.finRow}><span>{t("gc.m.dontImportRev")}</span><strong>{fmtXOF(order.piece.importFees)}</strong></div>}
                  <div className={styles.finRow} style={{color:"#dc2626"}}><span>{t("gc.m.commission", { p: Math.round(commRate*100) })}</span><strong>− {fmtXOF(commAmt)}</strong></div>
                  <div className={styles.finRowNet}><span>{t("gc.m.netPartenaire")}</span><strong>{fmtXOF(netAmt)}</strong></div>
                  {order.cautionAmount > 0 && <div className={styles.finRow} style={{color:"#d97706"}}><span>{t("gc.m.caution")}</span><strong>{fmtXOF(order.cautionAmount)}</strong></div>}
                </div>

                {/* Options location */}
                {order.location?.options && Object.values(order.location.options).some(Boolean) && (
                  <div className={styles.optionsList}>
                    {order.location.options.gps       && <span className={styles.optionTag}><Navigation size={16} aria-hidden="true" /> GPS</span>}
                    {order.location.options.babySeat  && <span className={styles.optionTag}><Baby size={16} aria-hidden="true" /> {t("gc.m.opt.babySeat")}</span>}
                    {order.location.options.insurance && <span className={styles.optionTag}><Shield size={16} aria-hidden="true" /> {t("gc.m.opt.insurance")}</span>}
                    {order.location.options.driver    && <span className={styles.optionTag}><IdCard size={16} aria-hidden="true" /> {t("gc.m.opt.driver")}</span>}
                    {order.location.options.additionalDriver && <span className={styles.optionTag}><Users size={16} aria-hidden="true" /> {t("gc.m.opt.additionalDriver")}</span>}
                    {order.location.options.unlimitedMileage && <span className={styles.optionTag}><Route size={16} aria-hidden="true" /> {t("gc.m.opt.unlimitedMileage")}</span>}
                    {order.location.options.airportDelivery  && <span className={styles.optionTag}><Plane size={16} aria-hidden="true" /> {t("gc.m.opt.airportDelivery")}</span>}
                  </div>
                )}

                {/* Reçu de réservation VIT AUTO (le contrat est celui du partenaire, émis dans Documents) */}
                {contractId && (
                  <div style={{ marginTop:12 }}>
                    <Link to={`/contract/${order.id}`} target="_blank" rel="noopener noreferrer" className={styles.contractLinkLarge}>
                      <FileText size={16} aria-hidden="true" /> {t("gc.m.contratDigital")}
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ══ BLOC 2 : LIEU DE PRISE EN CHARGE (livraison / domicile) ════════ */}
          {isLiv && pickupAddr && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle}><MapPin size={16} aria-hidden="true" /> {subType === "location_domicile" ? t("gc.m.adresseDeLiv") : t("gc.m.adresseDePec")}</div>
              <div className={styles.pickupBlock}>
                <div className={styles.pickupAddr}>
                  <div className={styles.pickupAddrText}>{pickupAddr}</div>
                  {hasGps && <div className={styles.pickupGps}><Radio size={16} aria-hidden="true" /> GPS · {Number(order.pickupLat).toFixed(5)}, {Number(order.pickupLng).toFixed(5)}</div>}
                </div>
                <div className={styles.pickupActions}>
                  {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={styles.mapsBtn}><Navigation size={16} aria-hidden="true" /> Google Maps</a>}
                  {order.phone && <a href={`https://wa.me/${order.phone?.replace(/[\s+-]/g,"")}?text=${encodeURIComponent(t("gc.m.waRdv", { prenom: order.firstName||"" }))}`} target="_blank" rel="noopener noreferrer" className={styles.whatsappBtn}><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>}
                </div>
              </div>
              {hasGps && <iframe title={t("gc.m.carte")} loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${order.pickupLng-.01},${order.pickupLat-.01},${order.pickupLng+.01},${order.pickupLat+.01}&layer=mapnik&marker=${order.pickupLat},${order.pickupLng}`} className={styles.mapFrame} />}
              {order.location?.returnLocation && <div className={styles.returnRow}><span><RefreshCw size={16} aria-hidden="true" /> {t("gc.m.lieuRetour")}</span><strong>{order.location.returnLocation}</strong></div>}
            </div>
          )}

          {/* ══ BLOC 3 : SUIVI — WORKFLOW PAR TYPE ══════════════════════════ */}
          {isActive && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle} style={{ color: wf.color }}><BarChart3 size={16} aria-hidden="true" /> {t("gc.m.suiviCmd", { badge: wfBadge })}</div>
              <div className={styles.timeline}>
                {wf.steps.map((step, idx) => {
                  const statusOrder = wf.steps.map(s=>s.s);
                  const curIdx = statusOrder.indexOf(stepStatus);
                  const myIdx  = statusOrder.indexOf(step.s);
                  const done    = curIdx > myIdx;
                  const current = curIdx === myIdx;
                  return (
                    <div key={step.s} className={[styles.timelineStep, done?styles.timelineDone:current?styles.timelineCurrent:styles.timelineFuture].join(" ")}>
                      <div className={styles.timelineDot} style={{ background:(done||current)?step.c:"#e2e8f0" }}>
                        {done ? "✓" : step.i}
                      </div>
                      {idx < wf.steps.length-1 && <div className={[styles.timelineLine, done?styles.timelineLineDone:""].join(" ")} />}
                      <div className={styles.timelineLabel}>{etapeLib(t, subType, step)}</div>
                    </div>
                  );
                })}
              </div>
              {/* Description de l'étape courante */}
              {(() => { const cur = etape(stepStatus); return cur?.desc ? <p style={{ fontSize:".82rem", color:"#64748b", margin:"8px 0 0", textAlign:"center" }}>{etapeDesc(t, subType, cur)}</p> : null; })()}
            </div>
          )}
          {order.status === "completed" && (() => {
            const alreadyRatedClient = clientRated || !!order?.clientReviewByPartner || !!orderDetail?.clientReviewByPartner;
            const clientId = orderDetail?.client?._id || orderDetail?.client || order?.client?._id || order?.client || null;
            const submitClientRating = async () => {
              if (!clientId) return;
              setClientRatingSubmitting(true);
              const r = await onRateClient(order.id, clientId, clientRatingForm);
              setClientRatingSubmitting(false);
              if (r?.ok) { setClientRated(true); setShowRateClient(false); }
            };
            return (
              <div className={styles.completedBanner} style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 10 }}>
                <span><Flag size={16} aria-hidden="true" /> {t("gc.m.termineeNotif")}</span>
                {alreadyRatedClient ? (
                  <span style={{ fontSize: "0.85rem", fontWeight: 600 }}><CheckCircle2 size={16} aria-hidden="true" /> {t("gc.m.clientNote")}</span>
                ) : !showRateClient ? (
                  <button type="button" onClick={() => setShowRateClient(true)}
                    style={{ alignSelf: "flex-start", background: "#fff", border: "1.5px solid #10b981", color: "#059669", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer" }}>
                    <Star size={16} aria-hidden="true" /> {t("gc.m.noterClient")}
                  </button>
                ) : (
                  <div style={{ background: "#fff", border: "1px solid #a7f3d0", borderRadius: 10, padding: 12 }}>
                    <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                      {[1,2,3,4,5].map((s) => (
                        <button key={s} type="button" onClick={() => setClientRatingForm((f) => ({ ...f, note: s }))}
                          style={{ background: "none", border: "none", fontSize: "1.3rem", cursor: "pointer", color: s <= clientRatingForm.note ? "#f59e0b" : "#d1d5db" }}>★</button>
                      ))}
                    </div>
                    <textarea rows={2} placeholder={t("gc.m.notePh")}
                      value={clientRatingForm.commentaire}
                      onChange={(e) => setClientRatingForm((f) => ({ ...f, commentaire: e.target.value }))}
                      style={{ width: "100%", borderRadius: 8, border: "1.5px solid #e2e8f0", padding: "8px 10px", fontSize: "0.85rem", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box", marginBottom: 10 }} />
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" disabled={clientRatingSubmitting} onClick={submitClientRating}
                        style={{ background: "#10b981", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer" }}>
                        {clientRatingSubmitting ? t("gc.m.envoi") : t("gc.m.publier")}
                      </button>
                      <button type="button" onClick={() => setShowRateClient(false)}
                        style={{ background: "transparent", border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "8px 14px", fontSize: "0.85rem", cursor: "pointer", color: "#64748b" }}>
                        {t("gc.m.annuler")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ══ BLOC 4 : ACTION UNIQUE ════════════════════════════════════════ */}

          {/* ── Nouvelle commande — Décision ─────────────────────────────── */}
          {/* Leasing / crédit (2026-12-13) : le vendeur statue sur le financement,
              après étude avec son organisme — accepter confirme la demande. */}
          {ACTION === "decision" && subType === "leasing" && (
            <div data-testid="decision-financement" className={styles.sectionCard} style={{ border:"2px solid #fde68a", background:"#fffbeb" }}>
              <div className={styles.sectionCardTitle}><Zap size={16} aria-hidden="true" /> {t("gc.m.financement")}</div>
              <p className={styles.decisionHelp} style={{ marginBottom:12 }}>
                {t("gc.m.financementTxt", { org: order.leasing?.organisme ? ` (${order.leasing.organisme})` : "" })}
              </p>
              <div className={styles.decisionBtns}>
                <button className={styles.btnAccept} onClick={() => onFinancing?.(order.id, "accepte")}>
                  <span><CheckCircle2 size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.accepterFin")}</strong><span>{t("gc.m.accepterFinTxt")}</span></div>
                </button>
                <button className={styles.btnRefuse} onClick={() => onFinancing?.(order.id, "refuse")}>
                  <span>✕</span><div><strong>{t("gc.m.refuser")}</strong><span>{t("gc.m.refuserFinTxt")}</span></div>
                </button>
              </div>
            </div>
          )}
          {ACTION === "decision" && subType !== "leasing" && (
            <div className={styles.sectionCard} style={{ border:"2px solid #fde68a", background:"#fffbeb" }}>
              <div className={styles.sectionCardTitle}><Zap size={16} aria-hidden="true" /> {t("gc.m.decision")}</div>
              <p className={styles.decisionHelp} style={{ marginBottom:12 }}>
                {t("gc.m.decisionTxt")} <strong>{t("gc.m.decisionVerif")}</strong>
              </p>
              <div className={styles.decisionBtns}>
                <button className={styles.btnAccept} onClick={() => onConfirm(order.id)}>
                  <span><CheckCircle2 size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.accepterResa")}</strong><span>{t("gc.m.contratAuto")}</span></div>
                </button>
                <button className={styles.btnRefuse} onClick={() => onReject(order.id)}>
                  <span>✕</span><div><strong>{t("gc.m.refuser")}</strong><span>{t("gc.m.avecMotif")}</span></div>
                </button>
              </div>
            </div>
          )}

          {/* ── Préparation — checklist adaptée agence/livraison (2026-09) ──
              Remplace l'ancienne étape "Commencer la préparation", qui ne
              faisait que déplacer un statut : la préparation est désormais
              une consigne affichée dès l'acceptation (documents client à
              vérifier, reçu à imprimer, consigne différente selon que le
              client vient chercher le véhicule ou se fait livrer), sans clic
              supplémentaire dans le parcours. Reste affichée pour une
              commande encore au statut "preparing" (réservations antérieures
              à la simplification). ─────────────────────────────────────── */}
          {["confirmed", "preparing"].includes(order.status) && (subType === "location_agence" || subType === "location_domicile") && (
            <div className={styles.sectionCard} style={{ border: "1.5px solid #bae6fd", background: "#f0f9ff" }}>
              <div className={styles.sectionCardTitle}><ClipboardList size={16} aria-hidden="true" /> {t("gc.m.aFaire")}</div>
              <ul style={{ margin: "6px 0 10px", paddingLeft: 18, fontSize: ".85rem", color: "#334155", lineHeight: 1.6 }}>
                <li>{t("gc.m.aFaire1")}</li>
                {subType === "location_agence" ? (
                  <li>{t("gc.m.aFaireAgence")}</li>
                ) : (
                  <li>{t("gc.m.aFaireLiv")}</li>
                )}
                <li>{t("gc.m.aFaireRecuAv")} <Link to={`/contract/${order.id}`} target="_blank" rel="noopener noreferrer" style={{ color: "#2563eb", fontWeight: 600 }}>{t("gc.m.recuResa")}</Link> {subType === "location_agence" ? t("gc.m.aFaireRecuAg") : t("gc.m.aFaireRecuLiv")}</li>
              </ul>
            </div>
          )}

          {/* ── État des lieux photo (outil du palier Business) ───────────
              La caution est le premier motif de friction de la location :
              sans preuve horodatée, une retenue se discute parole contre
              parole. Proposé au départ dès que le véhicule est prêt, et au
              retour une fois la transaction conclue. ──────────────────── */}
          {(subType === "location_agence" || subType === "location_domicile")
            && ["ready", "in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation", "completed"].includes(order.status) && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle}><Camera size={16} aria-hidden="true" /> {t("gc.m.edl")}</div>
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                {["depart", "retour"].map((m) => {
                  const fait = orderDetail?.etatDesLieux?.[m]?.faitLe;
                  return (
                    <button key={m} type="button"
                      onClick={() => setEdlForm((f) => ({ ...f, moment: m }))}
                      style={{ flex: 1, padding: "7px 10px", borderRadius: 8, fontSize: ".82rem", fontWeight: 600, cursor: "pointer",
                        border: edlForm.moment === m ? "1.5px solid #2563eb" : "1.5px solid #e2e8f0",
                        background: edlForm.moment === m ? "#eff6ff" : "#fff",
                        color: fait ? "#059669" : "#334155" }}>
                      {fait ? "✓ " : ""}{m === "depart" ? t("gc.m.edlDepart") : t("gc.m.edlRetour")}
                      {fait && <span style={{ display: "block", fontWeight: 400, fontSize: ".72rem" }}>{new Date(fait).toLocaleDateString(localeDe(lang))}</span>}
                    </button>
                  );
                })}
              </div>
              {orderDetail?.etatDesLieux?.[edlForm.moment]?.faitLe ? (
                <div style={{ fontSize: ".84rem", color: "#334155" }}>
                  <p style={{ margin: "0 0 8px" }}>
                    {t("gc.m.edlEnreg1", { n: orderDetail.etatDesLieux[edlForm.moment].photos?.length || 0 })}
                    {orderDetail.etatDesLieux[edlForm.moment].kilometrage != null && t("gc.m.edlKm", { n: orderDetail.etatDesLieux[edlForm.moment].kilometrage })}
                    {orderDetail.etatDesLieux[edlForm.moment].carburant != null && t("gc.m.edlCarb", { n: orderDetail.etatDesLieux[edlForm.moment].carburant })}
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(orderDetail.etatDesLieux[edlForm.moment].photos || []).map((u, i) => (
                      <a key={i} href={u} target="_blank" rel="noopener noreferrer">
                        <img src={u} alt={t("gc.m.edlPhoto", { n: i + 1 })} style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 6, border: "1px solid #e2e8f0" }} />
                      </a>
                    ))}
                  </div>
                  <p style={{ margin: "8px 0 0", fontSize: ".78rem", color: "#6d7a95" }}>
                    {t("gc.m.edlUnique")}
                  </p>
                </div>
              ) : (
                <>
                  <p className={styles.decisionHelp}>
                    {t("gc.m.edlAide")}
                  </p>
                  <input type="file" accept="image/*" multiple capture="environment"
                    onChange={async (e) => {
                      const fichiers = [...e.target.files].slice(0, 12 - edlForm.photos.length);
                      const lues = (await Promise.all(fichiers.map(readFileEdit))).filter(Boolean);
                      setEdlForm((f) => ({ ...f, photos: [...f.photos, ...lues].slice(0, 12) }));
                      e.target.value = "";
                    }}
                    style={{ fontSize: ".82rem", marginBottom: 8 }} />
                  {edlForm.photos.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {edlForm.photos.map((u, i) => (
                        <div key={i} style={{ position: "relative" }}>
                          <img src={u} alt={t("gc.m.photoN", { n: i + 1 })} style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 6 }} />
                          <button type="button" onClick={() => setEdlForm((f) => ({ ...f, photos: f.photos.filter((_, idx) => idx !== i) }))}
                            style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", border: "none", background: "#dc2626", color: "#fff", fontSize: ".7rem", cursor: "pointer" }}
                            aria-label={t("gc.m.retirerPhoto")}>✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                    <label style={{ flex: 1, fontSize: ".8rem", color: "#334155" }}>{t("gc.m.kilometrage")}
                      <input type="number" min="0" value={edlForm.kilometrage} onChange={(e) => setEdlForm((f) => ({ ...f, kilometrage: e.target.value }))} style={MI} placeholder={t("gc.m.ex", { v: "84 500" })} />
                    </label>
                    <label style={{ flex: 1, fontSize: ".8rem", color: "#334155" }}>{t("gc.m.carburantPct")}
                      <input type="number" min="0" max="100" value={edlForm.carburant} onChange={(e) => setEdlForm((f) => ({ ...f, carburant: e.target.value }))} style={MI} placeholder={t("gc.m.ex", { v: "75" })} />
                    </label>
                  </div>
                  <textarea value={edlForm.notes} onChange={(e) => setEdlForm((f) => ({ ...f, notes: e.target.value }))} rows={2} maxLength={1000}
                    style={MI} placeholder={t("gc.m.edlNotesPh")} />
                  <button type="button" className={styles.btnPrimary} style={{ marginTop: 8 }}
                    disabled={edlBusy || edlForm.photos.length === 0}
                    onClick={async () => {
                      setEdlBusy(true);
                      const ok = await onEtatDesLieux(order.id, { ...edlForm });
                      setEdlBusy(false);
                      if (ok) setEdlForm((f) => ({ ...f, photos: [], kilometrage: "", carburant: "", notes: "" }));
                    }}>
                    {edlBusy ? t("gc.m.enregistrement") : (edlForm.moment === "depart" ? t("gc.m.edlBtnDepart") : t("gc.m.edlBtnRetour"))}
                  </button>
                  {edlForm.photos.length === 0 && (
                    <p style={{ margin: "6px 0 0", fontSize: ".78rem", color: "#6d7a95" }}>
                      {t("gc.m.edlPhotoReq")}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Report de séance (outil du palier Business) ────────────────
              Une sortie annulée ne rapporte rien ; une sortie reportée se
              facture. Le partenaire PROPOSE, le client accepte ou refuse —
              déplacer une séance payée sans son accord reviendrait à
              confisquer son paiement. ─────────────────────────────────── */}
          {order.type === "activite" && ["pending", "confirmed", "preparing", "ready"].includes(order.status) && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle}><CalendarDays size={16} aria-hidden="true" /> {t("gc.m.report")}</div>
              {orderDetail?.activite?.report?.proposeLe && !orderDetail.activite.report.accepteLe && !orderDetail.activite.report.refuseLe ? (
                <p style={{ fontSize: ".84rem", color: "#334155", margin: 0 }}>
                  {t("gc.m.reportPropose", { d: new Date(orderDetail.activite.report.nouvelleDate).toLocaleString(localeDe(lang)) })}
                </p>
              ) : (
                <>
                  <p className={styles.decisionHelp}>
                    {t("gc.m.reportAide")}
                  </p>
                  {orderDetail?.activite?.report?.refuseLe && (
                    <p style={{ fontSize: ".8rem", color: "#b45309", margin: "0 0 8px" }}>
                      {t("gc.m.reportRefuse")}
                    </p>
                  )}
                  <label style={{ fontSize: ".8rem", color: "#334155" }}>{t("gc.m.nouvelleDate")}
                    <input type="datetime-local" value={reportForm.nouvelleDate} onChange={(e) => setReportForm((f) => ({ ...f, nouvelleDate: e.target.value }))} style={MI} />
                  </label>
                  <label style={{ fontSize: ".8rem", color: "#334155", display: "block", marginTop: 8 }}>{t("gc.m.motif")}
                    <select value={reportForm.motif} onChange={(e) => setReportForm((f) => ({ ...f, motif: e.target.value }))} style={MI}>
                      {["meteo", "materiel", "effectif", "autre"].map((v) => <option key={v} value={v}>{t(`gc.m.motif.${v}`)}</option>)}
                    </select>
                  </label>
                  <textarea value={reportForm.note} onChange={(e) => setReportForm((f) => ({ ...f, note: e.target.value }))} rows={2} maxLength={500}
                    style={{ ...MI, marginTop: 8 }} placeholder={t("gc.m.reportNotePh")} />
                  <button type="button" className={styles.btnPrimary} style={{ marginTop: 8 }}
                    disabled={reportBusy || !reportForm.nouvelleDate}
                    onClick={async () => {
                      setReportBusy(true);
                      const ok = await onReportSeance(order.id, { ...reportForm, nouvelleDate: new Date(reportForm.nouvelleDate).toISOString() });
                      setReportBusy(false);
                      if (ok) setReportForm({ nouvelleDate: "", motif: "meteo", note: "" });
                    }}>
                    {reportBusy ? t("gc.m.envoi") : t("gc.m.proposerDate")}
                  </button>
                </>
              )}
            </div>
          )}

          {/* ── Suivi de livraison en direct (location livrée, pièce) : mêmes étapes
              que le client ; partage de la position du livreur pendant le trajet. */}
          {/* Contrôle VIT AUTO : code de remise du client (preuve datée du service). */}
          <SaisieCodeRemise bookingId={order.id} type={order.type} statut={order.status} confirmeLe={orderDetail?.controle?.remiseConfirmeeLe || order.controle?.remiseConfirmeeLe} token={jetonSuivi} piece={order.piece} />
          {/* Documents de la réservation (31/12/2026) : reçu VIT AUTO, contrat et documents du partenaire, pièces du client. */}
          <DocumentsReservation bookingId={order.id} token={jetonSuivi} role="partenaire" typeReservation={order.type} statutReservation={order.status}
            recu={!!contractId}
            pieces={order.type === "location" || idNumber || licNumber || order.clientInfo?.passportNumber
              ? { idType, idNumber, licenseNumber: licNumber, passportNumber: order.clientInfo?.passportNumber || null } : null} />
          {(orderDetail?.controle?.clotureDemandeeLe || order.controle?.clotureDemandeeLe) && !["completed", "cancelled", "waiting_client_validation"].includes(order.status) && (
            <p role="note" style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "10px 12px", fontSize: ".84rem", color: "#78350f", margin: "10px 0 0" }}>
              {t("gc.m.cloture")}
            </p>
          )}

          {/* Société : confier la mission à un autre chauffeur, lien de mission sans compte ;
              location : lien pour l'agent qui remet le véhicule ; loisirs : lien de séance du guide (24/12/2026) ;
              pièces livrées localement : lien du préparateur / livreur (25/12/2026). */}
          {(["chauffeur", "location", "activite"].includes(order.type) || (order.type === "piece" && !order.piece?.international && order.piece?.saleMode !== "import")) && !["cancelled", "completed"].includes(order.status) && (
            <IntervenantMission bookingId={order.id} statut={order.status} type={order.type} />
          )}

          {(order.pickupMethod === "livraison" || order.type === "piece" || order.type === "chauffeur") && !["cancelled", "completed", "pending"].includes(order.status) && (
            <SuiviLivraison bookingId={order.id} token={jetonSuivi} sansEtapes={order.type === "chauffeur"}
              autoPartage={order.type === "chauffeur" && order.status === "preparing"} />
          )}

          {/* ── Échéancier d'une mise à disposition (outil du palier Business)
              L'échéancier DÉCOUPE le montant de la commande, il ne s'y ajoute
              pas. Constater un règlement n'est pas verrouillé : sans cela,
              l'argent rentrerait sans trace. ──────────────────────────── */}
          {order.type === "chauffeur" && orderDetail?.chauffeur?.contrat?.dureeMois > 0 && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle}>
                <Receipt size={16} aria-hidden="true" /> {t("gc.m.contratMad", { n: orderDetail.chauffeur.contrat.dureeMois })}
              </div>
              <p className={styles.decisionHelp}>
                {t("gc.m.parMois", { p: fmtXOF(orderDetail.chauffeur.contrat.mensualite) })}
                {orderDetail.chauffeur.contrat.remisePourcent > 0 && t("gc.m.remiseEng", { n: orderDetail.chauffeur.contrat.remisePourcent })}.
                {" "}{t("gc.m.marquerEch")}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(orderDetail.chauffeur.contrat.echeances || []).map((e) => {
                  // Statut calculé par le miroir de la règle serveur — jamais
                  // recomparé ici : une commande annulée n'a plus d'échéance
                  // due, et l'oublier afficherait de l'argent à encaisser qui
                  // ne l'est plus.
                  const statut = statutEcheance(e, order.status);
                  const fond = { reglee: "#f0fdf4", due: "#fffbeb", a_venir: "#f8fafc", annulee: "#f8fafc" }[statut];
                  const bord = { reglee: "#bbf7d0", due: "#fde68a", a_venir: "#e2e8f0", annulee: "#e2e8f0" }[statut];
                  return (
                    <div key={e.numero} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 8,
                      background: fond, border: `1px solid ${bord}` }}>
                      <span style={{ fontSize: ".8rem", fontWeight: 700, color: "#334155", minWidth: 28 }}>#{e.numero}</span>
                      <span style={{ fontSize: ".8rem", color: "#6d7a95", flex: 1 }}>
                        {new Date(e.dateEcheance).toLocaleDateString(localeDe(lang))}
                      </span>
                      <strong style={{ fontSize: ".84rem", textDecoration: statut === "annulee" ? "line-through" : "none" }}>{fmtXOF(e.montant)}</strong>
                      {statut === "due" ? (
                        <button type="button" className={styles.btnSecondary} style={{ padding: "4px 10px", fontSize: ".78rem" }}
                          disabled={echeanceBusy === e.numero}
                          onClick={async () => {
                            setEcheanceBusy(e.numero);
                            await onReglerEcheance(order.id, e.numero, "");
                            setEcheanceBusy(null);
                          }}>
                          {echeanceBusy === e.numero ? "…" : t("gc.m.marquerReglee")}
                        </button>
                      ) : (
                        <span style={{ fontSize: ".78rem", fontWeight: 600, color: COULEUR_ECHEANCE[statut] }}>
                          {libelleOu(t, `gc.ech.${statut}`, LIBELLE_ECHEANCE[statut])}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Pièce détachée : expédier (suivi) puis marquer livrée ────── */}
          {ACTION === "piece_progress" && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle} style={{ color: wf.color }}>
                <Settings size={16} aria-hidden="true" /> {t("gc.m.etapeEnCours", { l: etape(order.status) ? etapeLib(t, subType, etape(order.status)) : t("gc.m.avancement") })}
              </div>
              <p className={styles.decisionHelp}>{etapeDesc(t, subType, etape(order.status))}</p>
              {order.piece?.deposit > 0 && !order.piece?.depositReceivedAt && (
                <label style={{ display:"flex", alignItems:"center", gap:8, fontSize:".85rem", marginBottom:10, cursor:"pointer" }}>
                  <input type="checkbox" checked={shipForm.depositReceived} onChange={(e) => setShipForm((f) => ({ ...f, depositReceived: e.target.checked }))} />
                  {t("gc.m.acompteRecu", { p: fmtXOF(order.piece.deposit) })}
                </label>
              )}
              {order.status === "preparing" ? (
                <>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:10 }}>
                    <input placeholder={t("gc.m.transporteurPh")} value={shipForm.carrier} onChange={(e) => setShipForm((f) => ({ ...f, carrier: e.target.value }))}
                      style={{ padding:"9px 12px", border:"1.5px solid #e2e8f0", borderRadius:8, fontSize:".88rem" }} />
                    <input placeholder={t("gc.m.suiviPh")} value={shipForm.trackingNumber} onChange={(e) => setShipForm((f) => ({ ...f, trackingNumber: e.target.value }))}
                      style={{ padding:"9px 12px", border:"1.5px solid #e2e8f0", borderRadius:8, fontSize:".88rem" }} />
                  </div>
                  <button className={styles.nextStepBtn} onClick={() => onShipPart(order.id, shipForm)}>
                    <Truck size={16} aria-hidden="true" /> {t("gc.m.pieceExpediee")}
                  </button>
                </>
              ) : (
                <button className={styles.nextStepBtn} onClick={() => onDeliverPart(order.id, shipForm)}>
                  <Hand size={16} aria-hidden="true" /> {t("gc.m.pieceLivree")}
                </button>
              )}
            </div>
          )}

          {/* ── Progression — Prochaine étape ────────────────────────────── */}
          {ACTION === "progress" && nextBtnCfg && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle} style={{ color: wf.color }}>
                <Settings size={16} aria-hidden="true" /> {t("gc.m.etapeEnCours", { l: etape(stepStatus) ? etapeLib(t, subType, etape(stepStatus)) : t("gc.m.avancement") })}
              </div>
              {etape(stepStatus)?.desc && (
                <p className={styles.decisionHelp}>{etapeDesc(t, subType, etape(stepStatus))}</p>
              )}
              {(() => {
                // Mission chauffeur : ni départ ni démarrage des heures à l'avance
                // (même règle que le serveur, constants/parcoursChauffeur.js).
                const cible = { onPrepare: "preparing", onInProgress: "in_progress" }[nextBtnCfg.fn];
                const attente = order.type === "chauffeur" && cible ? tropTot(cible, order.chauffeur?.date) : null;
                return (
                  <>
                    <button className={styles.nextStepBtn} disabled={!!attente} onClick={() => FN_MAP[nextBtnCfg.fn]?.(order.id)}>
                      <Ico e={nextBtnCfg.icon} /> {wfTexte(t, subType, `b.${order.status}`, nextBtnCfg.label)} {lang === "ar" ? "←" : "→"}
                    </button>
                    {attente && (
                      <p className={styles.decisionHelp} role="note">
                        {t("gc.m.disponibleDes", { d: attente.toLocaleString(localeDe(lang), { dateStyle: "short", timeStyle: "short" }) })}
                      </p>
                    )}
                  </>
                );
              })()}

              {/* Fast-mode : UNIQUEMENT si la prochaine étape = remise directe au client */}
              {showFastMode && (
                <div style={{ marginTop:12, paddingTop:12, borderTop:"1px solid #f1f5f9" }}>
                  <p style={{ fontSize:".8rem", color:"#059669", fontWeight:600, margin:"0 0 8px" }}>
                    <Zap size={16} aria-hidden="true" /> {t("gc.m.raccourci")}
                  </p>
                  {!fastMode ? (
                    <div className={styles.decisionBtns}>
                      <button className={styles.btnAccept} onClick={() => setFastMode("present")}>
                        <span><Handshake size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.presentEnc")}</strong><span>{t("gc.m.presentEncTxt")}</span></div>
                      </button>
                      <button className={styles.btnRefuse} onClick={() => onPartnerConfirm(order.id, {clientPresent:false,finalAmount:0,paymentMethod:"cash"})}>
                        <span><Ban size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.absent")}</strong><span>{t("gc.m.absentTxt")}</span></div>
                      </button>
                    </div>
                  ) : (
                    <TxForm devise={order?.devise} form={txForm} setForm={setTxForm} commRate={commRate} isVente={subType === "vente"}
                      onSubmit={() => {
                        if(!txForm.finalAmount||Number(txForm.finalAmount)<=0) return;
                        if(txForm.financing?.type!=="comptant" && (!txForm.financing?.mensualite||Number(txForm.financing.mensualite)<=0)) return;
                        onPartnerConfirm(order.id,{
                          clientPresent:true,finalAmount:Number(txForm.finalAmount),devise:order?.devise||"USD",paymentMethod:txForm.paymentMethod,comment:txForm.comment,
                          financing: subType==="vente" ? {
                            type: txForm.financing?.type||"comptant",
                            apportInitial: Number(txForm.financing?.apportInitial)||0,
                            mensualite: Number(txForm.financing?.mensualite)||0,
                            duree: Number(txForm.financing?.duree)||0,
                            tauxInteret: Number(txForm.financing?.tauxInteret)||0,
                          } : undefined,
                        });
                        setFastMode(null);
                      }}
                      onCancel={() => setFastMode(null)}
                    />
                  )}
                </div>
              )}

              <div style={{ marginTop:12, display:"flex", justifyContent:"flex-end" }}>
                <button className={styles.cancelOrderBtn} onClick={() => onReject(order.id)}>{t("gc.m.annulerCmd")}</button>
              </div>
            </div>
          )}

          {/* ── RDV / Arrivée / Présence ─────────────────────────────────── */}
          {ACTION === "rdv" && (
            <div className={styles.sectionCard} style={{ border:"2px solid #93c5fd", background:"#eff6ff" }}>
              <div className={styles.sectionCardTitle} style={{ color:"#1d4ed8" }}>
                <MapPin size={16} aria-hidden="true" /> {wf.rdvLabel ? wfTexte(t, subType, "rdv", wf.rdvLabel) : t("gc.m.rdvDefaut")}
              </div>
              <p className={styles.decisionHelp} style={{ color:"#1e40af" }}>
                {t("gc.m.rdvVerif", { d: etapeDesc(t, subType, etape(stepStatus)) || "" })}
              </p>
              <div className={styles.decisionBtns}>
                <button className={styles.btnAccept} onClick={() => onClientArrived(order.id)}>
                  <span><MapPin size={16} aria-hidden="true" /></span><div><strong>{wf.rdvPresentLabel ? wfTexte(t, subType, "rdvP", wf.rdvPresentLabel) : t("gc.m.rdvPDefaut")}</strong><span>{t("gc.m.idConforme")}</span></div>
                </button>
                <button className={styles.btnRefuse} onClick={() => onClientAbsent(order.id)}>
                  <span><Ban size={16} aria-hidden="true" /></span><div><strong>{wf.rdvAbsentLabel ? wfTexte(t, subType, "rdvA", wf.rdvAbsentLabel) : t("gc.m.rdvADefaut")}</strong><span>{t("gc.m.signalerAbs")}</span></div>
                </button>
              </div>
              <div style={{ marginTop:10, display:"flex", justifyContent:"flex-end" }}>
                <button className={styles.cancelOrderBtn} onClick={() => onReject(order.id)}>{t("gc.m.annulerX")}</button>
              </div>
            </div>
          )}

          {/* ── Transaction ──────────────────────────────────────────────── */}
          {ACTION === "transaction" && (
            <div className={styles.sectionCard}>
              <div className={styles.sectionCardTitle}><Banknote size={16} aria-hidden="true" /> {t("gc.m.enregTx")}</div>
              <p className={styles.decisionHelp}>{t("gc.m.enregTxAide")}</p>
              {txError && <p className={styles.txError}>{txError}</p>}
              <TxForm devise={order?.devise} form={txForm} setForm={setTxForm} submitting={txSubmitting} commRate={commRate} isVente={subType === "vente"}
                onSubmit={async () => {
                  if(!txForm.finalAmount||Number(txForm.finalAmount)<=0){setTxError(t("gc.m.montantInvalide"));return;}
                  if(txForm.financing?.type!=="comptant" && (!txForm.financing?.mensualite||Number(txForm.financing.mensualite)<=0)){setTxError(t("gc.m.mensualiteInvalide"));return;}
                  setTxError(""); setTxSubmitting(true);
                  await onRecordTransaction(order.id,{
                    finalAmount:Number(txForm.finalAmount),devise:order?.devise||"USD",paymentMethod:txForm.paymentMethod,comment:txForm.comment,
                    financing: subType==="vente" ? {
                      type: txForm.financing?.type||"comptant",
                      apportInitial: Number(txForm.financing?.apportInitial)||0,
                      mensualite: Number(txForm.financing?.mensualite)||0,
                      duree: Number(txForm.financing?.duree)||0,
                      tauxInteret: Number(txForm.financing?.tauxInteret)||0,
                    } : undefined,
                  });
                  setTxSubmitting(false);
                }}
                onCancel={() => onTransactionNotConcluded(order.id)} cancelLabel={t("gc.m.txNonConclue")}
              />
            </div>
          )}

          {/* ── Transaction non conclue ───────────────────────────────────── */}
          {ACTION === "transaction_failed" && (
            <div className={styles.sectionCard} style={{ background:"#fff5f5", border:"1.5px solid #fca5a5" }}>
              <div className={styles.sectionCardTitle} style={{ color:"#dc2626" }}><XCircle size={16} aria-hidden="true" /> {t("gc.m.txNonConclue")}</div>
              <p className={styles.decisionHelp} style={{ color:"#991b1b" }}>
                {t("gc.m.txNonConclueTxt")}
              </p>
              <div className={styles.decisionBtns}>
                <button className={styles.btnAccept} onClick={() => onInProgress(order.id)}>
                  <span><RefreshCw size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.retenter")}</strong><span>{t("gc.m.retenterTxt")}</span></div>
                </button>
                <button className={styles.btnRefuse} onClick={() => onReject(order.id)}>
                  <span><XCircle size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.annulerDef")}</strong><span>{t("gc.m.clore")}</span></div>
                </button>
              </div>
            </div>
          )}

          {/* ── Attente validation client ────────────────────────────────── */}
          {ACTION === "waiting" && (
            <div className={styles.sectionCard} style={{ background:"#fffbeb", border:"1.5px solid #fde68a" }}>
              <div className={styles.sectionCardTitle}><Hourglass size={16} aria-hidden="true" /> {t("gc.m.attenteValid")}</div>
              <div className={styles.waitingInfo}>
                <div className={styles.waitingAmount}>{fmtXOF(order.transaction?.finalAmount || totalAmt)}</div>
                <div className={styles.waitingMode}>{libPay(t, order.transaction?.paymentMethod) || "—"}</div>
                <p className={styles.waitingNote}>{t("gc.m.attenteTxt1")}<br/>{t("gc.m.attenteTxt2")}</p>
              </div>
            </div>
          )}

          {/* ── Terminé / Annulé / Litige ───────────────────────────────── */}
          {/* ── Client absent ────────────────────────────────────────────── */}
          {ACTION === "client_absent" && (
            <div className={styles.sectionCard} style={{ background:"#fff5f5", border:"1.5px solid #fca5a5" }}>
              <div className={styles.sectionCardTitle} style={{ color:"#dc2626" }}><Ban size={16} aria-hidden="true" /> {t("gc.m.absentTitre")}</div>
              <p className={styles.decisionHelp} style={{ color:"#991b1b" }}>
                {t("gc.m.absentAide")}
              </p>
              <div className={styles.decisionBtns} style={{ marginBottom:12 }}>
                {order.phone && (
                  <a href={`https://wa.me/${order.phone?.replace(/[\s+-]/g,"")}?text=${encodeURIComponent(t("gc.m.waAbsent", { prenom: order.firstName||"", ref: order.reference||"" }))}`}
                    target="_blank" rel="noopener noreferrer" className={styles.btnAccept} style={{ textDecoration:"none" }}>
                    <span><MessageCircle size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.recontacterWa")}</strong><span>{t("gc.m.nouveauRdv")}</span></div>
                  </a>
                )}
                <button className={styles.btnRefuse} onClick={() => onReject(order.id)}>
                  <span><XCircle size={16} aria-hidden="true" /></span><div><strong>{t("gc.m.annulerDef")}</strong><span>{t("gc.m.clore")}</span></div>
                </button>
              </div>
              <div style={{ fontSize:".8rem", color:"#9ca3af", padding:"8px 0 0", borderTop:"1px solid #fee2e2" }}>
                <Ico e="ℹ️" /> {t("gc.m.historique")}
              </div>
            </div>
          )}

          {/* ── Commande terminée ─────────────────────────────────────────── */}
          {ACTION === "done" && (
            <div className={styles.sectionCard} style={{ background:"#f0fdf4", border:"1.5px solid #86efac" }}>
              <div className={styles.sectionCardTitle} style={{ color:"#059669" }}><Flag size={16} aria-hidden="true" /> {t("gc.m.terminee")}</div>
              {order.transaction?.finalAmount && (
                <div style={{ display:"flex", flexDirection:"column", gap:6, marginTop:8 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:".88rem" }}>
                    <span style={{ color:"#64748b" }}>{t("gc.m.montantEnc")}</span>
                    <strong>{fmtXOF(order.transaction.finalAmount)}</strong>
                  </div>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:".88rem" }}>
                    <span style={{ color:"#64748b" }}>{t("gc.m.modePaiement")}</span>
                    <strong>{libPay(t, order.transaction.paymentMethod) || order.transaction.paymentMethod || "—"}</strong>
                  </div>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:".88rem", fontWeight:800, color:"#059669", paddingTop:6, borderTop:"1px solid #d1fae5" }}>
                    <span>{t("gc.m.netRecu")}</span>
                    <strong>{fmtXOF(netAmt)}</strong>
                  </div>
                  {order.transaction.comment && (
                    <div style={{ fontSize:".8rem", color:"#64748b", marginTop:4, fontStyle:"italic" }}>
                      {t("gc.m.note", { c: order.transaction.comment })}
                    </div>
                  )}
                </div>
              )}
              {contractId && (
                <div style={{ marginTop:12 }}>
                  <Link to={`/contract/${order.id}`} target="_blank" rel="noopener noreferrer" className={styles.contractLink}>
                    <FileText size={16} aria-hidden="true" /> {t("gc.m.telContrat")}
                  </Link>
                </div>
              )}

              {/* ── Caution : à traiter une seule fois, après restitution ─────── */}
              {(subType === "location_agence" || subType === "location_domicile") && order.cautionAmount > 0 && (
                order.cautionClaim?.claimedAt ? (
                  <div style={{ marginTop:12, padding:"10px 14px", background:"#fff", border:"1.5px solid #d1fae5", borderRadius:10 }}>
                    <strong style={{ fontSize:".85rem", color:"#059669" }}><CreditCard size={16} aria-hidden="true" /> {t("gc.m.cautionTraitee")}</strong>
                    <div style={{ fontSize:".82rem", color:"#334155", marginTop:4 }}>
                      {order.cautionClaim.amountClaimed > 0
                        ? <>{t("gc.m.retenu")} <strong>{fmtXOF(order.cautionClaim.amountClaimed)}</strong> — {order.cautionClaim.reason}</>
                        : t("gc.m.restituee")}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop:12, padding:"12px 14px", background:"#fff", border:"1.5px solid #fde68a", borderRadius:10 }}>
                    <strong style={{ fontSize:".85rem", color:"#92400e" }}><CreditCard size={16} aria-hidden="true" /> {t("gc.m.cautionAtraiter", { p: fmtXOF(order.cautionAmount) })}</strong>
                    <div style={{ display:"flex", gap:14, marginTop:8, fontSize:".82rem" }}>
                      <label style={{ display:"flex", alignItems:"center", gap:4 }}>
                        <input type="radio" name={`caution-${order.id}`} checked={!cautionForm.retain} onChange={() => setCautionForm({ retain: false, amount: "", reason: "" })} />
                        {t("gc.m.restituer")}
                      </label>
                      <label style={{ display:"flex", alignItems:"center", gap:4 }}>
                        <input type="radio" name={`caution-${order.id}`} checked={cautionForm.retain} onChange={() => setCautionForm((p) => ({ ...p, retain: true }))} />
                        {t("gc.m.retenir")}
                      </label>
                    </div>
                    {cautionForm.retain && (
                      <div style={{ marginTop:8, display:"flex", flexDirection:"column", gap:6 }}>
                        <input
                          type="number" min="0" max={order.cautionAmount} placeholder={t("gc.m.montantRetenuPh", { n: order.cautionAmount })}
                          value={cautionForm.amount} onChange={(e) => setCautionForm((p) => ({ ...p, amount: e.target.value }))}
                          style={{ padding:"6px 10px", borderRadius:8, border:"1.5px solid #e2e8f0", fontSize:".82rem" }}
                        />
                        <input
                          type="text" placeholder={t("gc.m.motifRetenuPh")}
                          value={cautionForm.reason} onChange={(e) => setCautionForm((p) => ({ ...p, reason: e.target.value }))}
                          style={{ padding:"6px 10px", borderRadius:8, border:"1.5px solid #e2e8f0", fontSize:".82rem" }}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={cautionSubmitting || (cautionForm.retain && (!cautionForm.amount || !cautionForm.reason.trim()))}
                      onClick={async () => {
                        setCautionSubmitting(true);
                        await onClaimCaution(order.id, {
                          amountClaimed: cautionForm.retain ? Number(cautionForm.amount) : 0,
                          devise: order?.devise || "USD", // montant tapé dans l'unité de la caution affichée
                          reason: cautionForm.retain ? cautionForm.reason.trim() : undefined,
                        });
                        setCautionSubmitting(false);
                      }}
                      style={{ marginTop:10, padding:"7px 16px", borderRadius:8, border:"none", background:"#d97706", color:"#fff", fontWeight:700, fontSize:".82rem", cursor:"pointer" }}
                    >
                      {cautionSubmitting ? t("gc.m.traitement") : t("gc.m.validerCaution")}
                    </button>
                  </div>
                )
              )}
            </div>
          )}

          {/* ── Statuts terminaux ─────────────────────────────────────────── */}
          {ACTION === "cancelled" && (
            <div className={styles.cancelledBlock}>
              <XCircle size={16} aria-hidden="true" /> {t("gc.m.annulee")}{order.cancelReason ? ` — ${order.cancelReason}` : ""}
              {order.cancelledAt && <span style={{ display:"block", fontSize:".78rem", marginTop:4, opacity:.7 }}>{t("gc.m.le", { d: new Date(order.cancelledAt).toLocaleDateString(localeDe(lang)) })}</span>}
            </div>
          )}
          {ACTION === "disputed" && (
            <div className={styles.disputedBlock}>
              <AlertTriangle size={16} aria-hidden="true" /> {t("gc.m.litige")}
              {order.clientValidation?.disputeReason && (
                <p style={{ margin:"6px 0 0", fontSize:".82rem" }}>{t("gc.m.raison", { r: order.clientValidation.disputeReason })}</p>
              )}
              {/* Bug réel corrigé (audit) : jusqu'ici aucun moyen d'apporter des
                  éléments avant que l'admin ne tranche — simple spectateur passif. */}
              {order.partnerDisputeResponse?.respondedAt ? (
                <div style={{ marginTop:10, padding:"8px 12px", background:"#fff", border:"1px solid #fca5a5", borderRadius:8 }}>
                  <p style={{ margin:0, fontSize:".78rem", fontWeight:700, color:"#991b1b" }}>{t("gc.m.reponseEnvoyee")}</p>
                  <p style={{ margin:"4px 0 0", fontSize:".82rem" }}>{order.partnerDisputeResponse.message}</p>
                </div>
              ) : (
                <div style={{ marginTop:10 }}>
                  <textarea
                    rows={3}
                    placeholder={t("gc.m.litigePh")}
                    value={disputeMsg}
                    onChange={(e) => setDisputeMsg(e.target.value)}
                    style={{ width:"100%", boxSizing:"border-box", padding:8, borderRadius:8, border:"1.5px solid #fca5a5", fontSize:".85rem", fontFamily:"inherit", resize:"vertical" }}
                  />
                  <button
                    className={styles.btnAccept}
                    style={{ marginTop:8 }}
                    disabled={disputeSubmitting || !disputeMsg.trim()}
                    onClick={async () => {
                      setDisputeSubmitting(true);
                      const r = await onRespondToDispute(order.id, disputeMsg.trim());
                      setDisputeSubmitting(false);
                      if (r?.ok) setDisputeMsg("");
                    }}>
                    {disputeSubmitting ? t("gc.m.envoi") : t("gc.m.envoyerReponse")}
                  </button>
                </div>
              )}
              <LitigesTransaction key={order.partnerDisputeResponse?.respondedAt || "dossier"} txId={order.id} type="reservation" role="partner" ouvrable={false} />
            </div>
          )}

          {/* ── Fallback ─────────────────────────────────────────────────── */}
          {ACTION === "info" && (
            <div className={styles.sectionCard} style={{ background:"#f8fafc" }}>
              <div className={styles.sectionCardTitle}><Ico e="ℹ️" /> {t("gc.m.information")}</div>
              <p className={styles.decisionHelp}>{t("gc.m.statutActuel")} <strong>{bst.label}</strong>{t("gc.m.aucuneAction")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Formulaire de transaction réutilisable ──────────────────────────────── */
function TxForm({ form, setForm, onSubmit, onCancel, cancelLabel, submitting = false, commRate = 0.15, isVente = false, devise = "USD" }) {
  // Commande tenue dans sa devise (lot 3, 2026-12-03 : DH au Maroc) : saisie
  // directe dans cette devise, envoyée telle quelle avec `devise`. Ancienne
  // commande en USD : saisie en dirhams convertie en USD (ChampMontant), comme avant.
  const { fmt, fmtResa, symboleDe } = useCurrency();
  const { t } = useI18n();
  const enDevise = !!devise && String(devise).toUpperCase() !== "USD";
  const resa = { devise };
  const fmtTx = (m) => fmtResa(resa, m);
  const zeroDecimale = ["MAD", "XOF", "XAF", "GNF", "KES"].includes(String(devise).toUpperCase());
  const arrondiTx = (n) => zeroDecimale ? Math.round(n) : Math.round(n * 100) / 100;
  const amt    = Number(form.finalAmount) || 0;
  const comm   = arrondiTx(amt * commRate);
  const netPay = Math.max(arrondiTx(amt - comm - SERVICE_FEE), 0);
  const symbole = enDevise ? symboleDe(devise) : <SymboleDevise />;
  const Champ = ({ valeur, onChange, placeholder }) => enDevise
    ? <input type="number" inputMode="decimal" min="0" step="any" className={styles.txInput} placeholder={placeholder}
        value={valeur ?? ""} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
    : <ChampMontant className={styles.txInput} placeholder={placeholder} valeurUSD={valeur} onChangeUSD={onChange} />;
  const financing = form.financing || { type: "comptant" };
  const setFinancing = (patch) => setForm((p) => ({ ...p, financing: { ...(p.financing || {}), ...patch } }));
  return (
    <div className={styles.txForm}>
      <div className={styles.txRow}>
        <label className={styles.txLabel}>{t("gc.tx.montant", { s: symbole })}</label>
        {Champ({ placeholder: t("gc.m.ex", { v: "12000" }), valeur: form.finalAmount, onChange: (v) => setForm((p) => ({ ...p, finalAmount: v })) })}
      </div>
      <div className={styles.txRow}>
        <label className={styles.txLabel}>{t("gc.tx.mode")}</label>
        <select className={styles.txSelect} value={form.paymentMethod} onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}>
          <option value="cash">{t("gc.pay.cash")}</option>
          <option value="orange_money">{t("gc.pay.orange_money")}</option>
          <option value="wave">{t("gc.pay.wave")}</option>
          <option value="mtn">{t("gc.tx.mtn")}</option>
          <option value="moov">{t("gc.pay.moov")}</option>
          <option value="card">{t("gc.pay.card")}</option>
          <option value="virement">{t("gc.tx.virement")}</option>
        </select>
      </div>

      {isVente && (
        <>
          <div className={styles.txRow}>
            <label className={styles.txLabel}>{t("gc.tx.financement")}</label>
            <select className={styles.txSelect} value={financing.type} onChange={(e) => setFinancing({ type: e.target.value })}>
              <option value="comptant">{t("gc.tx.comptant")}</option>
              <option value="leasing">{t("gc.tx.leasing")}</option>
              <option value="credit">{t("gc.tx.credit")}</option>
            </select>
          </div>
          {financing.type !== "comptant" && (
            <>
              <p style={{ fontSize: ".78rem", color: "#64748b", margin: "-4px 0 8px" }}>
                {t("gc.tx.conditions")}
              </p>
              <div className={styles.txRow}>
                <label className={styles.txLabel}>{t("gc.tx.mensualite", { s: symbole })}</label>
                {Champ({ placeholder: t("gc.m.ex", { v: "3500" }), valeur: financing.mensualite, onChange: (v) => setFinancing({ mensualite: v }) })}
              </div>
              <div className={styles.txRow}>
                <label className={styles.txLabel}>{t("gc.tx.duree")}</label>
                <select className={styles.txSelect} value={financing.duree} onChange={(e) => setFinancing({ duree: Number(e.target.value) })}>
                  {[12, 24, 36, 48, 60].map((m) => <option key={m} value={m}>{t("gc.m.mois", { n: m })}</option>)}
                </select>
              </div>
              <div className={styles.txRow}>
                <label className={styles.txLabel}>{t("gc.tx.taux")}</label>
                <input type="number" min="0" max="30" step="0.5" className={styles.txInput}
                  value={financing.tauxInteret} onChange={(e) => setFinancing({ tauxInteret: e.target.value })} />
              </div>
            </>
          )}
        </>
      )}

      <div className={styles.txRow}>
        <label className={styles.txLabel}>{t("gc.tx.note")}</label>
        <textarea rows={2} className={styles.txTextarea} placeholder={t("gc.tx.observations")}
          value={form.comment} onChange={(e) => setForm((p) => ({ ...p, comment: e.target.value }))} />
      </div>
      {amt > 0 && (
        <div className={styles.txPreview}>
          <div className={styles.txPreviewRow}><span>{t("gc.m.montantEnc")}</span><strong>{fmtTx(amt)}</strong></div>
          <div className={styles.txPreviewRow} style={{ color: "#dc2626" }}><span>{t("gc.m.commission", { p: Math.round(commRate * 100) })}</span><strong>− {fmtTx(comm)}</strong></div>
          {SERVICE_FEE > 0 && <div className={styles.txPreviewRow} style={{ color: "#dc2626" }}><span>{t("gc.tx.fraisService")}</span><strong>− {fmt(SERVICE_FEE)}</strong></div>}
          <div className={styles.txPreviewNet}><span>{t("gc.tx.net")}</span><strong>{fmtTx(netPay)}</strong></div>
        </div>
      )}
      <div className={styles.txActions}>
        <button className={styles.btnTxSubmit} onClick={onSubmit} disabled={submitting}>
          {submitting ? t("gc.m.envoi") : t("gc.tx.valider")}
        </button>
        <button className={styles.btnTxCancel} onClick={onCancel}>{cancelLabel ?? t("gc.m.annuler")}</button>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL — VendorDashboard
   ══════════════════════════════════════════════════════════════════════════════ */
export default function VendorDashboard() {
  const { t, lang } = useI18n();
  const { user, isAuthenticated, token, updateUser } = useAuth();
  const { partnerVehicles: myVehicles, partnerBookings, bookings, updateBookingStatus, updateVehicle, loadPartnerVehicles, loadPartnerOrders } = useVehicles();
  const { success: toastSuccess, error: toastError } = useToast();
  const { on } = useSocket();
  // Cadenas des outils d'abonnement, lus avant le clic (promotions, tarifs
  // saisonniers, journal du véhicule).
  const outils = useOutils();
  const { openOrCreateChat } = useChat();
  const { COUNTRIES_CONFIG, fmt: fmtXOF, fmtResa, fmtParDevise, CURRENCIES, rateFromUSD, formatLiteral, symboleDe } = useCurrency();
  // Le partenaire voit SON prix, tel qu'il l'a saisi (65 € — pas « 704 DH »
  // converti dans la devise du visiteur) ; repli sur la devise épinglée de
  // l'annonce, puis sur la devise d'affichage (audit mobile 2026-09-16).
  const prixDuPartenaire = (v, champUSD, champSaisi) => {
    // Annonce enregistrée dans sa devise (2026-12-03) : le montant tel quel.
    if (v.prixDevise && v.prixDevise !== "USD") return formatLiteral(v[champUSD === "buyPrice" ? "priceForSale" : champUSD] ?? v[champUSD], v.prixDevise);
    if (v[champSaisi] != null && v.priceEntryCurrency) return formatLiteral(v[champSaisi], v.priceEntryCurrency);
    if (v.currency && v.currency !== "USD") return formatLiteral(v[champUSD] * rateFromUSD(v.currency), v.currency);
    return fmtXOF(v[champUSD]);
  };
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [activeTab,      setActiveTab]      = useState(searchParams.get("tab") || "dashboard");
  const barreOnglets = useRef(null);
  useOngletVisible(barreOnglets, activeTab, `.${styles.navTabActive}`);
  // Mesure d'usage des rubriques (étape 5, 2026-12-09).
  useEffect(() => { noterOuvertureEspace(token, "mon-espace", activeTab); }, [token, activeTab]);
  // Onglets selon le métier (lot B, 2026-12-10). Un lien vers un onglet qui
  // n'existe pas (ancien ?tab=leads…) ouvre le tableau de bord au lieu d'une
  // page vide ; un onglet hors métier demandé explicitement reste accessible.
  const ongletsMetier = useMemo(() => ongletsDuPartenaire(user), [user]);
  const outilsProMetier = useMemo(() => outilsProDuPartenaire(user), [user]);
  useEffect(() => {
    if (!TOUS_ONGLETS_CONNUS.has(activeTab)) setActiveTab("dashboard");
  }, [activeTab]);
  const [contactingOrder, setContactingOrder] = useState(null);
  const [invoices,       setInvoices]       = useState([]);
  const [serviceInvoices, setServiceInvoices] = useState([]);
  const [serviceInvoiceLoading, setServiceInvoiceLoading] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [transactions,   setTransactions]   = useState([]);
  const [txLoading,      setTxLoading]      = useState(false);
  // Bug réel corrigé (audit) : aucune notion de virement réellement exécuté —
  // partnerPayout restait compté indéfiniment sur les commandes "completed"
  // sans distinguer ce qui est dû de ce qui a déjà été versé (voir
  // server/utils/commissionLedger.js).
  const [payoutTotals,   setPayoutTotals]   = useState(null);
  // Totaux du registre PAR DEVISE (13/12/2026) : jamais additionnés ni convertis.
  const [registreParDevise, setRegistreParDevise] = useState({ reversement: [], creance: [] });
  const [payoutEntries,  setPayoutEntries]  = useState([]);
  // Commissions DUES par le partenaire à VIT AUTO (lignes « platform_fee » du
  // registre) — jamais additionnées aux reversements à recevoir.
  const [creanceTotals,  setCreanceTotals]  = useState(null);
  const [payoutLoading,  setPayoutLoading]  = useState(false);
  const [contracts,      setContracts]      = useState([]);
  const [contractsLoading, setContractsLoading] = useState(false);
  const [legalDocuments, setLegalDocuments] = useState([]); // LOI/Agreement — voir contractController.getPartnerContracts
  const [subscription,   setSubscription]   = useState(null);
  const [includedBoosts, setIncludedBoosts] = useState(null);
  const [commRates,      setCommRates]      = useState(null); // { location, essai, chauffeur, leasing } — depuis /api/pricing/config
  const [partnerStats,   setPartnerStats]   = useState(null); // agrégation serveur — voir loadPartnerStats
  const [analytics,      setAnalytics]      = useState(null); // tendance mensuelle, top véhicules, clientèle — voir loadAnalytics

  // ── Entités (PartnerBusiness) — un partenaire opérant plusieurs entreprises
  // filtre ses commandes/stats par entité (même principe que PartnerPMSDashboard).
  // Le sélecteur ne s'affiche que s'il y a au moins 2 entités.
  const [businesses, setBusinesses] = useState([]);
  const [filterBusinessId, setFilterBusinessId] = useState("");
  // Pastille « Mes opportunités » : demandes d'essai en attente de réponse.
  const [opportunitesEnAttente, setOpportunitesEnAttente] = useState(0);
  // « À traiter » (lot D2) : total des demandes en attente de réponse, tous types.
  const [aTraiterCount, setATraiterCount] = useState(0);
  useEffect(() => {
    if (!token) return;
    fetch("/api/sales-leads/partner?status=SENT_TO_PARTNER", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : { leads: [] })
      .then((d) => setOpportunitesEnAttente((d.leads || []).length))
      .catch(() => {});
  }, [token, activeTab]);
  useEffect(() => {
    if (!token) return;
    fetch("/api/partner/businesses", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : { businesses: [] })
      .then((d) => setBusinesses(d.businesses || []))
      .catch(() => {});
  }, [token]);

  // Bug réel corrigé (audit) : les nombreux rechargements de la liste des
  // commandes déclenchés après une action (confirmer, enregistrer une
  // transaction, répondre à un litige…), par le bouton "Actualiser", par
  // Socket.io ou par le polling de secours appelaient tous `loadPartnerOrders()`
  // SANS filtre — le filtre d'entité sélectionné dans le menu déroulant
  // redevenait silencieusement "toutes les entités" au tout premier
  // rafraîchissement suivant, alors que le menu affichait toujours l'entité
  // choisie. `filterBusinessIdRef` évite d'avoir à répercuter `filterBusinessId`
  // dans la liste de dépendances de chacun de ces handlers.
  const filterBusinessIdRef = useRef(filterBusinessId);
  useEffect(() => { filterBusinessIdRef.current = filterBusinessId; }, [filterBusinessId]);
  const refreshOrders = useCallback(
    () => loadPartnerOrders(filterBusinessIdRef.current || undefined),
    [loadPartnerOrders]
  );

  const [boostTarget,    setBoostTarget]    = useState(null);
  const [boostModal,     setBoostModal]     = useState(null); // { vehicleId, title } — véhicule en cours de sélection de palier boost

  // ── Congés bloqués par chauffeur ──────────────────────────────────────────
  const [blackoutModal, setBlackoutModal] = useState(null); // driver en cours d'édition
  const [blackoutForm,  setBlackoutForm]  = useState({ start: "", end: "", reason: "" });
  const [blackoutSaving, setBlackoutSaving] = useState(false);

  const handleAddBlackout = async () => {
    if (!blackoutModal || !token || !blackoutForm.start || !blackoutForm.end) return;
    setBlackoutSaving(true);
    try {
      const r = await fetch(`/api/drivers/${blackoutModal._id}/blackout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(blackoutForm),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(t("tbm.congeAjoute"));
        setBlackoutModal(d.driver);
        setMyDrivers((prev) => prev.map((drv) => (drv._id === d.driver._id ? d.driver : drv)));
        setBlackoutForm({ start: "", end: "", reason: "" });
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setBlackoutSaving(false);
  };

  const handleRemoveBlackout = async (blackoutId) => {
    if (!blackoutModal || !token) return;
    try {
      const r = await fetch(`/api/drivers/${blackoutModal._id}/blackout/${blackoutId}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (r.ok) {
        setBlackoutModal(d.driver);
        setMyDrivers((prev) => prev.map((drv) => (drv._id === d.driver._id ? d.driver : drv)));
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  };

  // ── Congés bloqués par activité (section OTHERS) — même principe que
  // blackoutModal/blackoutForm ci-dessus, pour Activity plutôt que Driver.
  const [activityBlackoutModal, setActivityBlackoutModal] = useState(null);
  const [activityBlackoutForm,  setActivityBlackoutForm]  = useState({ start: "", end: "", reason: "" });
  const [activityBlackoutSaving, setActivityBlackoutSaving] = useState(false);

  const handleAddActivityBlackout = async () => {
    if (!activityBlackoutModal || !token || !activityBlackoutForm.start || !activityBlackoutForm.end) return;
    setActivityBlackoutSaving(true);
    try {
      const r = await fetch(`/api/activities/${activityBlackoutModal._id}/blackout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(activityBlackoutForm),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(t("tbm.congeAjoute"));
        setActivityBlackoutModal(d.activity);
        setMyActivities((prev) => prev.map((act) => (act._id === d.activity._id ? d.activity : act)));
        setActivityBlackoutForm({ start: "", end: "", reason: "" });
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setActivityBlackoutSaving(false);
  };

  const handleRemoveActivityBlackout = async (blackoutId) => {
    if (!activityBlackoutModal || !token) return;
    try {
      const r = await fetch(`/api/activities/${activityBlackoutModal._id}/blackout/${blackoutId}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (r.ok) {
        setActivityBlackoutModal(d.activity);
        setMyActivities((prev) => prev.map((act) => (act._id === d.activity._id ? d.activity : act)));
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  };

  // ── Édition profil chauffeur ────────────────────────────────────────────
  // Bug réel corrigé (audit) : PATCH /api/drivers/:id fonctionnait déjà
  // parfaitement côté serveur (updateDriver, whitelist complète), mais aucun
  // bouton "Modifier" ni aucun appel à cette route n'existait côté frontend —
  // seule option pour corriger une faute de frappe/un tarif/une photo était
  // de supprimer le profil et le recréer (perte des avis/missionsTotal, retour
  // à "pending").
  const [driverEditModal,   setDriverEditModal]   = useState(null); // driver en cours d'édition
  const [driverEditForm,    setDriverEditForm]    = useState(null);
  const [driverEditSaving,  setDriverEditSaving]  = useState(false);
  const [driverEditCvName,  setDriverEditCvName]  = useState("");

  // Tarifs du chauffeur DANS SA DEVISE DE SAISIE (2026-11-30). Le formulaire
  // montrait et renvoyait l'USD de stockage, sans toucher au montant saisi
  // (tarifEntered…) — or c'est ce montant que le site affiche : une
  // modification de tarif restait invisible pour les clients.
  // Tarifs enregistrés dans la devise du pays (drv.prixDevise, 2026-12-03,
  // lot 3b-1) : affichés et saisis tels quels, sans conversion.
  const deviseSaisieChauffeur = (drv) => drv?.prixDevise || drv?.priceEntryCurrency || "USD";
  const enSaisie = (drv, champ) => {
    if (drv?.prixDevise) return Number(drv[champ]) > 0 ? drv[champ] : "";
    const devise = deviseSaisieChauffeur(drv);
    const saisi = drv[`${champ}Entered`];
    if (saisi != null && saisi !== "") return saisi;
    const usd = Number(drv[champ]);
    if (!(usd > 0)) return "";
    return devise === "USD" ? usd : Math.round(usd * rateFromUSD(devise));
  };

  const openDriverEdit = (drv) => {
    setDriverEditModal(drv);
    const devise = deviseSaisieChauffeur(drv);
    const ft = drv.forfaitTransfert || {};
    setDriverEditForm({
      firstName: drv.firstName || "", lastName: drv.lastName || "", phone: drv.phone || "",
      title: drv.title || "", description: drv.description || "",
      deviseSaisie: devise,
      tarif: enSaisie(drv, "tarif"), tarifDemiJournee: enSaisie(drv, "tarifDemiJournee"), tarifHeure: enSaisie(drv, "tarifHeure"),
      // `tarifMois` existait depuis le 2026-09-16 mais manquait ICI : il était
      // saisissable à la publication et plus jamais modifiable ensuite.
      tarifMois: enSaisie(drv, "tarifMois"),
      forfaitTransfert: {
        actif: !!ft.actif, libelle: ft.libelle || "", dureeHeures: ft.dureeHeures || 2,
        prix: drv.prixDevise ? (Number(ft.prix) > 0 ? ft.prix : "")
          : ft.prixEntered ?? (Number(ft.prix) > 0 ? (devise === "USD" ? ft.prix : Math.round(ft.prix * rateFromUSD(devise))) : ""),
      },
      // Outils de palier (2026-09-27) — jusqu'ici configurables seulement à la
      // publication : un partenaire ne pouvait pas ajouter une zone à un
      // profil déjà en ligne sans le republier.
      // Supplément dans la devise de saisie (`supplement`) : tel quel pour une
      // fiche déjà dans sa devise, sinon converti depuis l'ancien USD.
      zonesTarifaires: Array.isArray(drv.zonesTarifaires) ? drv.zonesTarifaires.map((z) => ({
        nom: z.nom,
        supplement: drv.prixDevise || devise === "USD" ? z.supplement : Math.round(Number(z.supplement) * rateFromUSD(devise)),
      })) : [],
      miseADisposition: {
        active: !!drv.miseADisposition?.active,
        dureeMinMois: drv.miseADisposition?.dureeMinMois ?? 3,
        dureeMaxMois: drv.miseADisposition?.dureeMaxMois ?? 12,
        paliers: Array.isArray(drv.miseADisposition?.paliers) ? drv.miseADisposition.paliers.map((x) => ({ ...x })) : [],
        conditions: drv.miseADisposition?.conditions || "",
      },
      currency: drv.currency || "",
      disponibilite: drv.disponibilite || "", zone: drv.zone || "", ville: drv.ville || "",
      experience: drv.experience ?? "",
      // Anciens profils : permisCategorie pouvait encore être une chaîne
      // ("B", "B+C") avant la migration en tableau — voir
      // server.js "driver-license-categories-array-2026-08-04" et
      // constants/licenseCategories.js. Normalisé ici en filet de sécurité
      // si jamais un profil n'a pas encore été rechargé depuis la migration.
      permisCategorie: Array.isArray(drv.permisCategorie)
        ? drv.permisCategorie
        : (typeof drv.permisCategorie === "string" && drv.permisCategorie
          ? drv.permisCategorie.toUpperCase().split(/[+/,\s]+/).filter((c) => LICENSE_CATEGORIES.includes(c))
          : ["B"]),
      vehiculePersonnel: !!drv.vehiculePersonnel, typeVehicule: drv.typeVehicule || "",
      profilePhoto: drv.profilePhoto || null, cv: drv.cv || null,
      proposeEmploi: !!drv.proposeEmploi,
      images: Array.isArray(drv.images) ? drv.images : [],
    });
    setDriverEditCvName("");
  };

  const handleDriverEditPhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const compressed = await compressImageEdit(ev.target.result, 800, 0.8);
      setDriverEditForm((p) => ({ ...p, profilePhoto: compressed }));
    };
    reader.readAsDataURL(file);
  };

  const handleDriverEditCvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.type === "application/pdf";
    const isImg = file.type.startsWith("image/");
    if (!isPdf && !isImg) { toastError(t("tbm.cvFormat")); return; }
    if (file.size > 8 * 1024 * 1024) { toastError(t("tbm.cvTaille")); return; }
    const reader = new FileReader();
    reader.onload = (ev) => { setDriverEditForm((p) => ({ ...p, cv: ev.target.result })); setDriverEditCvName(file.name); };
    reader.readAsDataURL(file);
  };

  const addDriverEditVehiclePhotos = async (files) => {
    const remaining = 6 - driverEditForm.images.length;
    if (remaining <= 0) return;
    const results = await Promise.all(Array.from(files).slice(0, remaining).map(readFileEdit));
    const valid = results.filter(Boolean);
    setDriverEditForm((p) => ({ ...p, images: [...p.images, ...valid] }));
  };

  const removeDriverEditVehiclePhoto = (idx) => {
    setDriverEditForm((p) => ({ ...p, images: p.images.filter((_, i) => i !== idx) }));
  };

  const handleSaveDriverEdit = async () => {
    if (!driverEditModal || !driverEditForm || !token) return;
    if (!driverEditForm.profilePhoto) { toastError(t("tbm.photoProfil")); return; }
    if (driverEditForm.vehiculePersonnel && driverEditForm.images.length === 0) {
      toastError(t("tbm.photoVehicule")); return;
    }
    const devise = driverEditForm.deviseSaisie || "USD";
    const ft = driverEditForm.forfaitTransfert;
    const prixTransfert = Number(ft.prix) > 0 ? Number(ft.prix) : null; // dans la devise de la fiche, tel que tapé
    if (ft.actif && (!prixTransfert || !String(ft.libelle || "").trim())) {
      toastError(t("tbm.transfertKo")); return;
    }
    const tarifs = ["tarif", "tarifDemiJournee", "tarifHeure", "tarifMois"];
    if (!tarifs.some((k) => Number(driverEditForm[k]) > 0) && !(ft.actif && prixTransfert)) {
      toastError(t("tbm.tarifRequis")); return;
    }
    setDriverEditSaving(true);
    try {
      // Chaque tarif part tel que tapé, dans la devise de la fiche
      // (`prixDevise`, zéro conversion — 2026-12-06). Un champ vidé est
      // effacé (null) au lieu d'être ignoré.
      const tarifsPatch = {};
      for (const k of tarifs) {
        const saisi = Number(driverEditForm[k]) > 0 ? Number(driverEditForm[k]) : null;
        tarifsPatch[k] = saisi;
        tarifsPatch[`${k}Entered`] = saisi;
      }
      const patch = {
        firstName: driverEditForm.firstName, lastName: driverEditForm.lastName, phone: driverEditForm.phone,
        title: driverEditForm.title, description: driverEditForm.description,
        ...tarifsPatch,
        priceEntryCurrency: devise,
        prixDevise: devise,
        forfaitTransfert: {
          actif: !!(ft.actif && prixTransfert), libelle: String(ft.libelle || "").trim() || null,
          prix: prixTransfert, prixEntered: prixTransfert, dureeHeures: Number(ft.dureeHeures) || 2,
        },
        // Suppléments de zone saisis dans la devise de la fiche : le montant
        // tapé (supplementEntered) fait foi côté serveur.
        zonesTarifaires: driverEditForm.zonesTarifaires
          .filter((z) => String(z.nom || "").trim() && z.supplement !== "" && z.supplement != null)
          .map((z) => ({ nom: String(z.nom).trim(), supplementEntered: Number(z.supplement) || 0, supplement: Number(z.supplement) || 0 })),
        miseADisposition: {
          active: driverEditForm.miseADisposition.active,
          dureeMinMois: Number(driverEditForm.miseADisposition.dureeMinMois) || 1,
          dureeMaxMois: Number(driverEditForm.miseADisposition.dureeMaxMois) || 12,
          paliers: driverEditForm.miseADisposition.paliers
            .filter((x) => x.aPartirDeMois !== "" && x.remisePourcent !== "")
            .map((x) => ({ aPartirDeMois: Number(x.aPartirDeMois), remisePourcent: Number(x.remisePourcent) })),
          conditions: String(driverEditForm.miseADisposition.conditions || "").trim() || null,
        },
        currency: driverEditForm.currency || null,
        disponibilite: driverEditForm.disponibilite, zone: driverEditForm.zone, ville: driverEditForm.ville,
        experience: Number(driverEditForm.experience) || undefined,
        permisCategorie: driverEditForm.permisCategorie,
        vehiculePersonnel: driverEditForm.vehiculePersonnel,
        typeVehicule: driverEditForm.typeVehicule,
        profilePhoto: driverEditForm.profilePhoto,
        cv: driverEditForm.cv,
        proposeEmploi: !!driverEditForm.proposeEmploi,
        images: driverEditForm.vehiculePersonnel ? driverEditForm.images : [],
      };
      const r = await fetch(`/api/drivers/${driverEditModal._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(t("tbm.profilMaj"));
        setMyDrivers((prev) => prev.map((drv) => (drv._id === d.driver._id ? d.driver : drv)));
        setDriverEditModal(null);
        setDriverEditForm(null);
      } else toastError(d.message || t("tbm.majKo"));
    } catch { toastError(t("tbm.reseau")); }
    setDriverEditSaving(false);
  };

  // ── Édition d'une annonce activité (Quad, Surf, Montgolfière...) ─────────
  // Bug réel corrigé (audit) : contrairement aux véhicules/chauffeurs, un
  // partenaire n'avait AUCUN moyen de corriger une annonce activité déjà
  // publiée (prix, description, photos...) — seuls Pause/Congés/Supprimer
  // existaient, obligeant à supprimer puis republier pour la moindre
  // correction (perte du statut "approuvé", à revalider par un admin).
  const [activityEditModal,  setActivityEditModal]  = useState(null); // activité en cours d'édition
  const [activityEditForm,   setActivityEditForm]   = useState(null);
  const [activityEditSaving, setActivityEditSaving] = useState(false);
  const [activityEditPriceEntry,       setActivityEditPriceEntry]       = useState("");
  const [activityEditPriceCurrency,    setActivityEditPriceCurrency]    = useState("USD");
  const [activityEditEssaiPriceEntry,  setActivityEditEssaiPriceEntry]  = useState("");

  const openActivityEdit = (act) => {
    setActivityEditModal(act);
    setActivityEditForm({
      activityType: act.activityType || "QUAD",
      title: act.title || "", description: act.description || "",
      ville: act.ville || "", adresse: act.adresse || "",
      priceUnit: act.priceUnit || "per_person",
      durationMinutes: act.durationMinutes ?? 60,
      capacity: act.capacity ?? 1,
      essaiDisponible: !!act.essaiDisponible,
      essaiDurationMinutes: act.essaiDurationMinutes ?? 30,
      // Météo : valeur explicite de l'annonce, sinon celle déduite du type
      // (voir isWeatherDependent) — le partenaire voit l'état réel et le fixe.
      weatherDependent: isWeatherDependent(act),
      images: Array.isArray(act.images) ? act.images : [],
      thumbnail: act.thumbnail || null,
      // Paliers de groupe (2026-09-27) — jusqu'ici configurables seulement à
      // la publication. Montants dans la devise de saisie (ci-dessous).
      tarifsGroupe: Array.isArray(act.tarifsGroupe) ? act.tarifsGroupe.map((x) => ({
        ...x,
        prixParPersonne: act.prixDevise ? x.prixParPersonne : montantDeSaisie({ usd: x.prixParPersonne, devise: deviseDeSaisie({ deviseSaisie: act.priceEntryCurrency, deviseAnnonce: act.currency, pays: act.country, COUNTRIES_CONFIG }), rateFromUSD }),
      })) : [],
    });
    // Tarifs enregistrés dans la devise du pays (act.prixDevise, 2026-12-03,
    // lot 3b-1) : affichés et saisis tels quels, sans conversion.
    const entryCurrency = act.prixDevise || deviseDeSaisie({ deviseSaisie: act.priceEntryCurrency, deviseAnnonce: act.currency, pays: act.country, COUNTRIES_CONFIG });
    setActivityEditPriceCurrency(entryCurrency);
    setActivityEditPriceEntry(act.prixDevise ? String(act.price ?? "") : montantDeSaisie({ saisi: act.priceEntered, usd: act.price, deviseSaisie: act.priceEntryCurrency, devise: entryCurrency, rateFromUSD }));
    setActivityEditEssaiPriceEntry(act.essaiPrice != null
      ? (act.prixDevise ? String(act.essaiPrice) : montantDeSaisie({ usd: act.essaiPrice, devise: entryCurrency, rateFromUSD }))
      : "");
  };

  const addActivityEditPhotos = async (files) => {
    const remaining = 8 - activityEditForm.images.length;
    if (remaining <= 0) return;
    const results = await Promise.all(Array.from(files).slice(0, remaining).map(readFileEdit));
    const valid = results.filter(Boolean);
    setActivityEditForm((p) => ({ ...p, images: [...p.images, ...valid], thumbnail: p.thumbnail || valid[0] || null }));
  };

  const removeActivityEditPhoto = (idx) => {
    setActivityEditForm((p) => {
      const images = p.images.filter((_, i) => i !== idx);
      return { ...p, images, thumbnail: p.thumbnail === p.images[idx] ? (images[0] || null) : p.thumbnail };
    });
  };

  const handleSaveActivityEdit = async () => {
    if (!activityEditModal || !activityEditForm || !token) return;
    if (activityEditForm.images.length === 0) { toastError(t("tbm.photoRequise")); return; }
    const priceNum = Number(activityEditPriceEntry);
    if (!(priceNum > 0)) { toastError(t("tbm.prixInvalide")); return; }
    const essaiNum = activityEditEssaiPriceEntry !== "" ? Number(activityEditEssaiPriceEntry) : null;

    setActivityEditSaving(true);
    try {
      const patch = {
        activityType: activityEditForm.activityType,
        title: activityEditForm.title, description: activityEditForm.description,
        ville: activityEditForm.ville, adresse: activityEditForm.adresse,
        // Prix tel que tapé, dans la devise de saisie (`prixDevise` plus bas).
        price: priceNum, priceUnit: activityEditForm.priceUnit,
        currency: activityEditPriceCurrency !== "USD" ? activityEditPriceCurrency : null,
        priceEntered: priceNum, priceEntryCurrency: activityEditPriceCurrency,
        durationMinutes: Number(activityEditForm.durationMinutes) || 60,
        capacity: Number(activityEditForm.capacity) || 1,
        essaiDisponible: activityEditForm.essaiDisponible,
        weatherDependent: !!activityEditForm.weatherDependent,
        essaiDurationMinutes: Number(activityEditForm.essaiDurationMinutes) || 30,
        // Prix d'essai et paliers de groupe dans la devise de saisie
        // (`prixDevise`) ; le prix principal suit son montant tapé.
        prixDevise: activityEditPriceCurrency,
        essaiPrice: activityEditForm.essaiDisponible && Number.isFinite(essaiNum) ? essaiNum : null,
        images: activityEditForm.images,
        thumbnail: activityEditForm.thumbnail,
        // Un forfait par sortie ne se dégresse pas au nombre de participants :
        // le serveur les ignorerait, autant ne pas les envoyer.
        tarifsGroupe: activityEditForm.priceUnit === "per_person"
          ? activityEditForm.tarifsGroupe
              .filter((x) => x.aPartirDe !== "" && x.prixParPersonne !== "")
              .map((x) => ({ aPartirDe: Number(x.aPartirDe), prixParPersonne: Number(x.prixParPersonne) }))
          : [],
      };
      const r = await fetch(`/api/activities/${activityEditModal._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(t("tbm.activiteMaj"));
        setMyActivities((prev) => prev.map((a) => (a._id === d.activity._id ? d.activity : a)));
        setActivityEditModal(null);
        setActivityEditForm(null);
      } else toastError(d.message || t("tbm.majKo"));
    } catch { toastError(t("tbm.reseau")); }
    setActivityEditSaving(false);
  };

  const [boostTier,      setBoostTier]      = useState("30d");
  const [boostPromoCode, setBoostPromoCode] = useState("");
  const [boostPricing,   setBoostPricing]   = useState(null); // { "24h": { montant, devise }, ... } — devise du pays du partenaire, depuis /api/subscriptions/me
  const [orderFilter,    setOrderFilter]    = useState("all");
  const [statusFilter,   setStatusFilter]   = useState("all");
  // Suppression par sélection (annonces véhicules ET profils chauffeur) —
  // Set d'IDs cochés, vidé après chaque suppression réussie ou changement de filtre.
  const [selectedVehicleIds, setSelectedVehicleIds] = useState(new Set());
  const [selectedDriverIds,  setSelectedDriverIds]  = useState(new Set());
  const [bulkDeleting,       setBulkDeleting]        = useState(false);
  const [searchQuery,    setSearchQuery]    = useState("");
  const [rejectModal,    setRejectModal]    = useState(null);
  const [rejectNote,     setRejectNote]     = useState("");
  const [rejectReasonCode, setRejectReasonCode] = useState("");
  const [promoModal,     setPromoModal]     = useState(null); // véhicule en cours d'édition promo
  // Plusieurs règles simultanées possibles (ex. "-15% dès 3 jours" ET "-25%
  // dès 7 jours" ET "-10000 dès 2 jours pour un règlement comptant") — voir
  // Vehicle.promotions et server/utils/promotion.js.
  const [promoRules,     setPromoRules]     = useState([]);
  const [promoSaving,    setPromoSaving]    = useState(false);
  const emptyPromoRule = () => ({ type: "percent", value: 15, minDays: 1, label: "", active: true, startDate: "", endDate: "" });

  // ── Tarification saisonnière (Vehicle.seasonalRates) ──────────────────────
  // Périodes récurrentes chaque année (mois/jour, sans année — ex. "haute
  // saison" du 15/06 au 05/09) où un prix/jour de REMPLACEMENT s'applique
  // (contrairement aux promotions ci-dessus, toujours une remise). Une seule
  // devise de saisie pour tout le véhicule (cohérent avec le prix de base :
  // un partenaire n'a aucune raison de mélanger les devises entre saisons).
  // ── Auto-acceptation des clients fiables (User.autoAcceptTrustedClients) ──
  const [autoAccept, setAutoAccept] = useState({
    enabled:    user?.autoAcceptTrustedClients?.enabled    ?? false,
    minRating:  user?.autoAcceptTrustedClients?.minRating  ?? 4,
    minReviews: user?.autoAcceptTrustedClients?.minReviews ?? 2,
  });
  const [autoAcceptSaving, setAutoAcceptSaving] = useState(false);
  const saveAutoAccept = async (next) => {
    setAutoAccept(next);
    setAutoAcceptSaving(true);
    try {
      const res = await fetch("/api/users/me", {
        method:  "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ autoAcceptTrustedClients: next }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.user) { updateUser(data.user); toastSuccess(t("tbm.reglageMaj")); }
      else toastError(data?.message || t("tbm.reglageKo"));
    } catch { toastError(t("tbm.reseau")); }
    finally { setAutoAcceptSaving(false); }
  };

  const [seasonalModal,   setSeasonalModal]   = useState(null); // véhicule en cours d'édition
  const [seasonalRules,   setSeasonalRules]   = useState([]);
  const [seasonalCurrency, setSeasonalCurrency] = useState("USD");
  const [seasonalSaving,  setSeasonalSaving]  = useState(false);
  const emptySeasonalRule = () => ({ label: "Haute saison", startMonth: 6, startDay: 15, endMonth: 9, endDay: 5, price: "", active: true });

  // ── Journal d'entretien/incident/dommage par véhicule ─────────────────────
  const [maintenanceModal,       setMaintenanceModal]       = useState(null); // véhicule en cours de consultation
  const [maintenanceLogs,        setMaintenanceLogs]        = useState([]);
  const [maintenanceLoading,     setMaintenanceLoading]     = useState(false);
  const [maintenanceForm,        setMaintenanceForm]        = useState({ type: "entretien", description: "", cost: "", kilometrage: "" });
  const [maintenanceSubmitting,  setMaintenanceSubmitting]  = useState(false);

  const [editModal,  setEditModal]  = useState(null); // véhicule en cours d'édition
  const [editForm,   setEditForm]   = useState(null);
  // Devise de saisie du prix en édition : tous les montants du formulaire
  // (prix, caution, leasing, crédit) sont dans cette devise et partent avec
  // `prixDevise` (zéro conversion, 2026-12-06).
  const [editPriceCurrency, setEditPriceCurrency] = useState("USD");
  const [editPriceEntryPerDay, setEditPriceEntryPerDay] = useState("");
  const [editPriceEntryForSale, setEditPriceEntryForSale] = useState("");
  // Bug réel corrigé (audit) : la caution était étiquetée "USD" mais n'avait
  // aucune conversion (contrairement au prix) — voir VendorSubmit.jsx pour le
  // même correctif à la création.
  const [editCautionEntry, setEditCautionEntry] = useState("");
  const [editMonthEntry,   setEditMonthEntry]   = useState(""); // tarif mensuel facultatif (2026-09-16)
  const [editWeekEntry,    setEditWeekEntry]    = useState(""); // tarif semaine facultatif (2026-09-17)
  const [editSaving, setEditSaving] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [editPhotos, setEditPhotos] = useState([]); // [{ id, preview }] — photos actuelles + nouvelles
  // Conversion en annonce Import/Export — prix/devise/destinations n'existent
  // pas sur Vehicle, demandés séparément avant l'appel à convert-to-export.
  const [exportMode, setExportMode] = useState(false);
  const [exportForm, setExportForm] = useState({ price: "", currency: "XOF", availableIn: [], sourceCity: "" });
  const [exportAvailText, setExportAvailText] = useState("");
  const [exportSaving, setExportSaving] = useState(false);
  const [gererModalId,   setGererModalId]   = useState(null);
  const [orderDetail,    setOrderDetail]    = useState(null);
  const [detailLoading,  setDetailLoading]  = useState(false);
  const [detailError,    setDetailError]    = useState(null);
  const [myDrivers,      setMyDrivers]      = useState([]);
  const [driverLoading,  setDriverLoading]  = useState(false);
  // Lien direct « Mon compte → Mes publications → Modifier ma fiche chauffeur »
  // (/vendor/dashboard?tab=annonces#mes-chauffeurs) : amène sur la section
  // une fois les fiches chargées (2026-12-25).
  useEffect(() => {
    if (activeTab !== "annonces" || driverLoading || window.location.hash !== "#mes-chauffeurs") return;
    const minuterie = setTimeout(() => document.getElementById("mes-chauffeurs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    return () => clearTimeout(minuterie);
  }, [activeTab, driverLoading, myDrivers.length]);
  // Activités (section OTHERS — Quad, Surf, Montgolfière, Jetski, Jet privé,
  // Bateau...) — même principe que myDrivers/driverLoading ci-dessus.
  const [myActivities,      setMyActivities]      = useState([]);
  const [activityLoading,   setActivityLoading]   = useState(false);
  // Pièces détachées (secteur « pièces », 2026-09-14) — voir SparePart.js
  const [myParts,           setMyParts]           = useState([]);
  const [partLoading,       setPartLoading]       = useState(false);
  const [partEditModal,     setPartEditModal]     = useState(null);
  const [partEditForm,      setPartEditForm]      = useState(null);
  const [partEditSaving,    setPartEditSaving]    = useState(false);
  const [partImportBusy,    setPartImportBusy]    = useState(false);
  const [partImportResult,  setPartImportResult]  = useState(null); // { crees, erreurs[], lignes }
  // Import d'activités par fichier (lot I2, 31/12/2026) : { creees, lignes, aCompleter[] }
  const [actImportBusy,     setActImportBusy]     = useState(false);
  const [drvImportBusy,     setDrvImportBusy]     = useState(false);
  const [drvImportResult,   setDrvImportResult]   = useState(null); // { lignes, creees, publiees, aCompleter[] }
  const [actImportResult,   setActImportResult]   = useState(null);
  const [employmentRequests, setEmploymentRequests] = useState([]);
  const [employmentLoading,  setEmploymentLoading]  = useState(false);
  const [employmentDeclining, setEmploymentDeclining] = useState(null); // id en cours de refus
  const [refreshing,     setRefreshing]     = useState(false);

  // ── Réservations personnelles (en tant que client) ─────────────────────────
  const [myPersonalBookings,  setMyPersonalBookings]  = useState([]);
  const [personalLoading,     setPersonalLoading]     = useState(false);
  const [personalValidating,  setPersonalValidating]  = useState(null);
  const [personalDispute,     setPersonalDispute]     = useState(null);
  const [personalDisputeText, setPersonalDisputeText] = useState("");

  // Taux EXACTS de ce partenaire (26/12/2026), calculés par le serveur comme
  // ceux facturés : grille gratuite, Fondateur, abonné… Le calcul local ne
  // connaissait que standard/premium — un nouveau partenaire gratuit voyait
  // un « net prévu » à 10 % au lieu de 15 %.
  const [tauxPartenaire, setTauxPartenaire] = useState(null);
  useEffect(() => {
    if (!isAuthenticated || !token) return;
    fetch("/api/subscriptions/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      // Le quota est CALCULÉ par le serveur : l'interface l'affiche, elle ne le
      // recompte jamais — deux calculs finiraient par diverger, et c'est le
      // partenaire qui verrait un chiffre faux avant de cliquer.
      .then((d) => { setSubscription(d.subscription); setBoostPricing(d.pricing?.boosts || null); setIncludedBoosts(d.includedBoosts || null); setTauxPartenaire(d.commissions?.actuelle || null); })
      .catch(() => {});
  }, [isAuthenticated, token]);

  // Taux de commission courants (standard ou premium selon l'abonnement actif) —
  // remplace DEFAULT_COMM_RATE dès que la config admin est chargée, pour ne
  // jamais afficher une prévision de commission périmée.
  // Ouverture des paiements : décidée par le serveur (PAYMENTS_ENABLED) et lue
  // dans la même config. Repli fermé tant que la réponse n'est pas arrivée.
  const [paymentsOpen, setPaymentsOpen] = useState(PAYMENTS_ENABLED_FALLBACK);
  useEffect(() => {
    fetch("/api/pricing/config")
      .then((r) => r.json())
      .then((d) => { setCommRates(d.commissions); setPaymentsOpen(d.paymentsEnabled ?? PAYMENTS_ENABLED_FALLBACK); })
      .catch(() => {});
  }, []);

  const isPremiumPartner = !!(subscription?.plan && subscription.plan !== "free" && subscription?.planDetails?.isActive);
  // PricingConfig utilise la clé "vente" (pricingEngine.BOOKING_TYPE_TO_PRICING_TYPE),
  // la réservation utilise "essai" — on remappe pour indexer par booking.type.
  const activeCommRates = useMemo(() => {
    if (tauxPartenaire) {
      const tauxConnus = Object.fromEntries(Object.entries(tauxPartenaire).filter(([, v]) => typeof v === "number"));
      if (Object.keys(tauxConnus).length) return { ...DEFAULT_COMM_RATE, ...tauxConnus };
    }
    const tier = commRates && (isPremiumPartner ? commRates.premium : commRates.standard);
    if (!tier) return DEFAULT_COMM_RATE;
    return { location: tier.location, essai: tier.vente, chauffeur: tier.chauffeur, leasing: tier.leasing };
  }, [commRates, isPremiumPartner, tauxPartenaire]);

  const myVehicleIds = useMemo(() => new Set(myVehicles.map((v) => String(v.id || v._id))), [myVehicles]);

  const localOrders = useMemo(
    () => bookings.filter((b) => myVehicleIds.has(String(b.vehicleId))),
    [bookings, myVehicleIds]
  );

  // ── Fetch des réservations perso (client) ─────────────────────────────────
  const fetchPersonalBookings = useCallback(async () => {
    if (!token) return;
    setPersonalLoading(true);
    try {
      const res = await fetch("/api/bookings/mine", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const { bookings: raw } = await res.json();
      if (Array.isArray(raw)) {
        setMyPersonalBookings(raw.map(avecStatutAffiche).map((b) => {
          const veh = b.vehicle;
          const drv = b.driver;
          return {
            id:          b._id?.toString(),
            _id:         b._id?.toString(),
            status:      b.status || "pending",
            type:        b.type,
            reference:   b.reference,
            vehicleName: veh
              ? [veh.title, veh.marque, veh.modele].filter(Boolean).join(" ")
              : (drv ? `${drv.firstName || ""} ${drv.lastName || ""}`.trim() : "Véhicule"),
            startDate:   b.location?.startDate,
            endDate:     b.location?.endDate,
            days:        b.location?.days,
            montantTotal: b.montantTotal,
            transaction: b.transaction,
            clientValidation: b.clientValidation,
            createdAt:   b.createdAt,
            isPaid:      b.isPaid,
            devise:      b.devise || "USD",
            partnerName: veh?.contactNom || (drv ? `${drv.firstName} ${drv.lastName}` : null),
          };
        }));
      }
    } catch { /* ignore */ }
    finally { setPersonalLoading(false); }
  }, [token]);

  // Valider ou contester une transaction (en tant que client)
  const handlePersonalValidate = useCallback(async (bookingId, action, reason) => {
    if (!token || !bookingId) return;
    setPersonalValidating(bookingId);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/validate`, {
        method:  "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ action, disputeReason: reason }),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(action === "validate" ? t("tbm.txValidee") : t("tbm.litigeEnr"));
        setPersonalDispute(null);
        setPersonalDisputeText("");
        await fetchPersonalBookings();
      } else {
        toastError(d.message || t("tbm.validationKo"));
      }
    } catch { toastError(t("tbm.reseau")); }
    finally { setPersonalValidating(null); }
  }, [token, fetchPersonalBookings, toastSuccess, toastError, t]);

  // Charger au montage et quand l'onglet "reservations" est actif
  useEffect(() => {
    if (activeTab === "reservations") fetchPersonalBookings();
  }, [activeTab, fetchPersonalBookings]);

  // Le partenaire ne doit voir QUE des réservations réellement enregistrées côté
  // serveur. Les commandes locales optimistes (VehicleContext.addBooking, id
  // numérique Date.now()) ne se fusionnent jamais avec leur équivalent backend
  // (_id Mongo) : elles restaient donc comme lignes fantômes, sur lesquelles
  // "Message au client" partait avec un id numérique (500 côté chat) et "Gérer"
  // appelait /api/bookings/<numérique>/detail → 404, d'où des documents client
  // jamais affichés. Filtre : id ObjectId Mongo (24 hex) uniquement.
  const allOrders = useMemo(() => {
    const isServerId = (id) => /^[a-f\d]{24}$/i.test(String(id ?? ""));
    const map = new Map();
    localOrders.forEach((b) => { if (isServerId(b.id)) map.set(String(b.id), b); });
    partnerBookings.forEach((b) => { if (isServerId(b.id)) map.set(String(b.id), { ...map.get(String(b.id)), ...b }); });
    return Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [localOrders, partnerBookings]);

  const gererModal = useMemo(
    () => (gererModalId != null ? allOrders.find((o) => String(o.id) === String(gererModalId)) ?? null : null),
    [gererModalId, allOrders]
  );

  const filteredOrders = useMemo(() => {
    let list = allOrders;
    if (orderFilter !== "all") {
      const map = {
        new:       ["À confirmer", "pending"],
        active:    ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "client_absent"],
        validate:  ["waiting_client_validation"],
        done:      ["completed"],
        cancelled: ["cancelled", "disputed", "transaction_not_concluded"],
      };
      list = list.filter((b) => (map[orderFilter] || []).includes(b.status));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((b) => (
        (b.reference || "").toLowerCase().includes(q) ||
        (b.firstName || "").toLowerCase().includes(q) ||
        (b.lastName  || "").toLowerCase().includes(q) ||
        (b.vehicleName || "").toLowerCase().includes(q) ||
        (b.clientInfo?.firstName || "").toLowerCase().includes(q)
      ));
    }
    return list;
  }, [allOrders, orderFilter, searchQuery]);

  const filteredVehicles = useMemo(
    () => statusFilter === "all" ? myVehicles : myVehicles.filter((v) => (v.status || "pending") === statusFilter),
    [myVehicles, statusFilter]
  );

  // Statistiques réelles — revenu/commission/reversement viennent de
  // l'agrégation serveur (partnerStats, getPartnerStats) dès qu'elle a
  // répondu ; repli sur un calcul client approximatif (taux de commission
  // encore en dur ici en dernier recours) tant qu'elle n'a pas chargé.
  const stats = useMemo(() => {
    const completed  = allOrders.filter((b) => b.status === "completed");
    const pending    = allOrders.filter((b) => ["À confirmer","pending"].includes(b.status));
    const active     = allOrders.filter((b) => ["confirmed","preparing","ready","in_progress","client_arrived","client_absent"].includes(b.status));
    const waiting    = allOrders.filter((b) => b.status === "waiting_client_validation");

    // Zéro conversion (lot 3b-2) : revenus dans la devise PRINCIPALE des
    // commandes (celle du serveur, sinon la plus fréquente), jamais un total
    // mélangé ; les autres devises restent dans partnerStats.parDevise.
    // `montants` : une ligne par devise (principale d'abord), affichées côte à
    // côte — un partenaire payé en DH et en € voit ses deux montants.
    let revenue, netRevenue, devise, montants;
    if (partnerStats) {
      revenue    = partnerStats.totalRevenue;
      netRevenue = partnerStats.totalPayout;
      devise     = partnerStats.devise || "USD";
      const autres = (partnerStats.parDevise || []).filter((x) => x.devise !== devise)
        .map((x) => ({ devise: x.devise, revenue: x.revenue || 0, net: x.payout || 0 }));
      montants = [{ devise, revenue: revenue || 0, net: netRevenue || 0 }, ...autres];
    } else {
      const comptes = {};
      for (const b of completed) comptes[b.devise || "USD"] = (comptes[b.devise || "USD"] || 0) + 1;
      const ordre = Object.entries(comptes).sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).map(([d]) => d);
      devise = ordre[0] || "USD";
      montants = (ordre.length ? ordre : ["USD"]).map((d) => {
        const memes = completed.filter((b) => (b.devise || "USD") === d);
        const brut = memes.reduce((s, b) => s + (b.transaction?.finalAmount || b.montantTotal || 0), 0);
        const commission = memes.reduce((s, b) => s + (b.commissionAmount || Math.round((b.montantTotal || 0) * 0.15)), 0);
        return { devise: d, revenue: brut, net: Math.max(brut - commission - memes.length * SERVICE_FEE, 0) };
      });
      revenue    = montants[0].revenue;
      netRevenue = montants[0].net;
    }

    return { totalVehicles: myVehicles.length, approved: myVehicles.filter((v) => v.status === "approved").length, totalOrders: allOrders.length, pending: pending.length, active: active.length, waiting: waiting.length, completed: completed.length, revenue, netRevenue, devise, montants };
  }, [allOrders, myVehicles, partnerStats]);
  // Un montant par devise, principale en tête, jamais additionnés ni convertis.
  const fmtMontants = (cle) => stats.montants.map((x) => fmtResa({ devise: x.devise }, cle(x))).join(" · ");

  // Un particulier vendant 1-2 véhicules personnels n'a aucun usage des outils
  // multi-entités (Mes entreprises) ni de l'import de flotte en masse — ces
  // sections lui étaient pourtant montrées comme à n'importe quel partenaire
  // professionnel, sans distinction. Manque réel trouvé en audit.
  // `user?.` et non `user.` : c'est le SEUL accès non gardé du composant, et il
  // suffit à le faire tomber. `user` repasse à null dès qu'une session se
  // termine — déconnexion volontaire, ou rafraîchissement de jeton refusé,
  // devenu bien plus fréquent depuis que le jeton d'accès vit une heure au lieu
  // de sept jours. Le partenaire voyait alors « Une erreur s'est produite » sur
  // son tableau de bord au lieu d'être redirigé proprement vers la connexion.
  // Trouvé par les tests de rendu (probe/screens.member).
  const isIndividualSeller = user?.sellerType === "particulier" && !user?.isFounder;


  /* ── Actions ─────────────────────────────────────────────────────────────── */
  const handleBoost = async (vehicleId, tier = "30d", promoCode = "") => {
    if (!token) { navigate("/login?returnTo=/vendor/dashboard"); return; }
    setBoostTarget(vehicleId);
    try {
      const r = await fetch("/api/subscriptions/boost", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ vehicleId, tier, promoCode: promoCode.trim() || undefined }),
      });
      const d = await r.json();
      if (r.ok) { toastSuccess(d.message || t("tbm.boostEnvoye")); setBoostModal(null); setBoostPromoCode(""); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    finally { setBoostTarget(null); }
  };

  const BOOST_TIER_LABELS = { "24h": "24 heures", "7d": "7 jours", "30d": "30 jours", international: "Internationale" };

  const handleOpenPromo = (vehicle) => {
    const existing = Array.isArray(vehicle.promotions) ? vehicle.promotions : [];
    setPromoRules(existing.map((r) => ({
      type:      r.type === "fixed" ? "fixed" : "percent",
      value:     r.value ?? 15,
      minDays:   r.minDays || 1,
      label:     r.label || "",
      active:    r.active !== false,
      startDate: r.startDate ? new Date(r.startDate).toISOString().split("T")[0] : "",
      endDate:   r.endDate   ? new Date(r.endDate).toISOString().split("T")[0]   : "",
    })));
    setPromoModal(vehicle);
  };

  const addPromoRule    = () => setPromoRules((rules) => [...rules, emptyPromoRule()]);
  const removePromoRule = (i) => setPromoRules((rules) => rules.filter((_, idx) => idx !== i));
  const updatePromoRule = (i, patch) => setPromoRules((rules) => rules.map((r, idx) => idx === i ? { ...r, ...patch } : r));

  const handleOpenSeasonal = (vehicle) => {
    // Annonce dans sa devise (`prixDevise`) : saisons ouvertes telles quelles.
    // Annonce d'avant le 2026-12-03 (USD) : ramenées dans la devise de saisie.
    const native = !!vehicle.prixDevise;
    const existing = Array.isArray(vehicle.seasonalRates) ? vehicle.seasonalRates : [];
    const devise = native
      ? deviseDesPrix(vehicle)
      : deviseDeSaisie({ deviseSaisie: existing[0]?.priceEntryCurrency || vehicle.priceEntryCurrency, deviseAnnonce: vehicle.currency, pays: vehicle.country, COUNTRIES_CONFIG });
    setSeasonalCurrency(devise);
    setSeasonalRules(existing.map((r) => ({
      label: r.label || "",
      startMonth: r.startMonth || 6, startDay: r.startDay || 15,
      endMonth:   r.endMonth   || 9, endDay:   r.endDay   || 5,
      price:  native
        ? (Number(r.pricePerDay) > 0 ? String(r.pricePerDay) : "")
        : montantDeSaisie({ saisi: r.pricePerDayEntered, usd: r.pricePerDay, deviseSaisie: r.priceEntryCurrency, devise, rateFromUSD }),
      active: r.active !== false,
    })));
    setSeasonalModal(vehicle);
  };

  const addSeasonalRule    = () => setSeasonalRules((rules) => [...rules, emptySeasonalRule()]);
  const removeSeasonalRule = (i) => setSeasonalRules((rules) => rules.filter((_, idx) => idx !== i));
  const updateSeasonalRule = (i, patch) => setSeasonalRules((rules) => rules.map((r, idx) => idx === i ? { ...r, ...patch } : r));

  const handleSaveSeasonal = async () => {
    if (!seasonalModal || !token) return;
    const vid = seasonalModal.id || seasonalModal._id;
    setSeasonalSaving(true);
    try {
      const rules = seasonalRules.map((r) => {
        // Tel que tapé, dans la devise de saisie (`prixDevise` ci-dessous).
        const entered = Number(r.price) || 0;
        return {
          label: r.label,
          startMonth: Number(r.startMonth), startDay: Number(r.startDay),
          endMonth: Number(r.endMonth), endDay: Number(r.endDay),
          pricePerDay: entered,
          pricePerDayEntered: entered,
          priceEntryCurrency: seasonalCurrency,
          active: r.active,
        };
      });
      const r = await fetch(`/api/vehicles/${vid}/seasonal-rates`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rules, prixDevise: seasonalCurrency }),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(rules.length > 0 ? t("tbm.saisonOk") : t("tbm.saisonSuppr"));
        setSeasonalModal(null);
        loadPartnerVehicles();
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    finally { setSeasonalSaving(false); }
  };

  const handleSavePromo = async () => {
    if (!promoModal || !token) return;
    const vid = promoModal.id || promoModal._id;
    setPromoSaving(true);
    try {
      const r = await fetch(`/api/vehicles/${vid}/promotion`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // Remise fixe saisie dans la devise de l'annonce (2026-12-03).
        body: JSON.stringify({ rules: promoRules, prixDevise: deviseDesPrix(promoModal) }),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(promoRules.length > 0 ? t("tbm.promoOk") : t("tbm.promoSuppr"));
        setPromoModal(null);
        loadPartnerVehicles();
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    finally { setPromoSaving(false); }
  };

  const handleOpenMaintenance = async (vehicle) => {
    setMaintenanceModal(vehicle);
    setMaintenanceForm({ type: "entretien", description: "", cost: "", kilometrage: "" });
    setMaintenanceLoading(true);
    try {
      const vidVal = vehicle.id || vehicle._id;
      const r = await fetch(`/api/vehicles/${vidVal}/maintenance`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json();
      setMaintenanceLogs(r.ok ? (d.logs || []) : []);
    } catch { setMaintenanceLogs([]); }
    setMaintenanceLoading(false);
  };

  const handleAddMaintenanceLog = async () => {
    if (!maintenanceModal || !token || !maintenanceForm.description.trim()) return;
    const vidVal = maintenanceModal.id || maintenanceModal._id;
    setMaintenanceSubmitting(true);
    try {
      const r = await fetch(`/api/vehicles/${vidVal}/maintenance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(maintenanceForm),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccess(t("tbm.journalAjout"));
        setMaintenanceLogs((prev) => [d.log, ...prev]);
        setMaintenanceForm({ type: "entretien", description: "", cost: "", kilometrage: "" });
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setMaintenanceSubmitting(false);
  };

  const handleDeleteMaintenanceLog = async (logId) => {
    if (!token) return;
    const vidVal = maintenanceModal.id || maintenanceModal._id;
    try {
      const r = await fetch(`/api/vehicles/${vidVal}/maintenance/${logId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setMaintenanceLogs((prev) => prev.filter((l) => l._id !== logId));
      else toastError(t("tbm.supprKo"));
    } catch { toastError(t("tbm.reseau")); }
  };

  // Le bouton "Modifier" pointait auparavant vers /vendor?edit=<id>, une route
  // jamais lue par VendorSubmit.jsx (aucune donnée n'était jamais préremplie ni
  // sauvegardée) — un lien mort depuis toujours. Édition complète désormais :
  // tous les champs de l'annonce (y compris photos, type location/vente, pays)
  // via le PATCH déjà fonctionnel côté serveur (vehicleController.updateVehicle).
  // getMyVehicles (liste) ne renvoie plus qu'une seule image par véhicule
  // (optimisation payload liste — voir vehicleScoring.limitVehicleImages) : il
  // faut recharger le véhicule en entier (getVehicleById, jamais tronqué) pour
  // éditer la galerie complète.
  const MAX_PHOTOS_EDIT = 6;
  // Bug réel corrigé (audit) : appelée aussi sur `images[0]` déjà existant
  // (URL externe — ImageKit ou autre), pas seulement un nouvel upload en data
  // URI. Sans `crossOrigin` ni try/catch, un canvas "tainted" (hôte sans CORS)
  // fait lever toDataURL() une SecurityError SYNCHRONE dans img.onload, jamais
  // catchée — la Promise (resolve-only) ne se réglait alors JAMAIS : le
  // formulaire d'édition restait bloqué sur "Enregistrement…" indéfiniment.

  const addEditPhotos = async (files) => {
    const remaining = MAX_PHOTOS_EDIT - editPhotos.length;
    if (remaining <= 0) return;
    const results = await Promise.all(Array.from(files).slice(0, remaining).map(readFileEdit));
    const valid = results.filter(Boolean).map((preview) => ({ id: `${Date.now()}-${Math.random()}`, preview }));
    setEditPhotos((prev) => [...prev, ...valid]);
  };

  const removeEditPhoto = (id) => setEditPhotos((prev) => prev.filter((p) => p.id !== id));

  const handleOpenEdit = async (vehicle) => {
    const vid = vehicle.id || vehicle._id;
    setEditLoading(true);
    setEditModal(vehicle);
    setExportMode(false);
    setExportForm({ price: "", currency: "XOF", availableIn: [], sourceCity: "" });
    try {
      const r = await fetch(`/api/vehicles/${vid}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const d = await r.json().catch(() => null);
      // PERTE DE PHOTOS ÉVITÉE. Le repli `d?.vehicle || vehicle` semblait
      // prudent : il ne l'était pas. `vehicle` vient de la LISTE, que
      // getMyVehicles fait passer par limitVehicleImages() — laquelle réduit
      // l'annonce à sa seule photo de couverture pour alléger la réponse. Le
      // formulaire s'ouvrait donc pré-rempli avec UNE image, et
      // l'enregistrement renvoyait ce tableau d'un seul élément : toutes les
      // autres photos étaient détruites, définitivement.
      //
      // Le `catch` en dessous ne protégeait pas de ce cas : une réponse non-ok
      // mais valide en JSON (404 après suppression, 403, 500 transitoire) ne
      // lève rien. On échoue donc explicitement, comme le fait déjà le
      // formulaire équivalent de l'administration.
      if (!r.ok || !d?.vehicle) throw new Error("Annonce indisponible");
      // Ouverte par son identifiant seul (?modifier=vehicule:<id>) : le titre
      // de la fenêtre reprend celui de l'annonce chargée.
      if (!vehicle.name) setEditModal((m) => (m && String(m._id || m.id) === String(vid) ? { ...m, name: d.vehicle.title || [d.vehicle.marque, d.vehicle.modele].filter(Boolean).join(" ") } : m));
      // Zéro conversion (2026-12-06) : le formulaire travaille dans la devise
      // de l'annonce (`prixDevise`) et renvoie les montants tels quels, avec
      // `prixDevise`. Seule une annonce d'avant le 2026-12-03 (montants en
      // USD, sans `prixDevise`) est ramenée une fois dans sa devise de saisie.
      const brut = d.vehicle;
      const native = !!brut.prixDevise;
      const devise = native
        ? deviseDesPrix(brut)
        : deviseDeSaisie({ deviseSaisie: brut.priceEntryCurrency, deviseAnnonce: brut.currency, pays: brut.country, COUNTRIES_CONFIG });
      const v = native ? brut : transformerMontants(brut, (m) => Number(convertirSaisie(String(m), "USD", devise, rateFromUSD)));
      const enTexte = (m) => (m == null || m === "" || Number(m) === 0 ? "" : String(m));
      // Ancienne annonce : le montant exact tapé (dans sa devise de saisie)
      // prime sur le montant converti.
      const ouvrir = native
        ? (_saisi, montant) => enTexte(montant)
        : (saisi, montant) => (saisi != null && saisi !== ""
          ? convertirSaisie(String(saisi), brut.priceEntryCurrency || "USD", devise, rateFromUSD)
          : enTexte(montant));
      setEditPriceCurrency(devise);
      setEditPriceEntryPerDay(ouvrir(v.pricePerDayEntered, v.pricePerDay));
      setEditPriceEntryForSale(ouvrir(v.priceForSaleEntered, v.priceForSale));
      setEditCautionEntry(ouvrir(v.cautionEntered, v.caution));
      setEditMonthEntry(ouvrir(v.pricePerMonthEntered, v.pricePerMonth));
      setEditWeekEntry(ouvrir(v.pricePerWeekEntered, v.pricePerWeek));
      setEditForm({
        type:        v.type || (vehicle.mode === "Acheter" ? "vente" : "location"),
        title:       v.title || vehicle.name || "",
        marque:      v.marque || "",
        modele:      v.modele || "",
        annee:       v.annee || new Date().getFullYear(),
        etat:        v.etat || "Bon état",
        vehicleType: v.vehicleType || "SUV",
        couleur:     v.couleur || "",
        carburant:   v.carburant || "Essence",
        transmission: v.transmission || "Automatique",
        nombrePlaces: v.nombrePlaces || 5,
        nombrePortes: v.nombrePortes || 5,
        kilometrage: v.kilometrage || "",
        climatisation: !!v.climatisation,
        rentalDurationType: v.rentalDurationType || "les_deux",
        pricePerDay: v.pricePerDay || "",
        priceForSale: v.priceForSale || "",
        caution:     v.caution || "",
        pricePerMonth: v.pricePerMonth || "",
        pricePerWeek:  v.pricePerWeek || "",
        country:     v.country || "",
        ville:       v.ville || "",
        adresse:     v.adresse || "",
        contactNom:  v.contactNom || "",
        contactTel:  v.contactTel || "",
        // "" = automatique (devise du visiteur) — voir Vehicle.currency.
        currency:    v.currency || "",
        description: v.description || "",
        ageMin:      v.ageMin || "",
        dureeMinLocation: v.dureeMinLocation || 1,
        instantBook: !!v.instantBook,
        permisRequis: v.permisRequis !== false,
        assuranceOptionnelle: !!v.assuranceOptionnelle,
        conditionsLocation: v.conditionsLocation || "",
        conditionsVente:    v.conditionsVente || "",
        // Fiche vente, champs facultatifs (22/12/2026).
        vin:                v.vin || "",
        miseEnCirculation:  v.miseEnCirculation || "",
        equipements:        Array.isArray(v.equipements) ? v.equipements : [],
        withDriver:  !!v.withDriver,
        available:   v.available !== false,
        // Bug réel corrigé (audit) : le backend acceptait déjà leasing/credit
        // en édition (EDITABLE inclut ces deux clés), mais editForm ne les
        // reprenait jamais — impossible de corriger un taux erroné ou de
        // désactiver l'option après publication (pattern "modale d'édition
        // en retard sur la création", voir VendorSubmit.jsx pour l'original).
        leasing: {
          disponible:    !!v.leasing?.disponible,
          apportInitial: v.leasing?.apportInitial ?? "",
          mensualite:    v.leasing?.mensualite ?? "",
          duree:         v.leasing?.duree ?? 36,
          tauxInteret:   v.leasing?.tauxInteret ?? 8,
          description:   v.leasing?.description ?? "",
        },
        credit: {
          disponible:    !!v.credit?.disponible,
          apportInitial: v.credit?.apportInitial ?? "",
          mensualite:    v.credit?.mensualite ?? "",
          duree:         v.credit?.duree ?? 36,
          tauxInteret:   v.credit?.tauxInteret ?? 8,
          description:   v.credit?.description ?? "",
        },
      });
      setEditPhotos((v.images || []).map((preview, i) => ({ id: `existing-${i}`, preview })));
    } catch {
      toastError(t("tbm.annonceKo"));
      setEditModal(null);
    } finally {
      setEditLoading(false);
    }
  };

  const handleEditPriceEntryChange = (field, raw) => {
    if (field === "pricePerDay") setEditPriceEntryPerDay(raw);
    else if (field === "priceForSale") setEditPriceEntryForSale(raw);
    else if (field === "pricePerMonth") setEditMonthEntry(raw);
    else if (field === "pricePerWeek") setEditWeekEntry(raw);
    else setEditCautionEntry(raw);
    // Montant tel que tapé, dans editPriceCurrency (zéro conversion, 2026-12-06).
    setEditForm((p) => ({ ...p, [field]: raw === "" || isNaN(Number(raw)) ? "" : Number(raw) }));
  };

  // Changer la devise CONVERTIT les montants affichés (leasing et crédit
  // compris) : le prix réel ne bouge pas — voir utils/saisieDevise.js (bug du
  // 2026-12-02).
  const handleEditPriceCurrencyChange = (code) => {
    const conv = (saisie) => convertirSaisie(saisie, editPriceCurrency, code, rateFromUSD);
    setEditPriceEntryPerDay(conv);
    setEditPriceEntryForSale(conv);
    setEditCautionEntry(conv);
    setEditMonthEntry(conv);
    setEditWeekEntry(conv);
    const convFin = (f) => (f ? { ...f, apportInitial: conv(f.apportInitial), mensualite: conv(f.mensualite) } : f);
    setEditForm((p) => (p ? { ...p, leasing: convFin(p.leasing), credit: convFin(p.credit) } : p));
    setEditPriceCurrency(code);
  };

  const handleSaveEdit = async () => {
    if (!editModal || !editForm) return;
    const tape = (saisie) => (saisie !== "" && saisie != null && !isNaN(Number(saisie)) ? Number(saisie) : null);
    if (editPhotos.length === 0) { toastError(t("tbm.ajoutPhoto")); return; }
    if (editForm.type === "vente" && editForm.vin && !RE_VIN.test(normaliserVin(editForm.vin))) {
      toastError(t("tbm.vinKo")); return;
    }
    const vid = editModal.id || editModal._id;
    setEditSaving(true);
    try {
      const images = editPhotos.map((p) => p.preview);
      const patch = {
        type:        editForm.type,
        title:       editForm.title,
        marque:      editForm.marque,
        modele:      editForm.modele,
        annee:       Number(editForm.annee) || undefined,
        etat:        editForm.etat,
        vehicleType: editForm.vehicleType,
        couleur:     editForm.couleur,
        carburant:   editForm.carburant,
        transmission: editForm.transmission,
        nombrePlaces: Number(editForm.nombrePlaces) || undefined,
        nombrePortes: Number(editForm.nombrePortes) || undefined,
        kilometrage: Number(editForm.kilometrage) || 0,
        climatisation: editForm.climatisation,
        rentalDurationType: editForm.rentalDurationType,
        // Montants tels que tapés, dans editPriceCurrency (`prixDevise` plus
        // bas) : plus de pivot USD (zéro conversion, 2026-12-06).
        caution:     tape(editCautionEntry) || 0,
        cautionEntered: tape(editCautionEntry),
        pricePerMonth: editForm.type !== "vente" ? tape(editMonthEntry) || null : null,
        pricePerMonthEntered: editForm.type !== "vente" ? tape(editMonthEntry) : null,
        pricePerWeek: editForm.type !== "vente" ? tape(editWeekEntry) || null : null,
        pricePerWeekEntered: editForm.type !== "vente" ? tape(editWeekEntry) : null,
        description: editForm.description,
        country:     editForm.country || null,
        ville:       editForm.ville,
        adresse:     editForm.adresse,
        contactNom:  editForm.contactNom,
        contactTel:  editForm.contactTel,
        currency:    editForm.currency || null,
        ageMin:      Number(editForm.ageMin) || 0,
        dureeMinLocation: Math.max(1, Number(editForm.dureeMinLocation) || 1),
        instantBook: !!editForm.instantBook,
        permisRequis: editForm.permisRequis,
        assuranceOptionnelle: editForm.assuranceOptionnelle,
        conditionsLocation: editForm.conditionsLocation,
        conditionsVente:    editForm.conditionsVente,
        withDriver:  editForm.withDriver,
        available:   editForm.available,
        images,
      };
      // Montant exact tel que tapé (évite la perte de précision de l'aller-
      // retour de conversion via l'USD stocké — voir Vehicle.js pricePerDayEntered).
      if (editForm.type === "vente") {
        patch.priceForSale = tape(editPriceEntryForSale) || 0;
        patch.priceForSaleEntered = tape(editPriceEntryForSale);
        patch.vin = normaliserVin(editForm.vin);
        patch.miseEnCirculation = editForm.miseEnCirculation || "";
        patch.equipements = editForm.equipements;
        patch.leasing = {
          disponible:    editForm.leasing.disponible,
          apportInitial: Number(editForm.leasing.apportInitial) || 0,
          mensualite:    Number(editForm.leasing.mensualite) || 0,
          duree:         Number(editForm.leasing.duree) || 36,
          tauxInteret:   Number(editForm.leasing.tauxInteret) || 8,
          description:   editForm.leasing.description,
        };
        patch.credit = {
          disponible:    editForm.credit.disponible,
          apportInitial: Number(editForm.credit.apportInitial) || 0,
          mensualite:    Number(editForm.credit.mensualite) || 0,
          duree:         Number(editForm.credit.duree) || 36,
          tauxInteret:   Number(editForm.credit.tauxInteret) || 8,
          description:   editForm.credit.description,
        };
      } else {
        patch.pricePerDay = tape(editPriceEntryPerDay) || 0;
        patch.pricePerDayEntered = tape(editPriceEntryPerDay);
      }
      patch.priceEntryCurrency = editPriceCurrency;
      // Tous les montants (prix, leasing, crédit) sont dans cette devise.
      patch.prixDevise = editPriceCurrency;

      // Régénère la vignette dédiée à partir de la photo de couverture actuelle
      // (vues liste — voir vehicleScoring.limitVehicleImages / VendorSubmit.jsx).
      if (images[0]) {
        patch.thumbnail = await compressImageEdit(images[0], 480, 0.6);
      }

      // Adresse modifiée → re-géocoder pour garder les frais de livraison à
      // jour (voir VendorSubmit.jsx, même logique à la publication initiale).
      if (editForm.adresse !== editModal.adresse || editForm.ville !== editModal.ville) {
        const coords = await geocodeAddress(`${editForm.adresse}, ${editForm.ville}`);
        if (coords) patch.coordonnees = coords;
      }

      await updateVehicle(vid, patch);
      toastSuccess(t("tbm.annonceMaj"));
      setEditModal(null);
      setEditPhotos([]);
      loadPartnerVehicles();
    } catch (err) {
      toastError(err.message || t("tbm.majKo"));
    } finally {
      setEditSaving(false);
    }
  };

  const addExportAvail = () => {
    const c = exportAvailText.trim();
    if (c && !exportForm.availableIn.includes(c)) setExportForm((p) => ({ ...p, availableIn: [...p.availableIn, c] }));
    setExportAvailText("");
  };

  const handleConvertToExport = async () => {
    if (!editModal) return;
    if (!exportForm.price || Number(exportForm.price) <= 0) { toastError(t("tbm.prixExport")); return; }
    if (exportForm.availableIn.length === 0) { toastError(t("tbm.paysDest")); return; }
    const vid = editModal.id || editModal._id;
    setExportSaving(true);
    try {
      const res = await fetch(`/api/vehicles/${vid}/convert-to-export`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          price: Number(exportForm.price),
          currency: exportForm.currency,
          availableIn: exportForm.availableIn,
          sourceCity: exportForm.sourceCity,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.message || t("tbm.conversionKo"));
      toastSuccess(t("tbm.exportOk"));
      setEditModal(null);
      setEditPhotos([]);
      setExportMode(false);
      loadPartnerVehicles();
    } catch (err) {
      toastError(err.message || t("tbm.reseau"));
    } finally {
      setExportSaving(false);
    }
  };

  const handleContactClient = async (bookingId) => {
    if (contactingOrder || !bookingId) return;
    setContactingOrder(bookingId);
    const res = await openOrCreateChat("client_partner", null, bookingId);
    if (!res.ok) toastError(res.message || t("tbm.convKo"));
    setContactingOrder(null);
  };

  const handleDeleteVehicle = async (id) => {
    if (!confirm(t("tbm.supprConf"))) return;
    try {
      const res = await fetch(`/api/vehicles/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toastError(data.message || t("tbm.supprAnnonceKo"));
        return;
      }
      toastSuccess(t("tbm.annonceSuppr"));
    } catch {
      toastError(t("tbm.annonceReseauKo"));
      return;
    }
    loadPartnerVehicles();
  };

  const toggleVehicleSelect = (id) => setSelectedVehicleIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleDriverSelect = (id) => setSelectedDriverIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const handleBulkDeleteVehicles = async () => {
    if (selectedVehicleIds.size === 0) return;
    if (!confirm(t("tbm.supprSelConf", { n: selectedVehicleIds.size }))) return;
    setBulkDeleting(true);
    try {
      const r = await fetch("/api/vehicles/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: [...selectedVehicleIds] }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toastSuccess(d.message || t("tbm.annoncesSuppr")); setSelectedVehicleIds(new Set()); loadPartnerVehicles(); }
      else toastError(d.message || t("tbm.supprKo"));
    } catch { toastError(t("tbm.reseau")); }
    setBulkDeleting(false);
  };

  const [bulkUpdating, setBulkUpdating] = useState(false);
  const handleBulkAdjustPrice = async () => {
    if (selectedVehicleIds.size === 0) return;
    const input = prompt(t("tbm.prixPrompt"));
    if (input === null) return;
    const pct = Number(input);
    if (!Number.isFinite(pct) || pct === 0) { toastError(t("tbm.pctInvalide")); return; }
    setBulkUpdating(true);
    try {
      const r = await fetch("/api/vehicles/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: [...selectedVehicleIds], priceAdjustPercent: pct }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toastSuccess(d.message || t("tbm.prixMaj")); setSelectedVehicleIds(new Set()); loadPartnerVehicles(); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setBulkUpdating(false);
  };

  // Conditions de location en lot (audit commercial du 2026-12-06, 1.2) :
  // caution, réservation instantanée et durée minimale de toute la sélection.
  // La caution est saisie dans la devise des annonces sélectionnées (celle de
  // la majorité) ; le serveur ne l'applique qu'aux annonces de cette devise.
  const [conditionsLot, setConditionsLot] = useState(null); // null = fermé
  const selectionLocation = useMemo(
    () => myVehicles.filter((v) => selectedVehicleIds.has(v.id || v._id) && (v.listingType || v.type) === "location"),
    [myVehicles, selectedVehicleIds]
  );
  const deviseConditionsLot = useMemo(() => {
    const n = new Map();
    for (const v of selectionLocation) { const d = deviseDesPrix(v); n.set(d, (n.get(d) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "MAD";
  }, [selectionLocation]);
  const handleBulkConditions = async () => {
    if (!conditionsLot || selectedVehicleIds.size === 0) return;
    const body = { ids: [...selectedVehicleIds] };
    if (conditionsLot.caution !== "") { body.caution = Number(conditionsLot.caution); body.cautionDevise = deviseConditionsLot; }
    if (conditionsLot.instantBook !== "inchange") body.instantBook = conditionsLot.instantBook === "oui";
    if (conditionsLot.duree !== "") body.dureeMinLocation = Number(conditionsLot.duree);
    if (Object.keys(body).length === 1) { toastError(t("tbm.condRequise")); return; }
    setBulkUpdating(true);
    try {
      const r = await fetch("/api/vehicles/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toastSuccess(d.message || t("tbm.condMaj")); setConditionsLot(null); setSelectedVehicleIds(new Set()); loadPartnerVehicles(); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setBulkUpdating(false);
  };

  const handleBulkTogglePause = async (paused) => {
    if (selectedVehicleIds.size === 0) return;
    setBulkUpdating(true);
    try {
      const r = await fetch("/api/vehicles/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: [...selectedVehicleIds], manuallyPaused: paused }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toastSuccess(paused ? t("tbm.enPause") : t("tbm.repris")); setSelectedVehicleIds(new Set()); loadPartnerVehicles(); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    setBulkUpdating(false);
  };

  const handleBulkDeleteDrivers = async () => {
    if (selectedDriverIds.size === 0) return;
    if (!confirm(t("tbm.supprProfilsConf", { n: selectedDriverIds.size }))) return;
    setBulkDeleting(true);
    try {
      const r = await fetch("/api/drivers/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: [...selectedDriverIds] }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        toastSuccess(d.message || t("tbm.profilsSuppr"));
        setMyDrivers((prev) => prev.filter((drv) => !selectedDriverIds.has(drv._id)));
        setSelectedDriverIds(new Set());
      } else toastError(d.message || t("tbm.supprKo"));
    } catch { toastError(t("tbm.reseau")); }
    setBulkDeleting(false);
  };

  const doUpdateStatus = useCallback(async (id, status) => {
    const result = await updateBookingStatus(id, status);
    if (result.ok) setTimeout(() => refreshOrders(), 800);
    return result;
  }, [updateBookingStatus, refreshOrders]);

  // Le toast de succès n'apparaît que si le backend a réellement accepté le
  // changement — avant ce correctif il s'affichait inconditionnellement,
  // masquant les refus (ex: 409 "financement non accepté", voir
  // bookingController.updateBookingStatus) derrière un message de succès.
  const handleConfirm = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "confirmed");
    if (r.ok) toastSuccess(t("tbm.cmdAcceptee")); else toastError(r.message || t("tbm.cmdAccepterKo"));
  }, [doUpdateStatus, toastSuccess, toastError, t]);
  const handlePrepare = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "preparing");
    const chauffeur = allOrders.find((o) => String(o.id) === String(id))?.type === "chauffeur";
    if (r.ok) toastSuccess(chauffeur ? t("tbm.bonTrajet") : t("tbm.enPrep"));
    else toastError(r.message || (chauffeur ? t("tbm.departKo") : t("tbm.prepKo")));
  }, [doUpdateStatus, toastSuccess, toastError, allOrders, t]);
  const handleReady = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "ready");
    if (r.ok) toastSuccess(t("tbm.pret")); else toastError(r.message || t("tbm.pretKo"));
  }, [doUpdateStatus, toastSuccess, toastError, t]);
  const handleInProgress = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "in_progress");
    const chauffeur = allOrders.find((o) => String(o.id) === String(id))?.type === "chauffeur";
    if (r.ok) toastSuccess(chauffeur ? t("tbm.missionDem") : t("tbm.enRoute")); else toastError(r.message || t("tbm.courseKo"));
  }, [doUpdateStatus, toastSuccess, toastError, allOrders, t]);
  // Pièce détachée : expédition (suivi) et livraison — l'acompte reçu part
  // avec le changement de statut (voir bookingController.updateBookingStatus).
  const handleShipPart = useCallback(async (id, form = {}) => {
    const r = await updateBookingStatus(id, "in_progress", "", null, { tracking: { carrier: form.carrier, trackingNumber: form.trackingNumber }, depositReceived: !!form.depositReceived });
    if (r.ok) { toastSuccess(t("tbm.pieceExp")); setTimeout(() => refreshOrders(), 800); } else toastError(r.message || t("tbm.expKo"));
  }, [updateBookingStatus, refreshOrders, toastSuccess, toastError, t]);
  const handleDeliverPart = useCallback(async (id, form = {}) => {
    const r = await updateBookingStatus(id, "waiting_client_validation", "", null, { depositReceived: !!form.depositReceived });
    if (r.ok) { toastSuccess(t("tbm.livree")); setTimeout(() => refreshOrders(), 800); } else toastError(r.message || t("tbm.livKo"));
  }, [updateBookingStatus, refreshOrders, toastSuccess, toastError, t]);
  const handleClientArrived = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "client_arrived");
    if (r.ok) toastSuccess(t("tbm.clientArrive")); else toastError(r.message || t("tbm.arriveeKo"));
  }, [doUpdateStatus, toastSuccess, toastError, t]);
  const handleClientAbsent = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "client_absent");
    toastError(r.ok ? t("tbm.absence") : (r.message || t("tbm.absenceKo")));
  }, [doUpdateStatus, toastError, t]);
  const handleComplete = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "completed");
    if (r.ok) toastSuccess(t("tbm.cmdTerminee")); else toastError(r.message || t("tbm.terminerKo"));
  }, [doUpdateStatus, toastSuccess, toastError, t]);

  // Booking Engine Phase 5 — le partenaire note le client (targetType "client"
  // sur reviewController.createReview, réservé aux commandes terminées).
  const handleRateClient = useCallback(async (bookingId, clientId, { note, commentaire }) => {
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ bookingId, targetType: "client", targetId: clientId, note, commentaire }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { toastSuccess(t("tbm.clientNote")); return { ok: true }; }
      toastError(data.message || t("tbm.noteKo"));
      return { ok: false, message: data.message };
    } catch { toastError(t("tbm.reseau")); return { ok: false }; }
  }, [token, toastSuccess, toastError, t]);
  // Bug réel corrigé (audit) : le bouton "Transaction non conclue" du formulaire
  // de transaction appelait onReject (→ status "cancelled", motif catégorisé
  // obligatoire) au lieu du statut dédié transaction_not_concluded que le
  // backend expose précisément pour ce cas (voir bookingController.js) — la
  // commande était annulée avec la mauvaise sémantique, et le client recevait
  // la notification "réservation annulée" au lieu de "transaction non conclue".
  const handleTransactionNotConcluded = useCallback(async (id) => {
    const r = await doUpdateStatus(id, "transaction_not_concluded");
    if (r.ok) toastError(t("tbm.txNonConclue")); else toastError(r.message || t("tbm.enregKo"));
  }, [doUpdateStatus, toastError, t]);

  const loadTransactions = useCallback(async () => {
    if (!token) return;
    setTxLoading(true);
    try { const r = await fetch("/api/invoices/transactions", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setTransactions(d.transactions || []); } }
    catch { /* ignore */ }
    setTxLoading(false);
  }, [token]);

  const handleRecordTransaction = useCallback(async (id, txData) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/transaction`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(txData) });
      const d = await r.json();
      if (r.ok) { toastSuccess(t("tbm.txEnr")); setGererModalId(null); setTimeout(() => { refreshOrders(); loadTransactions(); }, 800); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  }, [token, toastSuccess, toastError, refreshOrders, loadTransactions, t]);

  // Téléchargement PDF authentifié (Bearer) — le lien <a href="/api/contracts/:id/pdf">
  // ne fonctionnait en réalité jamais : ces routes exigent un header
  // Authorization que la navigation d'un simple <a> n'envoie jamais (pas de
  // cookie de session dans cette architecture), donc le clic renvoyait un 401
  // JSON au lieu d'un PDF. Bug réel trouvé en cours d'implémentation.
  const downloadAuthPdf = async (url, filename) => {
    if (!token) return;
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) { toastError(t("tbm.docKo")); return; }
      const blob = await r.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl; a.download = filename;
      a.click();
      URL.revokeObjectURL(objUrl);
    } catch { toastError(t("tbm.reseau")); }
  };

  // Bug réel corrigé (audit) : un partenaire en litige était un simple
  // spectateur passif ("contactez le support VIT AUTO"), sans aucun moyen
  // d'apporter des éléments avant que l'admin ne tranche.
  const handleRespondToDispute = useCallback(async (id, message) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/dispute-response`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ message }) });
      const d = await r.json();
      if (r.ok) { toastSuccess(t("tbm.reponseEnvoyee")); setTimeout(() => refreshOrders(), 500); }
      else toastError(d.message || "Erreur.");
      return { ok: r.ok, message: d.message };
    } catch { toastError(t("tbm.reseau")); return { ok: false }; }
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  // Leasing / crédit (2026-12-13) : décision du vendeur sur le financement.
  const handleFinancing = useCallback(async (id, decision) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/financing-response`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ decision }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toastSuccess(decision === "accepte" ? t("tbm.finAccepte") : t("tbm.finRefuse")); setTimeout(() => refreshOrders(), 500); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  const handleClaimCaution = useCallback(async (id, payload) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/caution`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (r.ok) { toastSuccess(t("tbm.cautionOk")); setTimeout(() => refreshOrders(), 500); }
      else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  // ── Outils de palier : état des lieux, report de séance, échéancier ──────
  // Même forme que les handlers voisins : un PATCH, un toast, un rafraîchi.
  // Le serveur reverrouille chacun — le tableau de bord n'autorise rien.
  const handleEtatDesLieux = useCallback(async (id, payload) => {
    if (!token) return false;
    try {
      const r = await fetch(`/api/bookings/${id}/etat-des-lieux`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (r.ok) { toastSuccess(payload.moment === "depart" ? t("tbm.edlDepart") : t("tbm.edlRetour")); setTimeout(() => refreshOrders(), 500); return true; }
      toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    return false;
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  const handleReportSeance = useCallback(async (id, payload) => {
    if (!token) return false;
    try {
      const r = await fetch(`/api/bookings/${id}/report-seance`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (r.ok) { toastSuccess(t("tbm.dateProposee")); setTimeout(() => refreshOrders(), 500); return true; }
      toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    return false;
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  const handleReglerEcheance = useCallback(async (id, numero, moyenPaiement) => {
    if (!token) return false;
    try {
      const r = await fetch(`/api/bookings/${id}/echeance/${numero}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ moyenPaiement }) });
      const d = await r.json();
      if (r.ok) { toastSuccess(t("tbm.echeanceReglee", { n: numero })); setTimeout(() => refreshOrders(), 500); return true; }
      toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
    return false;
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  const handlePartnerConfirm = useCallback(async (id, payload) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/partner-confirm`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (r.ok) {
        if (!payload.clientPresent) toastError(t("tbm.absence"));
        else toastSuccess(t("tbm.txEnrAttente", { p: fmtResa({ devise: payload.devise }, Number(payload.finalAmount)) }));
        setGererModalId(null);
        setTimeout(() => { refreshOrders(); loadTransactions(); }, 800);
      } else toastError(d.message || "Erreur.");
    } catch { toastError(t("tbm.reseau")); }
  }, [token, toastSuccess, toastError, refreshOrders, loadTransactions, fmtResa, t]);

  const loadInvoices = useCallback(async () => {
    if (!token) return;
    setInvoiceLoading(true);
    try { const r = await fetch("/api/invoices/mine", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setInvoices(d.invoices || []); } }
    catch { /* ignore */ }
    setInvoiceLoading(false);
  }, [token]);

  // Factures de prestation (une par commande terminée, voir issueServiceInvoice
  // dans bookingController.js) — distinctes des factures mensuelles de commission ci-dessus.
  const loadServiceInvoices = useCallback(async () => {
    if (!token) return;
    setServiceInvoiceLoading(true);
    try { const r = await fetch("/api/service-invoices/mine", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setServiceInvoices(d.invoices || []); } }
    catch { /* ignore */ }
    setServiceInvoiceLoading(false);
  }, [token]);

  const loadPayouts = useCallback(async () => {
    if (!token) return;
    setPayoutLoading(true);
    try {
      const r = await fetch("/api/commission-ledger/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) { const d = await r.json(); setPayoutTotals(d.totals || null); setRegistreParDevise(d.parDevise || { reversement: [], creance: [] }); setCreanceTotals(d.creances || null); setPayoutEntries(d.entries || []); }
    } catch { /* ignore */ }
    setPayoutLoading(false);
  }, [token]);

  const loadContracts = useCallback(async () => {
    if (!token) return;
    setContractsLoading(true);
    try {
      const r = await fetch("/api/contracts/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) { const d = await r.json(); setContracts(d.contracts || []); setLegalDocuments(d.legalDocuments || []); }
    }
    catch { /* ignore */ }
    setContractsLoading(false);
  }, [token]);

  const loadMyDrivers = useCallback(async () => {
    if (!token) return;
    setDriverLoading(true);
    try { const r = await fetch("/api/drivers/mine", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setMyDrivers(d.drivers || []); } }
    catch { /* ignore */ }
    finally { setDriverLoading(false); }
  }, [token]);

  const loadMyParts = useCallback(async () => {
    if (!token) return;
    setPartLoading(true);
    try { const r = await fetch("/api/parts/mine", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setMyParts(d.parts || []); } }
    catch { /* ignore */ }
    finally { setPartLoading(false); }
  }, [token]);
  useEffect(() => { loadMyParts(); }, [loadMyParts]);

  // Exportateur (2026-12-11) : ses annonces export vivent dans
  // /importer-dashboard ; on les compte ici pour son onglet « Annonces » et
  // l'étape « publier » de la carte de démarrage, qui restait sinon à zéro.
  const exporte = couvreSecteur(user, "exportateur");
  const [mesAnnoncesExport, setMesAnnoncesExport] = useState([]);
  useEffect(() => {
    if (!token || !exporte) return undefined;
    let actif = true;
    fetch("/api/import-export/listings/mine", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { listings: [] }))
      .then((d) => { if (actif) setMesAnnoncesExport(Array.isArray(d?.listings) ? d.listings : []); })
      .catch(() => {});
    return () => { actif = false; };
  }, [token, exporte]);

  const openPartEdit = (part) => {
    setPartEditModal(part);
    setPartEditForm({
      title: part.title || "", description: part.description || "", brand: part.brand || "", reference: part.reference || "",
      condition: part.condition || "neuf", saleMode: part.saleMode || "direct",
      // Montants dans la devise de la pièce (lot 4a, `part.prixDevise`), tels
      // qu'enregistrés. Ancienne pièce en USD : présentés dans la devise de
      // saisie ; le serveur convertit l'annonce entière à l'enregistrement.
      ...(() => {
        const devise = part.prixDevise || deviseDeSaisie({ deviseSaisie: part.priceEntryCurrency, deviseAnnonce: part.currency, pays: part.country, COUNTRIES_CONFIG });
        const enSaisie = (m) => (m == null || m === "" ? "" : part.prixDevise ? String(m) : String(Math.round(Number(m) * rateFromUSD(devise) * 100) / 100));
        return {
          priceCurrency: devise,
          priceEntry: part.prixDevise ? String(part.price ?? "") : montantDeSaisie({ saisi: part.priceEntered, usd: part.price, deviseSaisie: part.priceEntryCurrency, devise, rateFromUSD }),
          forfait: enSaisie(part.shipping?.forfait ?? 0), freeAbove: enSaisie(part.shipping?.freeAbove),
          importFees: enSaisie(part.importInfo?.fees ?? 0),
          // Zones tarifaires : saisies en texte (« MA,EH: 5 » une par ligne), la
          // forme la plus rapide à remplir et à relire, dans la même devise.
          zonesTexte: (part.shipping?.zones || [])
            .map((z) => `${(z.countries || []).join(",")}: ${enSaisie(z.forfait ?? 0)}${z.freeAbove != null ? ` offerte dès ${enSaisie(z.freeAbove)}` : ""}`)
            .join("\n"),
        };
      })(),
      stock: part.stock == null ? "" : String(part.stock), minOrderQty: part.minOrderQty || 1,
      // Manquait ici (2026-09-27) : le seuil d'alerte se posait à la
      // publication et n'était plus jamais modifiable — même trou que
      // `tarifMois` côté chauffeur.
      seuilStockBas: part.seuilStockBas == null ? "" : String(part.seuilStockBas),
      shippingMode: part.shipping?.mode || "forfait",
      deliveryDaysMin: part.shipping?.deliveryDaysMin ?? 1, deliveryDaysMax: part.shipping?.deliveryDaysMax ?? 5,
      originCountry: part.importInfo?.originCountry || "", leadTimeDays: part.importInfo?.leadTimeDays || 21,
      customsIncluded: part.importInfo?.customsIncluded !== false, depositPercent: part.importInfo?.depositPercent ?? 50,
      compatibilityText: part.compatibilityText || "", ville: part.ville || "",
      images: Array.isArray(part.images) ? part.images : [],
    });
  };
  const handleSavePartEdit = async () => {
    if (!partEditModal || !partEditForm || !token) return;
    const f = partEditForm;
    const priceNum = Number(f.priceEntry);
    if (!(priceNum > 0)) { toastError(t("tbm.prixInvalide")); return; }
    if (f.images.length === 0) { toastError(t("tbm.photoRequise")); return; }
    setPartEditSaving(true);
    try {
      const r = await fetch(`/api/parts/${partEditModal._id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: f.title, description: f.description, brand: f.brand, reference: f.reference, condition: f.condition, saleMode: f.saleMode,
          // Montants tels que tapés, dans la devise de la pièce (lot 4a).
          price: priceNum, prixDevise: f.priceCurrency,
          stock: f.stock === "" ? null : Number(f.stock), minOrderQty: Number(f.minOrderQty) || 1,
          seuilStockBas: f.seuilStockBas === "" ? null : Number(f.seuilStockBas),
          shipping: { mode: f.shippingMode, forfait: Number(f.forfait) || 0, freeAbove: f.freeAbove === "" || f.freeAbove == null ? null : Number(f.freeAbove), deliveryDaysMin: Number(f.deliveryDaysMin) || 0, deliveryDaysMax: Number(f.deliveryDaysMax) || 0, countries: partEditModal.shipping?.countries || [], zones: lireZones(f.zonesTexte) },
          importInfo: f.saleMode === "import" ? { originCountry: f.originCountry, leadTimeDays: Number(f.leadTimeDays) || 21, fees: Number(f.importFees) || 0, customsIncluded: !!f.customsIncluded, depositPercent: Number(f.depositPercent) || 0 } : undefined,
          compatibilityText: f.compatibilityText, ville: f.ville, images: f.images, thumbnail: f.images[0] || null,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Erreur serveur.");
      toastSuccess(t("tbm.pieceMaj"));
      setMyParts((prev) => prev.map((x) => (x._id === d.part._id ? d.part : x)));
      setPartEditModal(null); setPartEditForm(null);
    } catch (e) {
      toastError(e.message || t("tbm.enregKo"));
    } finally { setPartEditSaving(false); }
  };

  // Import en masse de pièces (CSV « ; » ou « , », .xlsx) — même convention
  // que l'import de flotte : fichier lu en base64, traité par POST /api/parts/import.
  // « seuil_alerte » ajouté le 2026-09-26 : le seuil sous lequel le partenaire
  // est prévenu qu'une référence va manquer. Ignoré si le palier ne l'ouvre
  // pas — l'import ne sert pas de porte dérobée.
  const MODELE_IMPORT_PIECES = "titre;categorie;fabricant;reference;etat;prix;devise;stock;seuil_alerte;qte_min;mode;pays_origine;delai_jours;frais_import;acompte;livraison;forfait_livraison;offerte_des;delai_min;delai_max;compatibilite;photos;description;ville\n"
    + "Plaquettes de frein avant;Freinage;Bosch;0986424797;neuf;400;MAD;10;3;1;direct;;;;;forfait;40;1500;1;3;Volkswagen Golf 2004-2012 | Seat Leon 2005-2012;https://exemple.com/photo1.jpg | https://exemple.com/photo2.jpg;Jeu de 4 plaquettes;Casablanca\n"
    + "Alternateur 150 A;Électrique / batterie;Valeo;439731;reconditionné;1600;MAD;;;1;import;FR;15;250;50;gratuit;;;2;5;Dacia Duster 2010-2018;https://exemple.com/alternateur.jpg;Garantie 6 mois;Casablanca\n";
  /**
   * « MA,EH: 50 offerte dès 3000 » (dans la devise de la pièce) → { countries: ["MA","EH"], forfait: 50, freeAbove: 3000 }
   * (noms …USD historiques : montants dans la devise de la pièce, lot 4a)
   *
   * Le serveur revalide tout (pays réels, chevauchement, bornes) : cette
   * lecture ne fait que transformer, elle n'autorise rien.
   */
  const lireZones = (texte) => String(texte || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((ligne) => {
    const [gauche, droite = ""] = ligne.split(":");
    const countries = gauche.split(/[,;]/).map((c) => c.trim().toUpperCase()).filter(Boolean);
    const forfait = droite.match(/-?\d+(?:[.,]\d+)?/);
    const offerte = droite.match(/(?:offerte|free)[^\d]*(\d+(?:[.,]\d+)?)/i);
    return {
      countries,
      forfait: forfait ? Number(String(forfait[0]).replace(",", ".")) || 0 : 0,
      freeAbove: offerte ? Number(String(offerte[1]).replace(",", ".")) || 0 : null,
    };
  }).filter((z) => z.countries.length > 0);

  const telechargerModelePieces = () => {
    const blob = new Blob(["\ufeff" + MODELE_IMPORT_PIECES], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "modele-import-pieces.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importerPieces = async (file) => {
    if (!file || !token) return;
    setPartImportBusy(true); setPartImportResult(null);
    try {
      const fileBase64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const r = await fetch("/api/parts/import", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Import impossible.");
      setPartImportResult(d);
      if (d.crees > 0) { toastSuccess(t("tbm.piecesImportees", { n: d.crees })); loadMyParts(); }
      else toastError(t("tbm.aucuneLigne"));
    } catch (e) {
      toastError(e.message || "Import impossible.");
    } finally { setPartImportBusy(false); }
  };

  // Import d'activités (lot I2, 31/12/2026) — POST /api/activities/import. Une
  // ligne complète est publiée ; une ligne incomplète ouvre le formulaire
  // d'activité pré-rempli (« Publier cette ligne »).
  const telechargerModeleActivites = () => {
    const blob = new Blob(["\ufeff" + MODELE_IMPORT_ACTIVITES], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "modele-import-activites.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importerActivites = async (file) => {
    if (!file || !token) return;
    setActImportBusy(true); setActImportResult(null);
    try {
      const fileBase64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const r = await fetch("/api/activities/import", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("tba.importKo"));
      setActImportResult(d);
      if (d.creees > 0) { toastSuccess(pluriel(t, "tba.publiees", d.creees)); loadMyActivities(); }
    } catch (e) {
      toastError(e.message || t("tba.importKo"));
    } finally { setActImportBusy(false); }
  };
  const publierActiviteImportee = (ligne) => {
    if (ecrirePrefillActivite(user?.id || user?._id, ligne.brouillon)) navigate("/vendor/submit-activity");
  };
  // Import de profils chauffeurs (lot I4, 01/01/2027) — POST /api/drivers/import.
  // Une ligne complète est enregistrée (publiée si le dossier est complet) ;
  // une ligne incomplète ouvre le formulaire chauffeur pré-rempli.
  const telechargerModeleChauffeurs = () => {
    const blob = new Blob(["\ufeff" + MODELE_IMPORT_CHAUFFEURS], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "modele-import-chauffeurs.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importerChauffeurs = async (file) => {
    if (!file || !token) return;
    setDrvImportBusy(true); setDrvImportResult(null);
    try {
      const fileBase64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const r = await fetch("/api/drivers/import", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("tba.importKo"));
      setDrvImportResult(d);
      if (d.creees > 0) { toastSuccess(pluriel(t, "tbc.enregistres", d.creees)); loadMyDrivers(); }
    } catch (e) {
      toastError(e.message || t("tba.importKo"));
    } finally { setDrvImportBusy(false); }
  };
  const publierChauffeurImporte = (ligne) => {
    const uid = user?.id || user?._id;
    if (brouillonEnCours(uid) && !window.confirm(t("fi.r.remplacerBrouillon"))) return;
    if (ecrireBrouillonChauffeur(uid, ligne.brouillon)) navigate("/vendor");
  };
  const publierPieceImportee = (ligne) => {
    if (ecrirePrefill("piece", user?.id || user?._id, ligne.brouillon)) navigate("/vendor/submit-part");
  };

  const loadMyActivities = useCallback(async () => {
    if (!token) return;
    setActivityLoading(true);
    try { const r = await fetch("/api/activities/mine", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setMyActivities(d.activities || []); } }
    catch { /* ignore */ }
    finally { setActivityLoading(false); }
  }, [token]);

  // Propositions d'embauche CDD/CDI reçues pour mes chauffeurs (voir DriverEmployment.jsx côté client)
  const loadEmploymentRequests = useCallback(async () => {
    if (!token) return;
    setEmploymentLoading(true);
    try { const r = await fetch("/api/driver-employment/received", { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) { const d = await r.json(); setEmploymentRequests(d.requests || []); } }
    catch { /* ignore */ }
    finally { setEmploymentLoading(false); }
  }, [token]);

  const respondToEmployment = useCallback(async (requestId, action, reason) => {
    if (!token) return;
    setEmploymentDeclining(requestId);
    try {
      const r = await fetch(`/api/driver-employment/${requestId}/respond`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, reason }),
      });
      if (r.ok) {
        toastSuccess(action === "accept" ? t("tbm.propAcceptee") : t("tbm.propRefusee"));
        loadEmploymentRequests();
      } else {
        const d = await r.json().catch(() => ({}));
        toastError(d.message || t("tbm.reponseKo"));
      }
    } catch { toastError(t("tbm.reseau")); }
    finally { setEmploymentDeclining(null); }
  }, [token, loadEmploymentRequests, toastSuccess, toastError, t]);

  const handleReject = useCallback(async () => {
    if (!rejectModal || !rejectReasonCode) return;
    const r = await updateBookingStatus(rejectModal, "cancelled", rejectNote, rejectReasonCode);
    if (r.ok) {
      toastSuccess(t("tbm.cmdRefusee"));
      setRejectModal(null); setRejectNote(""); setRejectReasonCode(""); setGererModalId(null);
      setTimeout(() => refreshOrders(), 800);
    } else {
      toastError(r.message || t("tbm.refuserKo"));
    }
  }, [rejectModal, rejectNote, rejectReasonCode, updateBookingStatus, toastSuccess, toastError, refreshOrders, t]);

  const handleGerer = useCallback((order) => {
    setGererModalId(order.id);
    setOrderDetail(null);
    setDetailError(null);
  }, []);

  // Charger le détail complet (avec snapshot KYC + images) à l'ouverture du modal.
  // L'échec était auparavant avalé en silence (.catch(() => {})) : le partenaire
  // voyait « Aucun document » sans savoir que l'appel avait échoué — c'est ce qui
  // rendait le symptôme « documents non visibles » indiagnosticable. On remonte
  // désormais la raison réelle dans le modal.
  useEffect(() => {
    if (!gererModalId || !token) return;
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    fetch(`/api/bookings/${gererModalId}/detail`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (cancelled) return;
        if (r.ok && d?.booking) setOrderDetail(d.booking);
        else if (r.status === 403) setDetailError(t("tbm.fiche403"));
        else if (r.status === 404) setDetailError(t("tbm.resa404"));
        else setDetailError(d?.message || t("tbm.docsResaKo"));
      })
      .catch(() => { if (!cancelled) setDetailError(t("tbm.serveurKo")); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [gererModalId, token, t]);

  const handlePartnerVerifyKyc = useCallback(async (id, decision, note) => {
    if (!token) return;
    try {
      const r = await fetch(`/api/bookings/${id}/partner-kyc-verify`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, note }),
      });
      const d = await r.json();
      if (r.ok) {
        if (decision === "verifie") toastSuccess(t("tbm.idVerifiee"));
        else toastError(t("tbm.docRejete"));
        setOrderDetail((prev) => prev ? { ...prev, partnerKycVerification: d.booking?.partnerKycVerification } : prev);
        setTimeout(() => refreshOrders(), 600);
      } else {
        toastError(d.message || t("tbm.verifKo"));
      }
    } catch { toastError(t("tbm.reseau")); }
  }, [token, toastSuccess, toastError, refreshOrders, t]);

  // Agrégation serveur (server/controllers/bookingController.getPartnerStats)
  // — source de vérité pour revenu/commission/reversement, jamais recalculée
  // approximativement côté client (voir stats ci-dessous).
  const loadPartnerStats = useCallback(async () => {
    if (!token) return;
    try {
      const qs = filterBusinessId ? `?businessId=${filterBusinessId}` : "";
      const r = await fetch(`/api/bookings/partner/stats${qs}`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setPartnerStats(await r.json());
    } catch { /* repli sur le calcul client approximatif ci-dessous */ }
  }, [token, filterBusinessId]);

  useEffect(() => { loadPartnerStats(); }, [loadPartnerStats]);

  // Tendance mensuelle, top véhicules et clientèle récurrente — voir
  // bookingController.getPartnerAnalytics (n'existait pas jusqu'ici : le
  // dashboard n'affichait que des totaux, jamais d'évolution dans le temps
  // ni de vue par client, manque réel trouvé en audit).
  const loadAnalytics = useCallback(async () => {
    if (!token) return;
    try {
      const qs = filterBusinessId ? `?businessId=${filterBusinessId}` : "";
      const r = await fetch(`/api/bookings/partner/analytics${qs}`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setAnalytics(await r.json());
    } catch { /* non bloquant */ }
  }, [token, filterBusinessId]);

  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);

  // Recharge la liste des commandes quand le filtre d'entité change (le
  // chargement initial est déjà déclenché par VehicleContext lui-même).
  useEffect(() => { loadPartnerOrders(filterBusinessId || undefined); }, [filterBusinessId, loadPartnerOrders]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshOrders(), loadPartnerVehicles(), loadMyDrivers(), loadMyActivities(), loadInvoices(), loadTransactions(), loadContracts(), loadPartnerStats(), loadAnalytics()]);
    setRefreshing(false);
    toastSuccess(t("tbm.actualise"));
  }, [refreshOrders, loadPartnerVehicles, loadMyDrivers, loadMyActivities, loadInvoices, loadTransactions, loadContracts, loadPartnerStats, loadAnalytics, toastSuccess, t]);

  useEffect(() => { loadMyDrivers(); }, [loadMyDrivers]);
  useEffect(() => { loadMyActivities(); }, [loadMyActivities]);
  // « Modifier » depuis Mon compte → Mes publications (26/12/2026) :
  // ?modifier=chauffeur:<id> | activite:<id> | piece:<id> | vehicule:<id> ouvre directement la
  // fenêtre de modification de cette annonce, une seule fois, puis retire le
  // paramètre de l'adresse (un retour arrière ne la rouvre pas).
  const modifierDemande = useRef(searchParams.get("modifier"));
  useEffect(() => {
    const demande = modifierDemande.current;
    if (!demande) return;
    const [genre, id] = demande.split(":");
    // Véhicule (import de flotte, lot I1, 31/12) : la fenêtre recharge
    // l'annonce complète par son identifiant, la liste n'est pas nécessaire.
    if (genre === "vehicule" && id) {
      modifierDemande.current = null;
      const url = new URL(window.location.href); url.searchParams.delete("modifier");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      handleOpenEdit(myVehicles.find((v) => String(v.id || v._id) === id) || { _id: id, name: "" });
      return;
    }
    const sources = { chauffeur: [myDrivers, driverLoading, openDriverEdit], activite: [myActivities, activityLoading, openActivityEdit], piece: [myParts, partLoading, openPartEdit] };
    const source = sources[genre];
    if (!source || !id) { modifierDemande.current = null; return; }
    const [liste, chargement, ouvrir] = source;
    if (chargement) return;
    const annonce = liste.find((x) => String(x._id) === id);
    if (!annonce && liste.length === 0) return; // pas encore chargée
    modifierDemande.current = null;
    const url = new URL(window.location.href); url.searchParams.delete("modifier");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (annonce) ouvrir(annonce);
    else toastError(t("tbm.introuvable"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myDrivers, myActivities, myParts, driverLoading, activityLoading, partLoading]);
  useEffect(() => { loadEmploymentRequests(); }, [loadEmploymentRequests]);
  useEffect(() => { loadInvoices(); loadTransactions(); loadContracts(); loadServiceInvoices(); loadPayouts(); }, [loadInvoices, loadTransactions, loadContracts, loadServiceInvoices, loadPayouts]);

  // ── Temps réel : Socket.io + polling de secours (60s) ─────────────────────
  const prevCountRef = useRef(0);
  const allOrdersRef = useRef(allOrders);
  useEffect(() => { allOrdersRef.current = allOrders; }, [allOrders]);

  useEffect(() => {
    if (!isAuthenticated || !token) return;

    // Socket.io : mise à jour instantanée
    const handleBookingUpdate = async (payload) => {
      await refreshOrders();
      // Toast selon le nouveau statut
      const r = payload.reference || "";
      const label = payload.status === "cancelled"           ? t("tb.ws.annule", { r })
                  : payload.status === "waiting_client_validation" ? t("tb.ws.attente", { r })
                  : payload.status === "completed"           ? t("tb.ws.validee", { r })
                  : payload.status === "disputed" || payload.contestee ? t("tb.ws.litige", { r })
                  : null;
      if (label) toastSuccess(label);
    };

    const cleanupSocket = on("booking_updated", handleBookingUpdate);

    // Polling de secours toutes les 60s (en cas de coupure socket)
    const iv = setInterval(async () => {
      try {
        await refreshOrders();
        const nc = allOrdersRef.current.filter((b) => ["pending","À confirmer"].includes(b.status)).length;
        if (nc > prevCountRef.current) toastSuccess(t("tb.ws.nouvelles", { n: nc - prevCountRef.current }));
        prevCountRef.current = nc;
      } catch { /* ignore */ }
    }, 60000);

    return () => {
      cleanupSocket();
      clearInterval(iv);
    };
  }, [isAuthenticated, token, refreshOrders, toastSuccess, on, t]);

  if (!isAuthenticated) {
    return (
      <div className={styles.page}>
        <div className={styles.emptyFull}>
          <div className={styles.emptyIcon}><Building2 size={16} aria-hidden="true" /></div>
          <h2>{t("tb.espace")}</h2>
          <p>{t("tb.connectez")}</p>
          <Link to="/login" className={styles.btnPrimary}>{t("tb.seConnecter")}</Link>
        </div>
      </div>
    );
  }

  const newOrdersCount   = stats.pending;
  const waitingCount     = stats.waiting;

  return (
    <div className={styles.page}>

      {/* ══ HEADER PARTENAIRE ══════════════════════════════════════════════ */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerAvatar}>
            {user.profilePhoto
              ? <img src={user.profilePhoto} alt="" className={styles.headerAvatarImg} />
              : (user.firstName || "P").charAt(0)}
          </div>
          <div>
            <span className={styles.espaceEtiquette}>{ENTITY_TYPE_LABELS[user.entityType || user.sellerType] ? libelleOu(t, `entite.${user.entityType || user.sellerType}`, ENTITY_TYPE_LABELS[user.entityType || user.sellerType]) : t("tb.partenaire")}</span>
            <h1 className={styles.headerTitle}>{t("tb.titre")}</h1>
            <p className={styles.headerSub}>{t("tb.bienvenue")} <strong>{user.firstName} {user.lastName}</strong></p>
          </div>
        </div>
        <div className={styles.headerRight}>
          {newOrdersCount > 0 && (
            <button className={styles.alertBadge} onClick={() => { setActiveTab("commandes"); setOrderFilter("new"); }}>
              <Bell size={16} aria-hidden="true" /> {t(newOrdersCount > 1 ? "tb.nouvelles" : "tb.nouvelles1", { n: newOrdersCount })}
            </button>
          )}
          {waitingCount > 0 && (
            <button className={styles.warningBadge} onClick={() => { setActiveTab("commandes"); setOrderFilter("validate"); }}>
              <Hourglass size={16} aria-hidden="true" /> {t("tb.enAttenteN", { n: waitingCount })}
            </button>
          )}
          <button className={styles.refreshBtn} onClick={handleRefresh} disabled={refreshing} aria-label={t("tb.actualiser")}>
            <RefreshCw size={16} aria-hidden="true" style={{ animation: refreshing ? "spin .8s linear infinite" : "none" }} />
          </button>
          {!isIndividualSeller && (
            <Link to="/partner-fleet-import" className={`${styles.headerLink} ${styles.headerLinkImport}`}>
              <FileSpreadsheet size={16} aria-hidden="true" /> {t("tb.importer")}
            </Link>
          )}
          {/* Outils Pro (un seul espace partenaire, 01/01/2027) : les outils
              sont des onglets de Mon espace, après la séparation de la barre ;
              ce bouton ouvre le premier. Visible par TOUS les partenaires :
              chaque outil montre ce qu'il contient et ce qui l'ouvre. */}
          {/* « Ma formule » vit dans Mon compte, et là seulement (lot 3 du
              23/12/2026 ; doublon retiré de l'espace partenaire le 31/12/2026). */}
          <button type="button" className={`${styles.headerLink} ${styles.headerLinkPro}`} onClick={() => setActiveTab(outilsProMetier[0] || "statistiques")}>
            <Star size={16} aria-hidden="true" /> {t("tb.outilsPro")}
          </button>
          <Link to="/vendor" className={styles.btnPrimary}>{t("tb.nouvelleAnnonce")}</Link>
        </div>
      </header>

      {/* ── Statut de vérification ────────────────────────────────────────────
          Un partenaire bloqué par KYC/certification (voir createVehicle) n'avait
          aucune indication proactive dans son propre espace — seulement une
          erreur 403 au moment de publier. Manque réel trouvé en audit. */}
      {/* Validation du partenaire (2026-10-09) : pièces exigées selon son
          métier et son entité, calculées par le serveur. */}
      {/* L'offre Fondateur ne dispense d'aucune pièce (15/12/2026) : le bandeau
          vaut pour tous les partenaires. */}
      <BandeauValidation token={token} styles={styles} publicationOuverte={!!user.peutPublier} carteDemarrageVisible={activeTab === "dashboard"} />
      <BandeauActivation token={token} styles={styles} partenaire={user?.role === "partenaire"} />

      {/* ══ NAVIGATION ════════════════════════════════════════════════════ */}
      <nav className={styles.nav} ref={barreOnglets}>
        {[
          { id: "dashboard",    Icone: LayoutDashboard, label: t("tb.o.dashboard"), count: aTraiterCount || null, alert: aTraiterCount || null },
          { id: "commandes",    Icone: ClipboardList, label: t("tb.o.commandes"), count: stats.totalOrders,    alert: newOrdersCount },
          // Vente par demande d'essai — leads apportés par VIT AUTO (docs/vente-demande-essai.md §15)
          { id: "opportunites", Icone: Target, label: t("tb.o.opportunites"), count: opportunitesEnAttente || null, alert: opportunitesEnAttente || null },
          { id: "annonces",     Icone: estUniquementLoisirs(user) ? Sailboat : estUniquementPieces(user) ? Wrench : CarFront, label: t("tb.o.annonces"), count: estUniquementLoisirs(user) ? myActivities.length : estUniquementPieces(user) ? myParts.length : ongletsMetier.chauffeurSeul ? myDrivers.length : ongletsMetier.libelles === LIBELLES_PAR_METIER.exportateur ? mesAnnoncesExport.length : stats.totalVehicles },
          !isIndividualSeller && { id: "entreprises",  Icone: Building2, label: t("tb.o.entreprises") },
          { id: "calendrier",   Icone: CalendarDays, label: t("tb.o.calendrier") },
          { id: "clients",      Icone: Users, label: t("tb.o.clients"), count: outils.ferme("fichierClients") ? null : analytics?.topClients?.length || null, verrouille: outils.ferme("fichierClients") },
          { id: "documents",    Icone: FileText, label: t("tb.o.documents") },
          { id: "finances",     Icone: Wallet, label: t("tb.o.finances"), count: invoices.filter((i) => ["pending", "partially_paid", "overdue"].includes(i.status)).length || null },
          { id: "reservations", Icone: Ticket, label: t("tb.o.reservations"), alert: myPersonalBookings.filter((b) => b.status === "waiting_client_validation").length || null },
        ].filter(Boolean)
          // Onglets du métier (src/constants/espacePartenaire.js) ; un onglet
          // hors métier qui a une demande en attente reste affiché.
          .filter((o) => ongletsMetier.visibles.has(o.id) || o.alert > 0 || o.id === activeTab)
          .map((o) => ({ ...o, label: ongletsMetier.libelles[o.id] ? libelleOu(t, `tb.om.${ongletsMetier.metier}.${o.id}`, ongletsMetier.libelles[o.id]) : o.label }))
          .map((onglet) => { const { id, Icone, label, count, alert, verrouille } = onglet; return (
          <button key={id}
            className={[styles.navTab, activeTab === id ? styles.navTabActive : ""].join(" ")}
            onClick={() => setActiveTab(id)}>
            <Icone size={16} aria-hidden="true" /> {label}
            {verrouille && <Lock size={12} aria-label={t("vrp.pro")} style={{ opacity: 0.6 }} />}
            {count !== null && count !== undefined && count > 0 && (
              <span className={alert > 0 ? styles.navBadgeAlert : styles.navBadge}>{alert > 0 ? alert : count}</span>
            )}
          </button>
        ); })}
        {/* ── Groupe « Outils Pro » (01/01/2027) : anciennes pages « Ma flotte »
            et « Outils Pro ». Cadenas = formule qui l'ouvre ; l'onglet reste
            ouvrable et montre ce qu'il contient. */}
        <span className={styles.navGroupe} aria-hidden="true">{t("opx.groupe")}</span>
        {[
          { id: "prospects",    Icone: Target,     verrou: "maFlotte" },
          { id: "vitrine",      Icone: Store,      verrou: "maFlotte" },
          { id: "statistiques", Icone: BarChart3,  verrou: "statistiques" },
          { id: "equipe",       Icone: UsersRound, verrou: "multiUtilisateurs" },
          { id: "api",          Icone: KeyRound,   verrou: "accesApi" },
          { id: "assistance",   Icone: LifeBuoy },
        ].filter((o) => outilsProMetier.includes(o.id) || o.id === activeTab).map((outil) => { const { id, Icone, verrou } = outil; return (
          <button key={id} data-groupe="outils-pro"
            className={[styles.navTab, activeTab === id ? styles.navTabActive : ""].join(" ")}
            onClick={() => setActiveTab(id)}>
            <Icone size={16} aria-hidden="true" /> {t(`opx.o.${id}`)}
            {verrou && outils.ferme(verrou) && <Lock size={12} aria-label={t(outils.planRequis(verrou) === "exportateur" ? "vrp.premium" : "vrp.pro")} style={{ opacity: 0.6 }} />}
          </button>
        ); })}
      </nav>

      {/* ══ GROUPE OUTILS PRO ═════════════════════════════════════════════ */}
      {ONGLETS_OUTILS_PRO.includes(activeTab) && (
        <div className={styles.tabContent}>
          <Suspense fallback={<p className={styles.loadingMsg}>{t("pro.chargement")}</p>}>
            <OutilsProEspace onglet={activeTab} />
          </Suspense>
        </div>
      )}

      {/* ══ TAB : DASHBOARD ═══════════════════════════════════════════════ */}
      {activeTab === "dashboard" && (
        <div className={styles.tabContent}>
          {/* Lot D2 (22/12/2026) : tout ce qui attend une réponse, en tête. */}
          <ATraiter token={token}
            cleRafraichir={allOrders.map((o) => `${o.id}:${o.status}`).join(",")}
            onAccepterReservation={handleConfirm}
            onRefuserReservation={(id) => setRejectModal(id)}
            onOuvrirOnglet={setActiveTab}
            onCompte={setATraiterCount}
            toastSuccess={toastSuccess} toastError={toastError} />
          {/* Le lien de vitrine, en tête : c'est ce qu'un partenaire vient
              chercher pour l'envoyer à un client, et il n'existait nulle part
              avant le 2026-09-25. */}
          {/* Une seule liste « Démarrer comme partenaire » (2026-12-01), en
              tête tant qu'il reste quelque chose à faire ; disparaît ensuite. */}
          <DemarragePartenaire token={token} user={user} nbAnnonces={(stats.totalVehicles || 0) + (myActivities?.length || 0) + (myParts?.length || 0) + (myDrivers?.length || 0) + mesAnnoncesExport.length} />
          {/* Chauffeur : ses missions d'abord (2026-12-10). */}
          <MissionsChauffeur orders={allOrders} onAccepter={handleConfirm}
            onStatut={(o, cible) => (cible === "preparing" ? handlePrepare(o.id) : handleInProgress(o.id))}
            onOuvrir={(id) => handleGerer({ id })} onDiscuter={handleContactClient} />
          {/* Pas de « Ma vitrine » pour l'administrateur : son lien n'est pas celui
              d'un partenaire (31/12/2026) — il partage depuis Comptes › Vitrine. */}
          {user?.role !== "admin" && <VitrinePartage />}
          {/* KPIs */}
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard} style={{ borderTopColor: "#1e3a6e" }}>
              <div className={styles.kpiIcon} style={{ background: "#eef1f8", color: "#1e3a6e" }}><ClipboardList size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue}>{stats.totalOrders}</div>
                <div className={styles.kpiLabel}>{t("tb.k.total")}</div>
              </div>
            </div>
            <div className={styles.kpiCard} style={{ borderTopColor: "#f59e0b" }}>
              <div className={styles.kpiIcon} style={{ background: "#fffbeb", color: "#d97706" }}><Hourglass size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue} style={{ color: "#d97706" }}>{stats.pending}</div>
                <div className={styles.kpiLabel}>{t("tb.k.nouvelles")}</div>
              </div>
            </div>
            <div className={styles.kpiCard} style={{ borderTopColor: "#2563eb" }}>
              <div className={styles.kpiIcon} style={{ background: "#dbeafe", color: "#2563eb" }}><Rocket size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue} style={{ color: "#2563eb" }}>{stats.active}</div>
                <div className={styles.kpiLabel}>{t("tb.k.enCours")}</div>
              </div>
            </div>
            <div className={styles.kpiCard} style={{ borderTopColor: "#059669" }}>
              <div className={styles.kpiIcon} style={{ background: "#d1fae5", color: "#059669" }}><Flag size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue} style={{ color: "#059669" }}>{stats.completed}</div>
                <div className={styles.kpiLabel}>{t("tb.k.terminees")}</div>
              </div>
            </div>
            <div className={styles.kpiCard} style={{ borderTopColor: "#059669" }}>
              <div className={styles.kpiIcon} style={{ background: "#d1fae5", color: "#059669" }}><Banknote size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue} style={{ color: "#059669", fontSize: stats.montants.length > 1 ? ".95rem" : "1.1rem" }} data-testid="kpi-revenus-nets">
                  {stats.montants.map((x) => <div key={x.devise}>{fmtResa({ devise: x.devise }, x.net)}</div>)}
                </div>
                <div className={styles.kpiLabel}>{t("tb.k.revenus")}</div>
              </div>
            </div>
            <div className={styles.kpiCard} style={{ borderTopColor: "#1e3a6e" }}>
              <div className={styles.kpiIcon} style={{ background: "#eef1f8", color: "#1e3a6e" }}><CarFront size={20} aria-hidden="true" /></div>
              <div className={styles.kpiBody}>
                <div className={styles.kpiValue}>{stats.approved}<span style={{ fontSize: ".8rem", color: "#9ca3af" }}>/{stats.totalVehicles}</span></div>
                <div className={styles.kpiLabel}>{t("tb.k.actives")}</div>
              </div>
            </div>
          </div>

          {/* Alertes */}
          {newOrdersCount > 0 && (
            <div className={styles.alertBox} onClick={() => { setActiveTab("commandes"); setOrderFilter("new"); }}>
              <span className={styles.alertBoxIcon}><Bell size={16} aria-hidden="true" /></span>
              <div>
                <strong>{t(newOrdersCount > 1 ? "tb.al.nouvelles" : "tb.al.nouvelles1", { n: newOrdersCount })}</strong>
                <p>{t("tb.al.cliquez")}</p>
              </div>
              <span className={styles.alertBoxArrow}>→</span>
            </div>
          )}
          {waitingCount > 0 && (
            <div className={styles.alertBox} style={{ borderColor: "#fde68a", background: "#fffbeb" }} onClick={() => { setActiveTab("commandes"); setOrderFilter("validate"); }}>
              <span className={styles.alertBoxIcon}><Hourglass size={16} aria-hidden="true" /></span>
              <div>
                <strong>{t(waitingCount > 1 ? "tb.al.validation" : "tb.al.validation1", { n: waitingCount })}</strong>
                <p>{t("tb.al.clientDoit")}</p>
              </div>
              <span className={styles.alertBoxArrow}>→</span>
            </div>
          )}

          {/* Analytique : tendance mensuelle, occupation, top véhicules */}
          {analytics && (analytics.monthlyRevenue.length > 0 || (analytics.monthlyParDevise || []).length > 0 || analytics.topVehicles.length > 0) && (
            <div className={styles.dashSection}>
              <div className={styles.dashSectionHeader}>
                <h3><TrendingUp size={16} aria-hidden="true" /> {t("tb.analytique")}</h3>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  {analytics.fleetSize > 0 && (
                    <span style={{ fontSize: ".8rem", fontWeight: 700, color: analytics.occupancyRate >= 60 ? "#059669" : analytics.occupancyRate >= 30 ? "#d97706" : "#dc2626" }}>
                      {t("tb.occupation", { n: analytics.occupancyRate })}
                    </span>
                  )}
                  {analytics.avgResponseTimeMinutes != null && (
                    <span style={{ fontSize: ".8rem", fontWeight: 700, color: analytics.avgResponseTimeMinutes <= 15 ? "#059669" : analytics.avgResponseTimeMinutes <= 25 ? "#d97706" : "#dc2626" }}>
                      <Timer size={16} aria-hidden="true" /> {t("tb.tempsReponse", { n: analytics.avgResponseTimeMinutes })}
                    </span>
                  )}
                </div>
              </div>

              {(analytics.monthlyRevenue.length > 0 || (analytics.monthlyParDevise || []).length > 0) && (
                <div style={{ display: "flex", alignItems: "flex-end", gap: 10, minHeight: 110, padding: "8px 4px 0", marginBottom: 8 }} data-testid="analytique-mois">
                  {(() => {
                    // Barres à l'échelle de la devise principale ; les autres
                    // devises du mois sont écrites sous le montant principal,
                    // jamais additionnées ni converties.
                    const autres = analytics.monthlyParDevise || [];
                    const moisListe = [...new Set([...analytics.monthlyRevenue, ...autres].map((m) => m.month))].sort();
                    const maxRev = Math.max(...analytics.monthlyRevenue.map((m) => m.revenue), 1);
                    return moisListe.map((mois) => {
                      const p = analytics.monthlyRevenue.find((m) => m.month === mois);
                      const lignes = [...(p ? [p] : []), ...autres.filter((m) => m.month === mois)];
                      return (
                        <div key={mois} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                          {lignes.map((m) => (
                            <span key={m.devise} style={{ fontSize: ".7rem", color: "#64748b", fontWeight: 700, textAlign: "center", overflowWrap: "anywhere" }}>{fmtResa({ devise: m.devise || analytics.devise }, m.revenue)}</span>
                          ))}
                          <div style={{ width: "100%", height: Math.max(4, Math.round(((p?.revenue || 0) / maxRev) * 70)), background: "linear-gradient(180deg,#1e3a6e,#0f1b3f)", borderRadius: "6px 6px 0 0" }} />
                          <span style={{ fontSize: ".68rem", color: "#94a3b8" }}>{mois.slice(5)}/{mois.slice(2, 4)}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}

              {analytics.topVehicles.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <strong style={{ fontSize: ".8rem", color: "#334155" }}><Trophy size={16} aria-hidden="true" /> {t("tb.rentables")}</strong>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {analytics.topVehicles.map((v, i) => (
                      <div key={`${v.vehicleId}-${v.devise}`} style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem", padding: "5px 0", borderBottom: i < analytics.topVehicles.length - 1 ? "1px solid #f1f5f9" : "none" }}>
                        <span>{v.title}</span>
                        <strong>{fmtResa({ devise: v.devise || analytics.devise }, v.revenue)} <span style={{ color: "#94a3b8", fontWeight: 500 }}>{t(v.count > 1 ? "tb.locations" : "tb.locations1", { n: v.count })}</span></strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Commandes récentes */}
          <div className={styles.dashSection}>
            <div className={styles.dashSectionHeader}>
              <h3>{t("tb.recentes")}</h3>
              <button className={styles.viewAllBtn} onClick={() => setActiveTab("commandes")}>{t("tb.voirToutes")}</button>
            </div>
            {allOrders.slice(0, 5).map((order) => {
              const bst = badgeStatut(order, t);
              return (
                <div key={order.id} className={styles.miniOrderRow} onClick={() => { setGererModalId(order.id); }}>
                  <div className={styles.miniOrderDot} style={{ background: bst.dot }} />
                  <div className={styles.miniOrderMain}>
                    <span className={styles.miniOrderRef}>{order.reference || `#${String(order.id).slice(-6)}`}</span>
                    <span className={styles.miniOrderClient}>{order.firstName} {order.lastName}</span>
                  </div>
                  <div className={styles.miniOrderRight}>
                    <span className={styles.miniOrderStatus} style={{ background: bst.bg, color: bst.color }}>{bst.label}</span>
                    <span className={styles.miniOrderDate}>{fmtDate(order.createdAt, lang)}</span>
                  </div>
                </div>
              );
            })}
            {allOrders.length === 0 && <p className={styles.emptyMsg}>{t("tb.aucuneCmd")}</p>}
          </div>
        </div>
      )}

      {/* ══ TAB : COMMANDES ═══════════════════════════════════════════════ */}
      {activeTab === "commandes" && (
        <div className={styles.tabContent}>
          <MissionsChauffeur orders={allOrders} onAccepter={handleConfirm}
            onStatut={(o, cible) => (cible === "preparing" ? handlePrepare(o.id) : handleInProgress(o.id))}
            onOuvrir={(id) => handleGerer({ id })} onDiscuter={handleContactClient} />
          {/* Toolbar */}
          <div className={styles.ordersToolbar}>
            <div className={styles.filterTabs}>
              {[
                { v: "all",       c: stats.totalOrders },
                { v: "new",       c: stats.pending,  alert: true },
                { v: "active",    c: stats.active },
                { v: "validate",  c: stats.waiting, alert: true },
                { v: "done",      c: stats.completed },
                { v: "cancelled", c: null },
              ].map(({ v, c, alert }) => (
                <button key={v}
                  className={[styles.filterTab, orderFilter === v ? styles.filterTabActive : "", alert && c > 0 ? styles.filterTabAlert : ""].join(" ")}
                  onClick={() => setOrderFilter(v)}>
                  {t(`tb.f.${v}`)} {c !== null && c !== undefined && <span>{c}</span>}
                </button>
              ))}
            </div>
            {businesses.length > 1 && (
              <select
                value={filterBusinessId}
                onChange={(e) => setFilterBusinessId(e.target.value)}
                title={t("tb.filtrerEnt")}
                style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: ".82rem" }}
              >
                <option value="">{t("tb.toutesEnt")}</option>
                {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
              </select>
            )}
            <input type="search" className={styles.searchInput} placeholder={t("tb.rechercher")}
              value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>

          {filteredOrders.length === 0 ? (
            <div className={styles.emptyFull}>
              <div className={styles.emptyIcon}><MailOpen size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucuneCommande")}</h3>
              <p>{t("tb.apparaitront")}</p>
            </div>
          ) : (
            <div className={styles.orderCards}>
              {filteredOrders.map((order) => {
                const bst     = badgeStatut(order, t);
                const kyc     = KYC_CFG[order.clientInfo?.kycStatus];
                const isNew   = ["À confirmer","pending"].includes(order.status);
                const isAbsent = order.status === "client_absent";
                const subT    = getOrderSubType(order);
                const wfCard  = ORDER_WORKFLOWS[subT] || ORDER_WORKFLOWS.location_agence;
                // Étapes du workflow pour mini-progress bar
                const stepStatuses = wfCard.steps.map(s => s.s);
                const curStepIdx   = stepStatuses.indexOf(displayStatus(subT, order.status));
                const progressPct  = curStepIdx >= 0 ? Math.round((curStepIdx / (stepStatuses.length - 1)) * 100) : 0;

                return (
                  <div key={order.id} className={[
                    styles.orderCard,
                    isNew    ? styles.orderCardNew    : "",
                    isAbsent ? styles.orderCardAbsent : "",
                  ].filter(Boolean).join(" ")}>

                    {/* ── Header carte ── */}
                    <div className={styles.orderCardHeader}>
                      <div className={styles.orderCardRef}>
                        <span className={styles.orderRefCode}>{order.reference || `#${String(order.id).slice(-6)}`}</span>
                        <span className={styles.orderTypePill} style={{ background: wfCard.color + "18", color: wfCard.color }}>
                          {wfTexte(t, subT, "badge", wfCard.badge)}
                        </span>
                      </div>
                      <span className={styles.orderStatusBadge} style={{ background: bst.bg, color: bst.color }}>{bst.label}</span>
                    </div>

                    {/* ── Barre de progression workflow ── */}
                    {!isNew && !["cancelled","disputed","transaction_not_concluded"].includes(order.status) && (
                      <div className={styles.orderProgressBar}>
                        <div className={styles.orderProgressFill} style={{ width: `${progressPct}%`, background: wfCard.color }} />
                      </div>
                    )}

                    <div className={styles.orderCardBody}>
                      <div className={styles.orderCardVehicle}>{order.vehicleName || t("tb.vehicule")}</div>

                      {/* Client + KYC + contacts */}
                      <div className={styles.orderClientRow}>
                        <div className={styles.orderClientAvatar}>{(order.firstName || "?").charAt(0)}</div>
                        <div className={styles.orderClientInfo}>
                          <strong>{order.firstName} {order.lastName}</strong>
                          {kyc && <span className={styles.orderKycBadge} style={{ background: kyc.bg, color: kyc.color }}><Ico e={kyc.icon} /> {libKyc(t, order.clientInfo?.kycStatus)}</span>}
                          {order.clientVerification?.idNumber && (
                            <span style={{ fontSize:".72rem", color:"#64748b", fontFamily:"monospace" }}>
                              <IdCard size={16} aria-hidden="true" /> {(order.clientVerification.idType||"").toUpperCase()} {order.clientVerification.idNumber}
                            </span>
                          )}
                        </div>
                        <div className={styles.orderClientContacts}>
                          {order.phone && <a href={`tel:${order.phone}`} className={styles.contactBtn} title={t("tb.appeler")}><Phone size={16} aria-hidden="true" /></a>}
                          {order.phone && <a href={`https://wa.me/${order.phone?.replace(/[\s+-]/g,"")}`} target="_blank" rel="noopener noreferrer" className={styles.contactBtn} title="WhatsApp"><MessageCircle size={16} aria-hidden="true" /></a>}
                          <button type="button" className={styles.contactBtn} title={t("tb.messageVit")} onClick={() => handleContactClient(order.id)} disabled={contactingOrder === order.id}><MessageSquare size={16} aria-hidden="true" /></button>
                          {/* Accès direct aux documents joints par le client à CETTE
                              réservation (pièce d'identité, permis) : ils n'étaient
                              atteignables qu'en ouvrant « Gérer » puis en faisant
                              défiler la fiche. Le partenaire n'a jamais à les
                              redemander au client. */}
                          <button type="button" className={styles.contactBtn} title={t("tb.docsClient")}
                            onClick={() => handleGerer(order)}><FileText size={16} aria-hidden="true" /></button>
                        </div>
                      </div>

                      {/* Détails adaptés au sous-type */}
                      <div className={styles.orderCardDetails}>
                        {(subT==="location_agence"||subT==="location_domicile") && <>
                          <div className={styles.orderDetailItem}>
                            <span><CalendarDays size={16} aria-hidden="true" /></span>
                            <span>{fmtDate(order.startDate||order.location?.startDate, lang)} → {fmtDate(order.endDate||order.location?.endDate, lang)} · {t("tb.joursCourt", { n: order.days||order.location?.days||"?" })}</span>
                          </div>
                          {subT==="location_domicile" && (order.pickupAddress||order.pickupLocation||order.location?.pickupLocation) && (
                            <div className={styles.orderDetailItem}><span><MapPin size={16} aria-hidden="true" /></span><span>{order.pickupAddress||order.pickupLocation||order.location?.pickupLocation}</span></div>
                          )}
                        </>}
                        {subT==="vente" && (
                          <div className={styles.orderDetailItem}>
                            <span><CalendarDays size={16} aria-hidden="true" /></span>
                            <span>{t("tb.rdv", { d: fmtDate(order.preferredDate||order.essai?.preferredDate, lang) })} {(order.preferredTime||order.essai?.preferredTime) ? t("tb.rdvA", { h: order.preferredTime||order.essai?.preferredTime }) : ""}</span>
                          </div>
                        )}
                        {subT==="chauffeur" && <>
                          <div className={styles.orderDetailItem}><span><CalendarDays size={16} aria-hidden="true" /></span><span>{fmtDate(order.chauffeur?.date||order.startDate, lang)} · {libelleDureeChauffeur(order.chauffeur)}</span></div>
                          {order.chauffeur?.lieuDepart && <div className={styles.orderDetailItem}><span><Rocket size={16} aria-hidden="true" /></span><span>{order.chauffeur.lieuDepart} → {order.chauffeur?.destination||"?"}</span></div>}
                        </>}
                        {subT==="piece" && <>
                          <div className={styles.orderDetailItem}><span><Wrench size={16} aria-hidden="true" /></span><span>{order.piece?.quantity||1} × {fmtResa(order, order.piece?.unitPrice||0)} · {order.piece?.saleMode==="import" ? t("tb.importation") : t("tb.enStock")}</span></div>
                          <div className={styles.orderDetailItem}><span><Truck size={16} aria-hidden="true" /></span><span>{order.piece?.delivery?.ville} ({order.piece?.delivery?.country}){order.piece?.tracking?.trackingNumber ? t("tb.suivi", { n: order.piece.tracking.trackingNumber }) : ""}</span></div>
                        </>}
                        {subT==="leasing" && <>
                          <div className={styles.orderDetailItem}><span><Banknote size={16} aria-hidden="true" /></span><span>{t("tb.apport", { m: fmtResa(order, order.leasing?.apportInitial||0), d: order.leasing?.duree||"?" })}</span></div>
                        </>}
                        {subT==="import_export" && (
                          <div className={styles.orderDetailItem}><span><Globe size={16} aria-hidden="true" /></span><span>{t("tb.ie", { d: fmtDate(order.createdAt, lang) })}</span></div>
                        )}
                        <div className={styles.orderDetailItem}><span><Mail size={16} aria-hidden="true" /></span><span>{t("tb.recue", { d: fmtDateTime(order.createdAt, lang) })}</span></div>
                      </div>

                      {/* Montants */}
                      <div className={styles.orderCardFinance}>
                        <div className={styles.orderFinItem}>
                          <span>{t("tb.totalClient")}</span>
                          <strong>{fmtResa(order, order.montantTotal||order.total||0)}</strong>
                        </div>
                        <div className={styles.orderFinItem}>
                          <span>{t("tb.votreNet")}</span>
                          <strong style={{ color:"#059669" }}>{fmtResa(order, order.partnerPayout||Math.max((order.montantTotal||order.total||0)*(1-(activeCommRates[order.type]??0.15))-SERVICE_FEE,0))}</strong>
                        </div>
                        <div className={styles.orderFinItem}>
                          <span>{t("tb.paiement")}</span>
                          <strong style={{ color:order.isPaid?"#059669":"#d97706" }}>{order.isPaid?t("tb.paye"):t("tb.enAttente")}</strong>
                        </div>
                      </div>
                    </div>

                    {/* Actions carte */}
                    <div className={styles.orderCardActions}>
                      <button className={styles.btnGerer} onClick={() => handleGerer(order)}><Settings size={16} aria-hidden="true" /> {t("tb.gerer")}</button>
                      {isNew && <>
                        <button className={styles.btnAcceptSmall} onClick={() => handleConfirm(order.id)}><CheckCircle2 size={16} aria-hidden="true" /> {t("tb.accepter")}</button>
                        <button className={styles.btnRefuseSmall} onClick={() => setRejectModal(order.id)}>✕</button>
                      </>}
                      {isAbsent && order.phone && (
                        <a href={`https://wa.me/${order.phone?.replace(/[\s+-]/g,"")}`} target="_blank" rel="noopener noreferrer" className={styles.btnWhatsAppSmall}><MessageCircle size={16} aria-hidden="true" /> {t("tb.recontacter")}</a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══ TAB : ANNONCES ════════════════════════════════════════════════ */}
      {activeTab === "annonces" && (
        <div className={styles.tabContent}>
          {/* Secteurs du compte : ce qu'il publie, ce qu'il voit, et la
              demande d'ajout (validée par l'administration, cumul selon le
              plan). Chaque section ci-dessous n'apparaît que si le compte
              couvre son secteur — ou s'il lui reste d'anciennes annonces à
              gérer. Le serveur applique la même règle (SECTEUR_REQUIS). */}
          <div className={styles.sectionToolbar}>
            <h2 className={styles.sectionTitle}><Compass size={16} aria-hidden="true" /> {t("tb.secteurs")}</h2>
          </div>
          <div style={{ marginBottom: 28 }}>
            <PartnerSectors />
          </div>

          {exporte && (
            <div style={{ marginBottom: 28 }}>
              <div className={styles.sectionToolbar}>
                <h2 className={styles.sectionTitle}><Globe size={16} aria-hidden="true" /> {t("tb.export", { n: mesAnnoncesExport.length })}</h2>
                <Link to="/importer-dashboard" className={styles.btnPrimary}>{t("tb.gererExport")}</Link>
              </div>
              <p className={styles.emptyMsg} style={{ margin: 0, textAlign: "left" }}>
                {mesAnnoncesExport.length > 0
                  ? t("tb.exportTxt")
                  : t("tb.exportVide")}
              </p>
            </div>
          )}

          {(couvreSecteur(user, "loueur", "vendeur") || filteredVehicles.length > 0) && (<>
          <div className={styles.sectionToolbar}>
            <h2 className={styles.sectionTitle}>{t("tb.mesVehicules", { n: filteredVehicles.length })}</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {selectedVehicleIds.size > 0 && (
                <>
                  <button className={styles.btnSecondary} disabled={bulkUpdating} onClick={handleBulkAdjustPrice}>
                    <DollarSign size={16} aria-hidden="true" /> {t("tb.ajusterPrix", { n: selectedVehicleIds.size })}
                  </button>
                  {selectionLocation.length > 0 && (
                    <button className={styles.btnSecondary} disabled={bulkUpdating}
                      onClick={() => setConditionsLot(conditionsLot ? null : { caution: "", instantBook: "inchange", duree: "" })}>
                      <Shield size={15} aria-hidden="true" /> {t("tb.conditionsLoc", { n: selectionLocation.length })}
                    </button>
                  )}
                  <button className={styles.btnSecondary} disabled={bulkUpdating} onClick={() => handleBulkTogglePause(true)}>
                    <Pause size={15} aria-hidden="true" /> {t("tb.pause")}
                  </button>
                  <button className={styles.btnSecondary} disabled={bulkUpdating} onClick={() => handleBulkTogglePause(false)}>
                    ▶️ {t("tb.reprendre")}
                  </button>
                  <button className={styles.btnDanger} disabled={bulkDeleting} onClick={handleBulkDeleteVehicles}>
                    <Trash2 size={16} aria-hidden="true" /> {t("tb.supprSel", { n: selectedVehicleIds.size })}
                  </button>
                </>
              )}
              <select className={styles.selectFilter} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                {["all", "approved", "pending", "rejected"].map((v) => <option key={v} value={v}>{t(`tb.s.${v}`)}</option>)}
              </select>
              <Link to="/vendor" className={styles.btnPrimary}>{t("tb.nouvelleAnnonce")}</Link>
            </div>
          </div>

          {conditionsLot && selectionLocation.length > 0 && (
            <div role="group" aria-label={t("tb.condAria")}
              style={{ border: "1.5px solid #dbe2ef", borderRadius: 12, padding: "14px 16px", marginBottom: 14, background: "#f8fafc" }}>
              <p style={{ margin: "0 0 10px", fontSize: ".85rem", color: "#334155" }}>
                {t("tb.condTxt", { n: selectionLocation.length })}
              </p>
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: ".8rem", fontWeight: 600 }}>
                  {t("tb.caution", { d: deviseConditionsLot })}
                  <input type="number" min="0" inputMode="numeric" value={conditionsLot.caution} placeholder={t("tb.exemple", { v: 5000 })}
                    onChange={(e) => setConditionsLot({ ...conditionsLot, caution: e.target.value })}
                    style={{ minHeight: 40, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: 140 }} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: ".8rem", fontWeight: 600 }}>
                  {t("tb.instant")}
                  <select value={conditionsLot.instantBook} onChange={(e) => setConditionsLot({ ...conditionsLot, instantBook: e.target.value })}
                    style={{ minHeight: 40, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}>
                    <option value="inchange">{t("tb.inchange")}</option>
                    <option value="oui">{t("tb.activer")}</option>
                    <option value="non">{t("tb.desactiver")}</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: ".8rem", fontWeight: 600 }}>
                  {t("tb.dureeMin")}
                  <input type="number" min="1" max="365" step="1" inputMode="numeric" value={conditionsLot.duree} placeholder={t("tb.exemple", { v: 2 })}
                    onChange={(e) => setConditionsLot({ ...conditionsLot, duree: e.target.value })}
                    style={{ minHeight: 40, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: 110 }} />
                </label>
                <button className={styles.btnPrimary} disabled={bulkUpdating} onClick={handleBulkConditions}>{t("tb.appliquer")}</button>
                <button className={styles.btnSecondary} disabled={bulkUpdating} onClick={() => setConditionsLot(null)}>{t("tb.annuler")}</button>
              </div>
            </div>
          )}

          {filteredVehicles.length > 0 && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", color: "#64748b", marginBottom: 10, cursor: "pointer" }}>
              <input type="checkbox"
                checked={selectedVehicleIds.size > 0 && selectedVehicleIds.size === filteredVehicles.length}
                onChange={(e) => setSelectedVehicleIds(e.target.checked ? new Set(filteredVehicles.map((v) => v.id || v._id)) : new Set())} />
              {t("tb.toutSel")}
            </label>
          )}

          {filteredVehicles.length === 0 ? (
            <div className={styles.emptyFull}>
              <div className={styles.emptyIcon}><Car size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucuneAnnonce")}</h3>
              <p>{t("tb.publiezPremiere")}</p>
              <Link to="/vendor" className={styles.btnPrimary} style={{ display: "inline-flex", marginTop: 12 }}>{t("tb.publierAnnonce")}</Link>
            </div>
          ) : (
            <div className={styles.vehicleGrid}>
              {filteredVehicles.map((vehicle) => {
                const vid  = vehicle.id || vehicle._id;
                const sc   = { approved: { l: t("tb.v.approved"), c: "#059669", bg: "#d1fae5" }, pending: { l: t("tb.v.pending"), c: "#d97706", bg: "#fef3c7" }, rejected: { l: t("tb.v.rejected"), c: "#dc2626", bg: "#fee2e2" } }[vehicle.status || "pending"];
                // La date d'expiration fait foi : `isActive` n'est jamais repassé
                // à false à l'échéance (aucune tâche ne le fait), si bien que le
                // badge « En vedette » restait allumé à vie sur une mise en avant
                // terminée depuis des mois.
                const isBoosted = subscription?.boosts?.some((b) =>
                  b.isActive
                  && String(b.vehicle) === String(vid)
                  && (!b.endDate || new Date(b.endDate) > new Date())
                );
                const orderCount = allOrders.filter((b) => String(b.vehicleId) === String(vid)).length;
                return (
                  <div key={vid} className={[styles.vehicleCard, isBoosted ? styles.vehicleCardBoosted : ""].join(" ")} style={{ position: "relative" }}>
                    <input type="checkbox" checked={selectedVehicleIds.has(vid)} onChange={() => toggleVehicleSelect(vid)}
                      style={{ position: "absolute", top: 10, left: 10, zIndex: 2, width: 18, height: 18, cursor: "pointer" }} />
                    {isBoosted && <div className={styles.boostBadge}><Star size={16} aria-hidden="true" /> {t("tb.vedette")}</div>}
                    <div className={styles.vehicleImgWrap}>
                      {vehicle.image ? <img src={vehicle.image} alt={vehicle.name} className={styles.vehicleImg} /> : <div className={styles.vehicleImgPlaceholder}><Car size={16} aria-hidden="true" /></div>}
                    </div>
                    <div className={styles.vehicleCardBody}>
                      <div className={styles.vehicleCardTop}>
                        <h3 className={styles.vehicleName}>{vehicle.name === "Véhicule" ? t("tb.vehicule") : vehicle.name}</h3>
                        <span className={styles.vehicleStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      {vehicle.manuallyPaused && (
                        <span style={{ display: "inline-block", marginBottom: 6, background: "#f1f5f9", color: "#64748b", fontSize: ".72rem", fontWeight: 800, padding: "2px 8px", borderRadius: 999 }}>
                          <Pause size={14} aria-hidden="true" /> {t("tb.enPause")}
                        </span>
                      )}
                      {vehicle.validationScore != null && (
                        <div className={styles.scoreBar}>
                          <div className={styles.scoreBarFill} style={{ width: `${vehicle.validationScore}%`, background: vehicle.validationScore >= 65 ? "#10b981" : vehicle.validationScore >= 40 ? "#f59e0b" : "#ef4444" }} />
                          <span className={styles.scoreBarLabel}>{vehicle.validationScore}/100</span>
                        </div>
                      )}
                      <div className={styles.vehicleTags}>
                        {vehicle.mode && <span className={styles.vTag}>{vehicle.mode === "Acheter" ? t("search.modeBuy") : vehicle.mode === "Louer" ? t("search.modeRent") : vehicle.mode}</span>}
                        {vehicle.type && <span className={styles.vTag}>{vehicle.type === "Voiture" ? t("tb.voiture") : libelleOu(t, `bodyType.${vehicle.type}`, vehicle.type)}</span>}
                        {vehicle.fuel && <span className={styles.vTag}>{libelleVehicule(t, CLE_CARBURANT, vehicle.fuel)}</span>}
                      </div>
                      <div className={styles.vehiclePrice}>
                        {vehicle.pricePerDay ? t("tb.parJour", { p: prixDuPartenaire(vehicle, "pricePerDay", "pricePerDayEntered") }) : vehicle.buyPrice ? prixDuPartenaire(vehicle, "buyPrice", "priceForSaleEntered") : "—"}
                        {vehicle.pricePerDay && vehicle.pricePerWeek > 0 && <span style={{ marginLeft: 8, fontSize: ".78rem", fontWeight: 600, color: "#64748b" }}>{t("tb.parSem", { p: prixDuPartenaire(vehicle, "pricePerWeek", "pricePerWeekEntered") })}</span>}
                        {vehicle.pricePerDay && vehicle.pricePerMonth > 0 && <span style={{ marginLeft: 8, fontSize: ".78rem", fontWeight: 600, color: "#64748b" }}>{t("tb.parMois", { p: prixDuPartenaire(vehicle, "pricePerMonth", "pricePerMonthEntered") })}</span>}
                        {(vehicle.promotions || []).filter((r) => r.active).map((r, i) => (
                          <span key={i} style={{ marginLeft: 8, background: "#fee2e2", color: "#dc2626", fontSize: "0.72rem", fontWeight: 800, padding: "2px 8px", borderRadius: 999 }}>
                            {r.type === "percent" ? `-${r.value}%` : `-${fmtXOF(r.value)}`}{r.minDays > 1 ? t("tb.des", { n: r.minDays }) : ""}
                          </span>
                        ))}
                      </div>
                      {orderCount > 0 && (
                        <button className={styles.vehicleOrderCount} onClick={() => { setActiveTab("commandes"); setOrderFilter("all"); setSearchQuery(vehicle.name || ""); }}>
                          <ClipboardList size={16} aria-hidden="true" /> {t(orderCount > 1 ? "tb.commandesN" : "tb.commandes1", { n: orderCount })}
                        </button>
                      )}
                    </div>
                    {/* Actions sur deux niveaux (refonte 2026-12-01) : sept boutons de
                        couleurs différentes s'empilaient sur deux ou trois lignes. */}
                    <div className={styles.vehicleCardActions}>
                      <div className={styles.actionsPrincipales}>
                        <button className={styles.btnModifier} onClick={() => handleOpenEdit(vehicle)}><Pencil size={15} aria-hidden="true" /> {t("tb.modifier")}</button>
                        <Link to={`/vehicle/${vid}`} className={styles.btnSecondary}>{t("tb.voir")}</Link>
                        <button className={styles.btnCorbeille} onClick={() => handleDeleteVehicle(vid)} aria-label={t("tb.supprAnnonce")} title={t("tb.supprAnnonce")}><Trash2 size={16} aria-hidden="true" /></button>
                      </div>
                      <div className={styles.outilsAnnonce}>
                        <button className={styles.btnOutil} onClick={() => handleOpenPromo(vehicle)}>
                          <Tag size={14} aria-hidden="true" /> {(vehicle.promotions || []).some((r) => r.active) ? t("tb.promosActives") : t("tb.promo")}{outils.ferme("promotions") && <> <Lock size={12} role="img" aria-label={t("tb.verrouille")} /></>}
                        </button>
                        {/* `type` porte la CATÉGORIE du véhicule après normalizeVehicle (VehicleContext) ;
                            le type d'annonce est dans `listingType`. Testé sur `type`, ce
                            bouton n'est apparu à AUCUN partenaire depuis sa création. */}
                        {vehicle.listingType === "location" && (
                          <button className={styles.btnOutil} onClick={() => handleOpenSeasonal(vehicle)}>
                            <CalendarDays size={14} aria-hidden="true" /> {(vehicle.seasonalRates || []).some((r) => r.active) ? t("tb.saisonsActives") : t("tb.saisonniers")}{outils.ferme("tarifsSaisonniers") && <> <Lock size={12} role="img" aria-label={t("tb.verrouille")} /></>}
                          </button>
                        )}
                        <button className={styles.btnOutil} onClick={() => handleOpenMaintenance(vehicle)}><Wrench size={14} aria-hidden="true" /> {t("tb.journal")}{outils.ferme("journalVehicule") && <> <Lock size={12} role="img" aria-label={t("tb.verrouille")} /></>}</button>
                        {/* Actif même paiements fermés : la demande ne prélève
                            rien, elle part au support qui l'active. */}
                        {/* Application iOS/Android : seule la mise en avant INCLUSE
                            dans le plan (gratuite) reste proposée — aucun achat. */}
                        {!isBoosted && (achatsNumeriquesPermis() || includedBoosts?.restants > 0) && (
                          <button
                            className={`${styles.btnOutil} ${styles.btnOutilBoost}`}
                            onClick={() => { setBoostTier(includedBoosts?.restants > 0 || !achatsNumeriquesPermis() ? TIER_BOOST_INCLUS : "30d"); setBoostPromoCode(""); setBoostModal({ vehicleId: vid, title: vehicle.name || vehicle.title }); }}
                            disabled={boostTarget === vid}
                            title={!paymentsOpen ? PAYMENTS_DISABLED_NOTICE : undefined}
                          >
                            <Rocket size={14} aria-hidden="true" /> {boostTarget === vid ? "…" : t("tb.booster")}
                          </button>
                        )}
                      </div>
                    </div>
                    {(vehicle.validationErrors || []).map((e, i) => <p key={i} className={styles.validErr}><XCircle size={16} aria-hidden="true" /> {e}</p>)}
                  </div>
                );
              })}
            </div>
          )}

          </>)}

          {/* Chauffeurs — secteur Chauffeur uniquement */}
          {(couvreSecteur(user, "chauffeur") || myDrivers.length > 0) && (<>
          <div id="mes-chauffeurs" className={styles.sectionToolbar} style={{ marginTop: 32, scrollMarginTop: 80 }}>
            <h2 className={styles.sectionTitle}>{t("tb.mesChauffeurs", { n: myDrivers.length })}</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {selectedDriverIds.size > 0 && (
                <button className={styles.btnDanger} disabled={bulkDeleting} onClick={handleBulkDeleteDrivers}>
                  <Trash2 size={16} aria-hidden="true" /> {t("tb.supprSel", { n: selectedDriverIds.size })}
                </button>
              )}
              <button type="button" className={styles.btnSecondary} onClick={telechargerModeleChauffeurs}><FileText size={16} aria-hidden="true" /> {t("tb.modeleCsv")}</button>
              <label className={styles.btnSecondary} style={{ cursor: drvImportBusy ? "wait" : "pointer", margin: 0 }}>
                {drvImportBusy ? t("tb.importEnCours") : t("tb.importerFichier")}
                <input type="file" accept=".csv,.xlsx" hidden disabled={drvImportBusy} aria-label={t("tbc.importer")} onChange={(e) => { importerChauffeurs(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <Link to="/vendor" className={styles.btnPrimary}>{t("tb.ajouter")}</Link>
            </div>
          </div>
          {drvImportResult && (
            <div role="status" style={{ background: drvImportResult.aCompleter?.length ? "#fffbeb" : "#f0fdf4", border: `1.5px solid ${drvImportResult.aCompleter?.length ? "#fde68a" : "#bbf7d0"}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: ".85rem" }}>
              <strong>{t("tbc.resultat", { l: drvImportResult.lignes, c: drvImportResult.creees, p: drvImportResult.publiees ?? 0 })}</strong>
              {drvImportResult.creees > (drvImportResult.publiees ?? 0) && <p style={{ margin: "6px 0 0", color: "#475569" }}>{t("tbc.enAttente")}</p>}
              {drvImportResult.aCompleter?.length > 0 && (<>
                <p style={{ margin: "6px 0 4px", color: "#92400e" }}>{pluriel(t, "tba.aCompleter", drvImportResult.aCompleter.length)}</p>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                  {drvImportResult.aCompleter.slice(0, 30).map((l) => (
                    <li key={l.ligne} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ flex: "1 1 220px", minWidth: 0, color: "#78350f" }}>
                        <strong>{t("tba.ligneTitre", { n: l.ligne, titre: l.titre || "—" })}</strong> — {(l.manques || []).join(" · ")}
                      </span>
                      {l.brouillon && (
                        <button type="button" className={styles.btnSecondary} style={{ minHeight: 44 }} onClick={() => publierChauffeurImporte(l)}>{t("fi.r.publierLigne")}</button>
                      )}
                    </li>
                  ))}
                </ul>
                {drvImportResult.aCompleter.length > 30 && <p style={{ margin: "6px 0 0" }}>{t("tb.etAutres", { n: drvImportResult.aCompleter.length - 30 })}</p>}
              </>)}
              <button type="button" onClick={() => setDrvImportResult(null)} style={{ marginTop: 6, background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: ".8rem", minHeight: 44 }}>{t("tb.fermer")}</button>
            </div>
          )}

          {/* Alerte expiration permis — vérifiée aux points de blocage (KYC,
              réservation, publication) mais jamais signalée proactivement dans
              le dashboard. Manque réel trouvé en audit. */}
          {myDrivers.length > 0 && user.driverLicenseOcr?.expiryDate && (() => {
            const expiry = new Date(user.driverLicenseOcr.expiryDate);
            const daysLeft = Math.ceil((expiry - new Date()) / 86400000);
            if (daysLeft > 30) return null;
            const expired = daysLeft < 0;
            return (
              <div style={{ marginBottom: 14, padding: "10px 16px", background: expired ? "#fef2f2" : "#fffbeb", border: `1.5px solid ${expired ? "#fca5a5" : "#fde68a"}`, borderRadius: 10, fontSize: ".85rem", color: expired ? "#991b1b" : "#92400e" }}>
                {expired
                  ? t("tb.permisExpire", { d: expiry.toLocaleDateString(localeDe(lang)) })
                  : t(daysLeft > 1 ? "tb.permisBientot" : "tb.permisBientot1", { d: expiry.toLocaleDateString(localeDe(lang)), n: daysLeft })}
              </div>
            );
          })()}

          {driverLoading ? <p className={styles.loadingMsg}>{t("tb.chargement")}</p> : myDrivers.length === 0 ? (
            <div className={styles.emptyFull} style={{ padding: "28px 20px" }}>
              <div className={styles.emptyIcon}><IdCard size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucunChauffeur")}</h3>
              <p>{t("tb.ajoutChauffeur")}</p>
            </div>
          ) : (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", color: "#64748b", marginBottom: 10, cursor: "pointer" }}>
                <input type="checkbox"
                  checked={selectedDriverIds.size > 0 && selectedDriverIds.size === myDrivers.length}
                  onChange={(e) => setSelectedDriverIds(e.target.checked ? new Set(myDrivers.map((d) => d._id)) : new Set())} />
                {t("tb.toutSel")}
              </label>
              <div className={styles.vehicleGrid}>
              {myDrivers.map((drv) => {
                // Fallback nécessaire : "archived" (statut posé lors de la suppression
                // du compte propriétaire, Driver.js enum) n'était mappé nulle part —
                // bug de fragilité trouvé en audit, aurait fait planter tout l'onglet.
                const sc = { approved: { l: t("tb.d.approved"), c: "#059669", bg: "#d1fae5" }, pending: { l: t("tb.v.pending"), c: "#d97706", bg: "#fef3c7" }, rejected: { l: t("tb.v.rejected"), c: "#dc2626", bg: "#fee2e2" } }[drv.status || "pending"]
                  || { l: drv.status || "—", c: "#64748b", bg: "#f1f5f9" };
                return (
                  <div key={drv._id} className={styles.vehicleCard} style={{ position: "relative" }}>
                    <input type="checkbox" checked={selectedDriverIds.has(drv._id)} onChange={() => toggleDriverSelect(drv._id)}
                      style={{ position: "absolute", top: 10, left: 10, zIndex: 2, width: 18, height: 18, cursor: "pointer" }} />
                    <div className={styles.vehicleImgWrap} style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", fontSize: "3rem", height: 120 }}>
                      {drv.profilePhoto ? <img src={drv.profilePhoto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <IdCard size={16} aria-hidden="true" />}
                    </div>
                    <div className={styles.vehicleCardBody}>
                      <div className={styles.vehicleCardTop}>
                        <h3 className={styles.vehicleName}>{drv.firstName} {drv.lastName}</h3>
                        <span className={styles.vehicleStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      <div className={styles.vehicleTags}>
                        {drv.zone && <span className={styles.vTag}>{drv.zone}</span>}
                        {drv.permisCategorie?.length > 0 && <span className={styles.vTag}>{t("tb.permis", { c: (Array.isArray(drv.permisCategorie) ? drv.permisCategorie : [drv.permisCategorie]).join(", ") })}</span>}
                      </div>
                      {drv.nombreAvis > 0 && (
                        <div style={{ fontSize: ".82rem", color: "#d97706", fontWeight: 700, marginTop: 4 }}>
                          <Star size={16} aria-hidden="true" /> {drv.noteMoyenne?.toFixed(1)} <span style={{ color: "#94a3b8", fontWeight: 500 }}>{t("tb.avis", { n: drv.nombreAvis })}</span>
                        </div>
                      )}
                      {drv.missionsTotal > 0 && (
                        <div style={{ fontSize: ".78rem", color: "#64748b", marginTop: 2 }}>{t(drv.missionsTotal > 1 ? "tb.missions" : "tb.missions1", { n: drv.missionsTotal })}</div>
                      )}
                      {(() => {
                        // Tous les tarifs renseignés (2026-12-25) : un chauffeur
                        // à l'heure ou au mois voyait « Tarif non renseigné ».
                        const px = (m) => (drv.prixDevise ? formatLiteral(m, drv.prixDevise) : fmtXOF(m));
                        const parts = [["tarifHeure", t("tb.u.heure")], ["tarifDemiJournee", t("tb.u.demi")], ["tarif", t("tb.u.jour")], ["tarifMois", t("tb.u.mois")]]
                          .filter(([k]) => Number(drv[k]) > 0).map(([k, u]) => `${px(drv[k])} / ${u}`);
                        if (drv.forfaitTransfert?.actif && Number(drv.forfaitTransfert.prix) > 0) parts.push(t("tb.transfert", { p: px(drv.forfaitTransfert.prix) }));
                        return parts.length
                          ? <div className={styles.vehiclePrice}>{parts.join(" · ")}</div>
                          : <button type="button" className={styles.btnSecondary} style={{ color: "#dc2626", marginTop: 4 }} onClick={() => openDriverEdit(drv)}>{t("tb.aucunTarif")}</button>;
                      })()}
                      {drv.status === "rejected" && drv.rejectionReason && (
                        <div style={{ fontSize: ".78rem", color: "#dc2626", marginTop: 4 }}>{t("tb.motif", { m: drv.rejectionReason })}</div>
                      )}
                    </div>
                    <div className={styles.vehicleCardActions}>
                      <button className={styles.btnSecondary} onClick={() => openDriverEdit(drv)}><Pencil size={16} aria-hidden="true" /> {t("tb.modifier")}</button>
                      <button className={styles.btnSecondary} onClick={() => { setBlackoutModal(drv); setBlackoutForm({ start: "", end: "", reason: "" }); }}><Ban size={16} aria-hidden="true" /> {t("tb.conges")}</button>
                      <button className={styles.btnDanger} onClick={() => { if (confirm(t("tb.supprProfilConf"))) { fetch(`/api/drivers/${drv._id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).then(async (res) => { if (!res.ok) { const data = await res.json().catch(() => ({})); toastError(data.message || t("tb.supprProfilKo")); return; } toastSuccess(t("tb.profilSuppr")); setMyDrivers((p) => p.filter((d) => d._id !== drv._id)); }).catch(() => toastError(t("tb.profilReseauKo"))); } }}>{t("tb.supprimer")}</button>
                    </div>
                  </div>
                );
              })}
              </div>
            </>
          )}
          </>)}

          {/* Activités (section OTHERS — Quad, Surf, Montgolfière, Jetski, Jet
              privé, Bateau...) */}
          {(couvreSecteur(user, "loisirs") || myActivities.length > 0) && (<>
          <div className={styles.sectionToolbar} style={{ marginTop: 32 }}>
            <h2 className={styles.sectionTitle}><Sailboat size={16} aria-hidden="true" /> {t("tb.mesActivites", { n: myActivities.length })}</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" className={styles.btnSecondary} onClick={telechargerModeleActivites}><FileText size={16} aria-hidden="true" /> {t("tb.modeleCsv")}</button>
              <label className={styles.btnSecondary} style={{ cursor: actImportBusy ? "wait" : "pointer", margin: 0 }}>
                {actImportBusy ? t("tb.importEnCours") : t("tb.importerFichier")}
                <input type="file" accept=".csv,.xlsx" hidden disabled={actImportBusy} aria-label={t("tba.importer")} onChange={(e) => { importerActivites(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <Link to="/vendor/submit-activity" className={styles.btnPrimary}>{t("tb.ajouter")}</Link>
            </div>
          </div>
          {actImportResult && (
            <div role="status" style={{ background: actImportResult.aCompleter?.length ? "#fffbeb" : "#f0fdf4", border: `1.5px solid ${actImportResult.aCompleter?.length ? "#fde68a" : "#bbf7d0"}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: ".85rem" }}>
              <strong>{t("tba.resultat", { c: actImportResult.creees, l: actImportResult.lignes })}</strong>
              {actImportResult.aCompleter?.length > 0 && (<>
                <p style={{ margin: "6px 0 4px", color: "#92400e" }}>{pluriel(t, "tba.aCompleter", actImportResult.aCompleter.length)}</p>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                  {actImportResult.aCompleter.slice(0, 30).map((l) => (
                    <li key={l.ligne} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ flex: "1 1 220px", minWidth: 0, color: "#78350f" }}>
                        <strong>{t("tba.ligneTitre", { n: l.ligne, titre: l.titre || "—" })}</strong> — {(l.manques || []).join(" · ")}
                      </span>
                      {l.brouillon && (
                        <button type="button" className={styles.btnSecondary} style={{ minHeight: 44 }} onClick={() => publierActiviteImportee(l)}>{t("fi.r.publierLigne")}</button>
                      )}
                    </li>
                  ))}
                </ul>
                {actImportResult.aCompleter.length > 30 && <p style={{ margin: "6px 0 0" }}>{t("tb.etAutres", { n: actImportResult.aCompleter.length - 30 })}</p>}
              </>)}
              <button type="button" onClick={() => setActImportResult(null)} style={{ marginTop: 6, background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: ".8rem", minHeight: 44 }}>{t("tb.fermer")}</button>
            </div>
          )}

          {activityLoading ? <p className={styles.loadingMsg}>{t("tb.chargement")}</p> : myActivities.length === 0 ? (
            <div className={styles.emptyFull} style={{ padding: "28px 20px" }}>
              <div className={styles.emptyIcon}><Sailboat size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucuneActivite")}</h3>
              <p>{t("tb.publiezActivite")}</p>
            </div>
          ) : (
            <div className={styles.vehicleGrid}>
              {myActivities.map((act) => {
                const sc = { approved: { l: t("tb.a.approved"), c: "#059669", bg: "#d1fae5" }, pending: { l: t("tb.v.pending"), c: "#d97706", bg: "#fef3c7" }, rejected: { l: t("tb.a.rejected"), c: "#dc2626", bg: "#fee2e2" }, archived: { l: t("tb.a.archived"), c: "#64748b", bg: "#f1f5f9" } }[act.status || "pending"]
                  || { l: act.status || "—", c: "#64748b", bg: "#f1f5f9" };
                return (
                  <div key={act._id} className={styles.vehicleCard}>
                    <div className={styles.vehicleImgWrap} style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", fontSize: "3rem", height: 120 }}>
                      {act.thumbnail || act.images?.[0] ? <img src={act.thumbnail || act.images[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Sailboat size={16} aria-hidden="true" />}
                    </div>
                    <div className={styles.vehicleCardBody}>
                      <div className={styles.vehicleCardTop}>
                        <h3 className={styles.vehicleName}>{act.title}</h3>
                        <span className={styles.vehicleStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      <div className={styles.vehicleTags}>
                        <span className={styles.vTag}>{act.activityType}</span>
                        {act.ville && <span className={styles.vTag}>{act.ville}</span>}
                        {act.essaiDisponible && <span className={styles.vTag}><Sprout size={16} aria-hidden="true" /> {t("tb.essai")}</span>}
                      </div>
                      <div className={styles.vehiclePrice}>
                        {act.price ? t(act.priceUnit === "per_session" ? "tb.parSortie" : "tb.parPers", { p: act.prixDevise ? formatLiteral(act.price, act.prixDevise) : fmtXOF(act.price) }) : t("tb.prixNon")}
                      </div>
                      {act.status === "rejected" && act.rejectionReason && (
                        <div style={{ fontSize: ".78rem", color: "#dc2626", marginTop: 4 }}>{t("tb.motif", { m: act.rejectionReason })}</div>
                      )}
                    </div>
                    <div className={styles.vehicleCardActions}>
                      <button className={styles.btnSecondary} onClick={() => openActivityEdit(act)}><Pencil size={16} aria-hidden="true" /> {t("tb.modifier")}</button>
                      <button className={styles.btnSecondary}
                        onClick={() => {
                          fetch(`/api/activities/${act._id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ manuallyPaused: !act.manuallyPaused }),
                          }).then(async (res) => {
                            if (!res.ok) { toastError(t("tb.majKo")); return; }
                            const data = await res.json();
                            setMyActivities((p) => p.map((a) => (a._id === act._id ? (data.activity || data) : a)));
                          }).catch(() => toastError(t("tb.reseauKo")));
                        }}>
                        {act.manuallyPaused ? <><Play size={15} aria-hidden="true" /> {t("tb.reactiver")}</> : <><Pause size={15} aria-hidden="true" /> {t("tb.pause")}</>}
                      </button>
                      <button className={styles.btnSecondary} onClick={() => { setActivityBlackoutModal(act); setActivityBlackoutForm({ start: "", end: "", reason: "" }); }}><Ban size={16} aria-hidden="true" /> {t("tb.conges")}</button>
                      <button className={styles.btnDanger} onClick={() => { if (confirm(t("tb.supprAnnonceConf"))) { fetch(`/api/activities/${act._id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).then(async (res) => { if (!res.ok) { const data = await res.json().catch(() => ({})); toastError(data.message || t("tb.supprAnnonceKo")); return; } toastSuccess(t("tb.activiteSuppr")); setMyActivities((p) => p.filter((a) => a._id !== act._id)); }).catch(() => toastError(t("tb.annonceReseauKo"))); } }}>{t("tb.supprimer")}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </>)}

          {/* Pièces détachées (secteur « pièces ») */}
          {(couvreSecteur(user, "pieces") || myParts.length > 0) && (<>
          <div className={styles.sectionToolbar} style={{ marginTop: 32 }}>
            <h2 className={styles.sectionTitle}><Wrench size={16} aria-hidden="true" /> {t("tb.mesPieces", { n: myParts.length })}</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" className={styles.btnSecondary} onClick={telechargerModelePieces}><FileText size={16} aria-hidden="true" /> {t("tb.modeleCsv")}</button>
              <label className={styles.btnSecondary} style={{ cursor: partImportBusy ? "wait" : "pointer", margin: 0 }}>
                {partImportBusy ? t("tb.importEnCours") : t("tb.importerFichier")}
                <input type="file" accept=".csv,.xlsx" hidden disabled={partImportBusy} onChange={(e) => { importerPieces(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <Link to="/vendor/submit-part" className={styles.btnPrimary}>{t("tb.ajouter")}</Link>
            </div>
          </div>
          {partImportResult && (
            <div style={{ background: partImportResult.erreurs?.length ? "#fffbeb" : "#f0fdf4", border: `1.5px solid ${partImportResult.erreurs?.length ? "#fde68a" : "#bbf7d0"}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: ".85rem" }}>
              <strong>{t("tb.importRes", { c: partImportResult.crees, l: partImportResult.lignes })}</strong>
              {partImportResult.erreurs?.length > 0 && (
                <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 8, color: "#92400e" }}>
                  {partImportResult.erreurs.slice(0, 30).map((e) => (
                    <li key={e.ligne} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ flex: "1 1 220px", minWidth: 0 }}>{t("tb.ligne", { n: e.ligne, m: e.message })}</span>
                      {/* Lot I3 (31/12) : la ligne refusée ouvre le formulaire de pièce pré-rempli. */}
                      {e.brouillon && (
                        <button type="button" className={styles.btnSecondary} style={{ minHeight: 44 }} onClick={() => publierPieceImportee(e)}>{t("fi.r.publierLigne")}</button>
                      )}
                    </li>
                  ))}
                  {partImportResult.erreurs.length > 30 && <li>{t("tb.etAutres", { n: partImportResult.erreurs.length - 30 })}</li>}
                </ul>
              )}
              <button type="button" onClick={() => setPartImportResult(null)} style={{ marginTop: 6, background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: ".8rem", minHeight: 44 }}>{t("tb.fermer")}</button>
            </div>
          )}
          {partLoading ? <p className={styles.loadingMsg}>{t("tb.chargement")}</p> : myParts.length === 0 ? (
            <div className={styles.emptyFull} style={{ padding: "28px 20px" }}>
              <div className={styles.emptyIcon}><Wrench size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucunePiece")}</h3>
              <p>{t("tb.publiezPiece")}</p>
            </div>
          ) : (
            <div className={styles.vehicleGrid}>
              {myParts.map((part) => {
                const sc = { approved: { l: t("tb.a.approved"), c: "#059669", bg: "#d1fae5" }, pending: { l: t("tb.v.pending"), c: "#d97706", bg: "#fef3c7" }, rejected: { l: t("tb.a.rejected"), c: "#dc2626", bg: "#fee2e2" }, archived: { l: t("tb.a.archived"), c: "#64748b", bg: "#f1f5f9" } }[part.status || "pending"]
                  || { l: part.status || "—", c: "#64748b", bg: "#f1f5f9" };
                return (
                  <div key={part._id} className={styles.vehicleCard}>
                    <div className={styles.vehicleImgWrap} style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", fontSize: "3rem", height: 120 }}>
                      {part.thumbnail || part.images?.[0] ? <img src={part.thumbnail || part.images[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (PART_CATEGORY_ICONS[part.category] || <Package size={16} aria-hidden="true" />)}
                    </div>
                    <div className={styles.vehicleCardBody}>
                      <div className={styles.vehicleCardTop}>
                        <h3 className={styles.vehicleName}>{part.title}</h3>
                        <span className={styles.vehicleStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      <div className={styles.vehicleTags}>
                        <span className={styles.vTag}>{libelleOu(t, `part.${part.category}`, PART_CATEGORY_LABELS[part.category] || part.category)}</span>
                        <span className={styles.vTag}>{part.saleMode === "import" ? t("tb.importationMaj") : t("tb.enStockMaj")}</span>
                        {part.reference && <span className={styles.vTag}>{t("tb.ref", { r: part.reference })}</span>}
                        {part.stock != null && <span className={styles.vTag} style={part.stock === 0 ? { color: "#dc2626" } : undefined}>{t("tb.stockN", { n: part.stock })}</span>}
                        {part.ventes > 0 && <span className={styles.vTag}>{t("tb.vendues", { n: part.ventes })}</span>}
                      </div>
                      <div className={styles.vehiclePrice}>{part.price ? t("tb.parUnite", { p: part.prixDevise ? formatLiteral(part.price, part.prixDevise) : fmtXOF(part.price) }) : t("tb.prixNon")}</div>
                      {part.status === "rejected" && part.rejectionReason && (
                        <div style={{ fontSize: ".78rem", color: "#dc2626", marginTop: 4 }}>{t("tb.motif", { m: part.rejectionReason })}</div>
                      )}
                    </div>
                    <div className={styles.vehicleCardActions}>
                      <button className={styles.btnSecondary} onClick={() => openPartEdit(part)}><Pencil size={16} aria-hidden="true" /> {t("tb.modifier")}</button>
                      <button className={styles.btnSecondary}
                        onClick={() => {
                          fetch(`/api/parts/${part._id}`, {
                            method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ manuallyPaused: !part.manuallyPaused }),
                          }).then(async (res) => {
                            if (!res.ok) { toastError(t("tb.majKo")); return; }
                            const data = await res.json();
                            setMyParts((p) => p.map((x) => (x._id === part._id ? (data.part || data) : x)));
                          }).catch(() => toastError(t("tb.reseauKo")));
                        }}>
                        {part.manuallyPaused ? <><Play size={15} aria-hidden="true" /> {t("tb.reactiver")}</> : <><Pause size={15} aria-hidden="true" /> {t("tb.pause")}</>}
                      </button>
                      <button className={styles.btnDanger} onClick={() => { if (confirm(t("tb.supprAnnonceConf"))) { fetch(`/api/parts/${part._id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).then(async (res) => { const data = await res.json().catch(() => ({})); if (!res.ok) { toastError(data.message || t("tb.supprAnnonceKo")); return; } toastSuccess(data.archived ? t("tb.archivee") : t("tb.annonceSuppr")); if (data.archived) loadMyParts(); else setMyParts((p) => p.filter((x) => x._id !== part._id)); }).catch(() => toastError(t("tb.annonceReseauKo"))); } }}>{t("tb.supprimer")}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </>)}

          {/* Propositions d'embauche CDD/CDI reçues (voir DriverEmployment.jsx côté client) — secteur Chauffeur */}
          {(couvreSecteur(user, "chauffeur") || employmentRequests.length > 0) && (<>
          <div className={styles.sectionToolbar} style={{ marginTop: 32 }}>
            <h2 className={styles.sectionTitle}><Briefcase size={16} aria-hidden="true" /> {t("tb.embauche", { n: employmentRequests.filter((r) => r.status === "pending").length })}</h2>
          </div>
          {employmentLoading ? <p className={styles.loadingMsg}>{t("tb.chargement")}</p> : employmentRequests.length === 0 ? (
            <div className={styles.emptyFull} style={{ padding: "28px 20px" }}>
              <div className={styles.emptyIcon}><Briefcase size={16} aria-hidden="true" /></div>
              <h3>{t("tb.aucuneProp")}</h3>
              <p>{t("tb.propTxt")}</p>
            </div>
          ) : (
            <div className={styles.vehicleGrid}>
              {employmentRequests.map((reqm) => {
                const sc = { pending: { l: t("tb.v.pending"), c: "#d97706", bg: "#fef3c7" }, accepted: { l: t("tb.e.accepted"), c: "#059669", bg: "#d1fae5" }, declined: { l: t("tb.e.declined"), c: "#dc2626", bg: "#fee2e2" }, cancelled: { l: t("tb.e.cancelled"), c: "#64748b", bg: "#f1f5f9" } }[reqm.status];
                return (
                  <div key={reqm._id} className={styles.vehicleCard}>
                    <div className={styles.vehicleCardBody}>
                      <div className={styles.vehicleCardTop}>
                        <h3 className={styles.vehicleName}>{reqm.contractType?.toUpperCase()} — {reqm.driver?.firstName} {reqm.driver?.lastName}</h3>
                        <span className={styles.vehicleStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      <div className={styles.vehicleTags}>
                        <span className={styles.vTag}>{reqm.employer?.firstName} {reqm.employer?.lastName}</span>
                        {reqm.employer?.phone && <span className={styles.vTag}>{reqm.employer.phone}</span>}
                      </div>
                      <div className={styles.vehiclePrice}>{t("tb.salaireMois", { p: formatLiteral(reqm.proposedSalary, reqm.currency || "USD") })}</div>
                      <p style={{ margin: "6px 0 0", fontSize: ".78rem", color: "#64748b" }}>
                        {t("tb.debut", { d: reqm.startDate ? new Date(reqm.startDate).toLocaleDateString(localeDe(lang)) : "—" })}
                        {reqm.endDate && t("tb.fin", { d: new Date(reqm.endDate).toLocaleDateString(localeDe(lang)) })}
                      </p>
                      {reqm.workSchedule && <p style={{ margin: "2px 0 0", fontSize: ".78rem", color: "#64748b" }}><Clock size={16} aria-hidden="true" /> {reqm.workSchedule}</p>}
                      {reqm.missionDescription && <p style={{ margin: "4px 0 0", fontSize: ".82rem", color: "#374151" }}>{reqm.missionDescription}</p>}
                    </div>
                    {reqm.status === "pending" && (
                      <div className={styles.vehicleCardActions}>
                        <button className={styles.btnPrimary} disabled={employmentDeclining === reqm._id}
                          onClick={() => respondToEmployment(reqm._id, "accept")}>{t("tb.accepter")}</button>
                        <button className={styles.btnDanger} disabled={employmentDeclining === reqm._id}
                          onClick={() => { const reason = prompt(t("tb.motifRefus")) || ""; respondToEmployment(reqm._id, "decline", reason); }}>{t("tb.refuser")}</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </>)}
        </div>
      )}

      {/* ══ TAB : MES ENTREPRISES ═════════════════════════════════════════ */}
      {activeTab === "entreprises" && (
        <div className={styles.tabContent}>
          <PartnerBusinessManager />
        </div>
      )}

      {/* ══ TAB : MES OPPORTUNITÉS (demandes d'essai) ═══════════════════════ */}
      {activeTab === "opportunites" && (
        <div className={styles.tabContent}>
          <PartnerOpportunities businessId={filterBusinessId} />
        </div>
      )}

      {/* ══ TAB : CALENDRIER ══════════════════════════════════════════════ */}
      {activeTab === "calendrier" && (
        <div className={styles.tabContent}>
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", fontWeight: 800, color: "#0f1b3f" }}><CalendarDays size={16} aria-hidden="true" /> {t("op.cal.titre")}</h2>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "#64748b" }}>
              {t("op.cal.txt")}
            </p>
          </div>
          <PartnerCalendar bookings={allOrders} />
        </div>
      )}

      {/* ══ TAB : CLIENTS ═════════════════════════════════════════════════ */}
      {activeTab === "clients" && (
        <div className={styles.tabContent}>
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", fontWeight: 800, color: "#0f1b3f" }}><Users size={16} aria-hidden="true" /> {t("op.cli.titre")}</h2>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "#64748b" }}>
              {t("op.cli.txt")}
            </p>
          </div>

          {/* Onglet Clients au Pro (découpage des formules, 31/12/2026). */}
          {outils.ferme("fichierClients") ? (
            <VerrouPanneau planRequis={outils.planRequis("fichierClients")} titre={t("vrp.clients.titre")} texte={t("vrp.clients.texte")}
              contenu={[t("vrp.clients.c1"), t("vrp.clients.c2"), t("vrp.clients.c3"), t("vrp.clients.c4")]} />
          ) : (<>
          {/* ── Faire noter les clients servis hors du site (2026-12-06) ── */}
          <InviterAvis token={token} />

          {/* ── Auto-acceptation des clients fiables ─────────────────────── */}
          <div className={styles.sectionCard} style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong style={{ fontSize: ".92rem" }}><Zap size={16} aria-hidden="true" /> {t("op.cli.auto")}</strong>
                <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#64748b", maxWidth: 480 }}>
                  {t("op.cli.autoTxt")}
                </p>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={autoAccept.enabled} disabled={autoAcceptSaving}
                  onChange={(e) => saveAutoAccept({ ...autoAccept, enabled: e.target.checked })} />
                <span style={{ fontSize: ".85rem", fontWeight: 700, color: autoAccept.enabled ? "#059669" : "#94a3b8" }}>
                  {autoAccept.enabled ? t("op.cli.active") : t("op.cli.inactive")}
                </span>
              </label>
            </div>
            {autoAccept.enabled && (
              <div style={{ display: "flex", gap: 20, marginTop: 14, flexWrap: "wrap" }}>
                <label style={{ fontSize: ".82rem", color: "#334155" }}>
                  {t("op.cli.noteMin")}
                  <select value={autoAccept.minRating} disabled={autoAcceptSaving}
                    onChange={(e) => saveAutoAccept({ ...autoAccept, minRating: Number(e.target.value) })}
                    style={{ display: "block", marginTop: 4, padding: "6px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0" }}>
                    {[3, 3.5, 4, 4.5, 5].map((n) => <option key={n} value={n}>{n}+</option>)}
                  </select>
                </label>
                <label style={{ fontSize: ".82rem", color: "#334155" }}>
                  {t("op.cli.avisMin")}
                  <select value={autoAccept.minReviews} disabled={autoAcceptSaving}
                    onChange={(e) => saveAutoAccept({ ...autoAccept, minReviews: Number(e.target.value) })}
                    style={{ display: "block", marginTop: 4, padding: "6px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0" }}>
                    {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}+</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>

          {!analytics?.topClients?.length ? (
            <div className={styles.emptyFull}>
              <div className={styles.emptyIcon}><Users size={16} aria-hidden="true" /></div>
              <h3>{t("op.cli.aucun")}</h3>
              <p>{t("op.cli.aucunTxt")}</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {analytics.topClients.map((c, i) => (
                <div key={c.clientId || c.email || i} className={styles.sectionCard} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: ".9rem" }}>{c.firstName} {c.lastName}</strong>
                    {c.totalBookings > 1 && <span style={{ marginLeft: 8, background: "#eef1f8", color: "#0f1b3f", fontSize: ".72rem", fontWeight: 800, padding: "2px 8px", borderRadius: 999 }}><Repeat size={16} aria-hidden="true" /> {t("op.cli.regulier")}</span>}
                    <div style={{ display: "flex", gap: 14, marginTop: 4, fontSize: ".8rem", color: "#64748b" }}>
                      {c.email && <a href={`mailto:${c.email}`} style={{ color: "#64748b" }}><Mail size={16} aria-hidden="true" /> {c.email}</a>}
                      {c.phone && <a href={`tel:${c.phone}`} style={{ color: "#64748b" }}><Phone size={16} aria-hidden="true" /> {c.phone}</a>}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: ".85rem", fontWeight: 800 }}>{t(c.totalBookings > 1 ? "op.cli.cmd" : "op.cli.cmd1", { n: c.totalBookings })}</div>
                    <div style={{ fontSize: ".78rem", color: "#059669" }}>{t("op.cli.net", { p: c.depensesParDevise?.length ? fmtParDevise(c.depensesParDevise, (d) => d.montant) : fmtResa({ devise: c.devise || analytics.devise }, c.totalSpent) })}</div>
                    <div style={{ fontSize: ".72rem", color: "#94a3b8" }}>{t("op.cli.derniere", { d: new Date(c.lastBookingAt).toLocaleDateString(localeDe(lang)) })}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          </>)}
        </div>
      )}

      {/* ══ TAB : FINANCES ════════════════════════════════════════════════ */}
      {/* ══ TAB : DOCUMENTS PRO (contrats et factures du partenaire, 2026-11-30) ══ */}
      {activeTab === "documents" && (<>
        {/* Pièces du dossier partenaire (lot D) : distinctes des documents
            commerciaux ci-dessous (contrats, factures). */}
        <p className={styles.tabContent} style={{ paddingBottom: 0 }}>
          <Link to="/vendor/dossier" className={styles.btnSecondary}><FileText size={16} aria-hidden="true" /> {t("op.doc.dossier")}</Link>
        </p>
        <EspaceDocuments token={token} />
      </>)}

      {activeTab === "finances" && (
        <div className={styles.tabContent}>
          {businesses.length > 1 && (
            <div style={{ marginBottom: 14 }}>
              <select
                value={filterBusinessId}
                onChange={(e) => setFilterBusinessId(e.target.value)}
                title={t("tb.filtrerEnt")}
                style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: ".82rem" }}
              >
                <option value="">{t("tb.toutesEnt")}</option>
                {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
              </select>
            </div>
          )}
          {/* Résumé financier */}
          <div className={styles.finSummary}>
            <div className={styles.finSummaryCard}>
              <span className={styles.finSummaryLabel}>{t("op.fin.brut")}</span>
              <span className={styles.finSummaryValue} data-testid="fin-brut">{fmtMontants((x) => x.revenue)}</span>
            </div>
            <div className={styles.finSummaryCard}>
              <span className={styles.finSummaryLabel}>{t("op.fin.comm")}</span>
              <span className={styles.finSummaryValue} style={{ color: "#dc2626" }} data-testid="fin-commission">{fmtMontants((x) => x.revenue - x.net)}</span>
            </div>
            <div className={styles.finSummaryCard}>
              <span className={styles.finSummaryLabel}>{t("op.fin.net")}</span>
              <span className={styles.finSummaryValue} style={{ color: "#059669" }} data-testid="fin-net">{fmtMontants((x) => x.net)}</span>
            </div>
          </div>

          {/* Registre des commissions (voir commissionLedger.js), DEUX sens
              séparés (audit du 2026-11-06) : les reversements que VIT AUTO
              devrait au partenaire, et les commissions que le partenaire doit
              à VIT AUTO (vente via demande d'essai, vente export en règlement
              direct). Aucune intégration bancaire : ceci n'affiche que le suivi. */}
          {[
            { sens: "reversement", totaux: payoutTotals, Icone: HandCoins, titre: t("op.fin.rev.titre"),
              attente: t("op.fin.rev.attente"), fait: t("op.fin.rev.fait"), ligneFaite: t("op.fin.rev.ligneFaite"), ligneAttente: t("op.fin.rev.ligneAttente") },
            { sens: "creance", totaux: creanceTotals, Icone: Receipt, titre: t("op.fin.cre.titre"),
              attente: t("op.fin.cre.attente"), fait: t("op.fin.cre.fait"), ligneFaite: t("op.fin.cre.ligneFaite"), ligneAttente: t("op.fin.cre.ligneAttente") },
          ].map((bloc) => {
            const tot = bloc.totaux;
            const aRegler = tot ? (tot.pending || 0) + (tot.confirmed || 0) : 0;
            if (!tot || (aRegler <= 0 && !(tot.paid > 0))) return null;
            // Une valeur par devise (« 3 000 DH · 24 € »), jamais une somme convertie.
            const parDevise = registreParDevise[bloc.sens] || [];
            const montants = (cle) => (parDevise.length
              ? parDevise.map((x) => fmtResa({ devise: x.devise }, cle(x))).join(" · ")
              : fmtResa({ devise: "USD" }, cle(tot)));
            const enAttente = (x) => (x.pending || 0) + (x.confirmed || 0);
            const lignes = payoutEntries.filter((p) => (p.sens || (p.type === "platform_fee" ? "creance" : "reversement")) === bloc.sens);
            const { Icone } = bloc;
            return (
              <div key={bloc.sens} className={styles.dashSection} style={{ marginBottom: 20 }}>
                <div className={styles.dashSectionHeader}><h3><Icone size={16} aria-hidden="true" /> {bloc.titre}</h3></div>
                <div className={styles.finSummary}>
                  <div className={styles.finSummaryCard}>
                    <span className={styles.finSummaryLabel}>{bloc.attente}</span>
                    <span className={styles.finSummaryValue} style={{ color: "#d97706" }}>{montants(enAttente)}</span>
                  </div>
                  <div className={styles.finSummaryCard}>
                    <span className={styles.finSummaryLabel}>{bloc.fait}</span>
                    <span className={styles.finSummaryValue} style={{ color: "#059669" }}>{montants((x) => x.paid || 0)}</span>
                  </div>
                </div>
                {!payoutLoading && lignes.length > 0 && (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                    {lignes.slice(0, 10).map((p) => (
                      <div key={p._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: ".82rem", padding: "6px 10px", background: "#f8fafc", borderRadius: 8 }}>
                        <span style={{ color: "#64748b" }}>{p.notes || p.transactionId} · {fmtDate(p.createdAt, lang)}</span>
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <strong>{fmtResa({ devise: p.currency }, p.commissionAmount)}</strong>
                          <span style={{ fontSize: ".72rem", fontWeight: 700, color: p.status === "paid" ? "#059669" : p.status === "cancelled" ? "#64748b" : p.status === "disputed" ? "#dc2626" : "#d97706" }}>
                            {p.status === "paid" ? bloc.ligneFaite
                              : p.status === "cancelled" ? t("op.fin.ligneAnnulee")
                              : p.status === "disputed" ? t("op.fin.ligneContestee")
                              : p.invoice ? t("op.fin.surFacture") : bloc.ligneAttente}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Export comptable — jusqu'ici réservé à l'admin, aucun moyen pour un
              partenaire de télécharger l'historique de ses commandes. */}
          <button
            type="button"
            className={styles.btnSecondary}
            style={{ marginBottom: 16 }}
            onClick={async () => {
              try {
                const qs = filterBusinessId ? `?businessId=${filterBusinessId}` : "";
                const r = await fetch(`/api/bookings/partner/export${qs}`, { headers: { Authorization: `Bearer ${token}` } });
                if (!r.ok) { toastError(t("op.fin.exportKo")); return; }
                const blob = await r.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url; a.download = `mes-commandes-${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              } catch { toastError(t("op.fin.reseauKo")); }
            }}
          >
            <Inbox size={16} aria-hidden="true" /> {t("op.fin.export")}
          </button>

          {/* Transactions */}
          <div className={styles.dashSection}>
            <div className={styles.dashSectionHeader}><h3>{t("op.fin.tx", { n: transactions.length })}</h3></div>
            {txLoading ? <p className={styles.loadingMsg}>{t("op.fin.chargement")}</p> : transactions.length === 0 ? (
              <p className={styles.emptyMsg}>{t("op.fin.aucuneTx")}</p>
            ) : (
              <div className={styles.txList}>
                {transactions.map((tx) => {
                  const amt  = tx.transaction?.finalAmount || tx.montantTotal || 0;
                  const comm = tx.commissionAmount || 0;
                  const net  = tx.partnerPayout || Math.max(amt - comm, 0);
                  const bst  = BS[tx.status] || BS.pending;
                  return (
                    <div key={tx._id} className={styles.txCard}>
                      <div className={styles.txCardHeader}>
                        <div>
                          <div className={styles.txRef}>{tx.reference}</div>
                          <div className={styles.txClient}>{tx.clientInfo?.firstName} {tx.clientInfo?.lastName}</div>
                        </div>
                        <span className={styles.txStatus} style={{ background: bst.bg, color: bst.color }}>{libStatut(t, tx.status)}</span>
                      </div>
                      <div className={styles.txBreakdown}>
                        <div className={styles.txBRow}><span>{t("op.fin.encaisse")}</span><strong>{fmtResa(tx, amt)}</strong></div>
                        <div className={styles.txBRow} style={{ color: "#dc2626" }}><span>{t("op.fin.commission", { p: Math.round((tx.commissionRate || 0.15) * 100) })}</span><strong>− {fmtResa(tx, comm)}</strong></div>
                        <div className={styles.txBNet}><span>{t("op.fin.netPart")}</span><strong>{fmtResa(tx, net)}</strong></div>
                      </div>
                      <div className={styles.txMeta}>
                        <span>{libPay(t, tx.transaction?.paymentMethod) || "—"}</span>
                        <span>{fmtDate(tx.paidAt || tx.updatedAt, lang)}</span>
                        {tx.invoiced && <span style={{ color: "#059669" }}><CheckCircle2 size={16} aria-hidden="true" /> {t("op.fin.facture")}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sommes dues à VIT AUTO : coordonnées de virement, déclaration,
              vérification, reçus (référentiel financier v1.0, 2026-11-28). */}
          <div className={styles.dashSection} style={{ marginTop: 24 }}>
            <SommesDuesVitAuto token={token} />
          </div>

          {/* Factures */}
          <div className={styles.dashSection} style={{ marginTop: 24 }}>
            <div className={styles.dashSectionHeader}><h3>{t("op.fin.factures", { n: invoices.length })}</h3></div>
            {invoiceLoading ? <p className={styles.loadingMsg}>{t("op.fin.chargement")}</p> : invoices.length === 0 ? (
              <p className={styles.emptyMsg}>{t("op.fin.aucuneFacture")}</p>
            ) : (
              <div className={styles.invoiceList}>
                {invoices.map((inv) => {
                  const sc = {
                    paid: { l: t("op.fin.inv.paid"), c: "#059669", bg: "#dcfce7" },
                    overdue: { l: t("op.fin.inv.overdue"), c: "#dc2626", bg: "#fee2e2" },
                    partially_paid: { l: t("op.fin.inv.partially_paid"), c: "#d97706", bg: "#fef3c7" },
                    disputed: { l: t("op.fin.inv.disputed"), c: "#1e3a6e", bg: "#eef1f8" },
                    cancelled: { l: t("op.fin.inv.cancelled"), c: "#64748b", bg: "#f1f5f9" },
                  }[inv.status] || { l: t("op.fin.inv.aPayer"), c: "#d97706", bg: "#fef3c7" };
                  return (
                    <div key={inv._id} className={styles.invoiceCard}>
                      <div className={styles.invoiceCardHeader}>
                        <div>
                          <div className={styles.invoiceRef}>{inv.reference}</div>
                          <div className={styles.invoicePeriod}>{lang === "fr" ? MOIS[(inv.month || 1) - 1] : new Date(2000, (inv.month || 1) - 1, 1).toLocaleDateString(localeDe(lang), { month: "short" })} {inv.year}</div>
                          {/* Facture par entité (voir Invoice.businessId) — un partenaire
                              multi-entités reçoit plusieurs factures le même mois, sans ce
                              libellé elles seraient indiscernables. */}
                          {inv.businessId?.companyName && (
                            <div style={{ fontSize: ".78rem", color: "#33508f", fontWeight: 600 }}><Building2 size={16} aria-hidden="true" /> {inv.businessId.companyName}</div>
                          )}
                        </div>
                        <span className={styles.invoiceStatusBadge} style={{ background: sc.bg, color: sc.c }}>{sc.l}</span>
                      </div>
                      <div className={styles.invoiceTotalRow}>
                        <span>{t("op.fin.totalComm")}</span>
                        <strong>{fmtResa(inv, inv.totalCommission || 0)}</strong>
                      </div>
                      {(inv.lines || []).map((l, i) => (
                        <div key={i} className={styles.invoiceLineRow}>
                          <span>{l.bookingRef} ({libelleOu(t, `op.fin.ligne.${l.serviceType}`, LIBELLE_LIGNE_FACTURE[l.serviceType] || l.serviceType)})</span>
                          <span style={{ color: "#dc2626" }}>{fmtResa({ devise: l.devise || inv.devise }, l.commissionAmount || 0)}</span>
                        </div>
                      ))}
                      {inv.montantRegle > 0 && inv.status !== "paid" && (
                        <div className={styles.invoiceLineRow}><span>{t("op.fin.dejaRegle")}</span><span>{fmtResa(inv, inv.montantRegle)}</span></div>
                      )}
                      {inv.dueDate && !["paid", "cancelled"].includes(inv.status) && (
                        <div className={styles.invoiceDue}>{t("op.fin.echeance", { d: fmtDate(inv.dueDate, lang) })}</div>
                      )}
                      {/* Téléchargement authentifié : un simple lien n'envoie pas le jeton (401). */}
                      <button type="button" onClick={() => downloadAuthPdf(`/api/invoices/${inv._id}/pdf`, `facture-${inv.reference || inv._id}.pdf`)}
                        style={{ display:"inline-flex", alignItems:"center", gap:6, marginTop:10, padding:"6px 14px", minHeight:40, borderRadius:8, background:"#0f1b3f", color:"#fff", border:"none", cursor:"pointer", fontSize:".8rem", fontWeight:700 }}>
                        <Ico e="⬇️" /> {t("op.fin.pdfFacture")}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Factures de prestation — une par commande terminée (voir issueServiceInvoice) */}
          <div className={styles.dashSection} style={{ marginTop: 24 }}>
            <div className={styles.dashSectionHeader}><h3>{t("op.fin.recaps", { n: serviceInvoices.length })}</h3></div>
            <p className={styles.emptyMsg} style={{ marginTop: 0 }}>{t("op.fin.recapsTxt")}</p>
            {serviceInvoiceLoading ? <p className={styles.loadingMsg}>{t("op.fin.chargement")}</p> : serviceInvoices.length === 0 ? (
              <p className={styles.emptyMsg}>{t("op.fin.aucunRecap")}</p>
            ) : (
              <div className={styles.invoiceList}>
                {serviceInvoices.map((inv) => (
                  <div key={inv._id} className={styles.invoiceCard}>
                    <div className={styles.invoiceCardHeader}>
                      <div>
                        <div className={styles.invoiceRef}>{inv.reference}</div>
                        <div className={styles.invoicePeriod}>{inv.bookingReference} · {libPay(t, inv.paymentMethod) || inv.paymentMethod || "—"}</div>
                      </div>
                      <span className={styles.invoiceStatusBadge} style={{ background: "#dcfce7", color: "#059669" }}><CheckCircle2 size={16} aria-hidden="true" /> {t("op.fin.emis")}</span>
                    </div>
                    <div className={styles.invoiceLineRow}>
                      <span>{t("op.fin.regleClient")}</span>
                      <span>{fmtResa({ devise: inv.currency }, inv.grossAmount || 0)}</span>
                    </div>
                    <div className={styles.invoiceTotalRow}>
                      <span>{t("op.fin.commDue", { p: Math.round((inv.commissionRate || 0) * 100) })}</span>
                      <strong>{fmtResa({ devise: inv.currency }, inv.commissionAmount || 0)}</strong>
                    </div>
                    <div className={styles.invoiceDue}>{t("op.fin.termineeLe", { d: fmtDate(inv.serviceCompletedAt, lang) })}</div>
                    <button type="button" onClick={() => downloadAuthPdf(`/api/service-invoices/${inv._id}/pdf`, `recapitulatif-${inv.reference || inv._id}.pdf`)}
                      style={{ display:"inline-flex", alignItems:"center", gap:6, marginTop:10, padding:"6px 14px", minHeight:40, borderRadius:8, background:"#0f1b3f", color:"#fff", border:"none", cursor:"pointer", fontSize:".8rem", fontWeight:700 }}>
                      <Ico e="⬇️" /> {t("op.fin.pdfRecap")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Contrats — vue groupée (avant, uniquement accessible commande par
              commande via le lien /contract/:bookingId de chaque réservation) */}
          <div className={styles.dashSection} style={{ marginTop: 24 }}>
            <div className={styles.dashSectionHeader}><h3>{t("op.fin.contrats", { n: contracts.length })}</h3></div>
            {contractsLoading ? <p className={styles.loadingMsg}>{t("op.fin.chargement")}</p> : contracts.length === 0 ? (
              <p className={styles.emptyMsg}>{t("op.fin.aucunContrat")}</p>
            ) : (
              <div className={styles.invoiceList}>
                {contracts.map((ct) => {
                  const cs = ct.isSigned
                    ? { l: t("op.fin.signe"), c: "#059669", bg: "#dcfce7" }
                    : { l: t("op.fin.attenteSig"), c: "#d97706", bg: "#fef3c7" };
                  return (
                    <div key={ct._id} className={styles.invoiceCard}>
                      <div className={styles.invoiceCardHeader}>
                        <div>
                          <div className={styles.invoiceRef}>{ct.booking?.reference || ct.booking?._id}</div>
                          <div className={styles.invoicePeriod}>{ct.type} — {fmtResa(ct.booking, ct.booking?.montantTotal || 0)}</div>
                        </div>
                        <span className={styles.invoiceStatusBadge} style={{ background: cs.bg, color: cs.c }}>{cs.l}</span>
                      </div>
                      <button type="button" onClick={() => downloadAuthPdf(`/api/contracts/${ct._id}/pdf`, `contrat-${ct.booking?.reference || ct._id}.pdf`)}
                        style={{ display:"inline-flex", alignItems:"center", gap:6, marginTop:10, padding:"6px 14px", borderRadius:8, border:"none", background:"#0f1b3f", color:"#fff", cursor:"pointer", fontSize:".8rem", fontWeight:700 }}>
                        <Ico e="⬇️" /> {t("op.fin.pdfContrat")}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* LOI / Accord de Partenariat Fondateur — jusqu'ici absents de ce répertoire,
              le partenaire devait savoir naviguer vers l'onboarding pour les
              retrouver. Manque réel trouvé en audit. */}
          {legalDocuments.length > 0 && (
            <div className={styles.dashSection} style={{ marginTop: 24 }}>
              <div className={styles.dashSectionHeader}><h3>{t("op.fin.legaux")}</h3></div>
              <div className={styles.invoiceList}>
                {legalDocuments.map((doc) => {
                  const cs = doc.isSigned
                    ? { l: t("op.fin.signe"), c: "#059669", bg: "#dcfce7" }
                    : { l: t("op.fin.attenteSig"), c: "#d97706", bg: "#fef3c7" };
                  return (
                    <div key={doc.key} className={styles.invoiceCard}>
                      <div className={styles.invoiceCardHeader}>
                        <div>
                          <div className={styles.invoiceRef}>{doc.label}</div>
                          <div className={styles.invoicePeriod}>{t("op.fin.envoyeLe", { d: new Date(doc.sentAt).toLocaleDateString(localeDe(lang)) })}</div>
                        </div>
                        <span className={styles.invoiceStatusBadge} style={{ background: cs.bg, color: cs.c }}>{cs.l}</span>
                      </div>
                      <button type="button" onClick={() => downloadAuthPdf(doc.pdfUrl, `${doc.key}.pdf`)}
                        style={{ display:"inline-flex", alignItems:"center", gap:6, marginTop:10, padding:"6px 14px", borderRadius:8, border:"none", background:"#0f1b3f", color:"#fff", cursor:"pointer", fontSize:".8rem", fontWeight:700 }}>
                        <Ico e="⬇️" /> {t("op.fin.pdf")}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODAL GÉRER ═══════════════════════════════════════════════════ */}
      {gererModal && (
        <GererModal
          order={gererModal}
          orderDetail={orderDetail}
          detailLoading={detailLoading}
          detailError={detailError}
          commRates={activeCommRates}
          onClose={() => { setGererModalId(null); setOrderDetail(null); }}
          onConfirm={handleConfirm}
          onPrepare={handlePrepare}
          onReady={handleReady}
          onInProgress={handleInProgress}
          onClientArrived={handleClientArrived}
          onEtatDesLieux={handleEtatDesLieux}
          onReportSeance={handleReportSeance}
          onReglerEcheance={handleReglerEcheance}
          onClientAbsent={handleClientAbsent}
          onRecordTransaction={handleRecordTransaction}
          onPartnerConfirm={handlePartnerConfirm}
          onComplete={handleComplete}
          onReject={(id) => { setRejectModal(id); setGererModalId(null); setOrderDetail(null); }}
          onTransactionNotConcluded={handleTransactionNotConcluded}
          onRespondToDispute={handleRespondToDispute}
          onPartnerVerifyKyc={handlePartnerVerifyKyc}
          onContactClient={handleContactClient}
          onRateClient={handleRateClient}
          onClaimCaution={handleClaimCaution}
          onFinancing={handleFinancing}
          onShipPart={handleShipPart}
          onDeliverPart={handleDeliverPart}
        />
      )}

      {/* ══ TAB : MES RÉSERVATIONS (client) ══════════════════════════════ */}
      {activeTab === "reservations" && (
        <div className={styles.tabContent}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20, flexWrap:"wrap", gap:12 }}>
            <div>
              <h2 style={{ margin:"0 0 4px", fontSize:"1.1rem", fontWeight:800, color:"#0f1b3f", display:"flex", alignItems:"center", gap:8 }}><Ticket size={20} aria-hidden="true" /> {t("op.res.titre")}</h2>
              <p style={{ margin:0, fontSize:"0.84rem", color:"#64748b" }}>{t("op.res.txt")}</p>
            </div>
            <button onClick={fetchPersonalBookings}
              style={{ background:"#f1f5f9", border:"1.5px solid #e2e8f0", borderRadius:8, padding:"7px 14px", fontWeight:700, fontSize:"0.82rem", cursor:"pointer", color:"#0f1b3f" }}>
              {t("op.res.actualiser")}
            </button>
          </div>

          {/* Alerte si validation en attente */}
          {myPersonalBookings.filter((b) => b.status === "waiting_client_validation").length > 0 && (
            <div style={{ background:"#fffbeb", border:"2px solid #f59e0b", borderRadius:12, padding:"14px 20px", marginBottom:16, display:"flex", alignItems:"center", gap:14 }}>
              <span style={{ fontSize:"1.6rem" }}><Hand size={16} aria-hidden="true" /></span>
              <div>
                <p style={{ margin:"0 0 4px", fontWeight:800, color:"#92400e" }}>{t("op.res.aValider")}</p>
                <p style={{ margin:0, fontSize:"0.86rem", color:"#78350f" }}>
                  {t("op.res.aValiderTxt")}
                </p>
              </div>
            </div>
          )}

          {personalLoading ? (
            <div style={{ textAlign:"center", padding:"3rem", color:"#64748b" }}>
              <div style={{ width:32, height:32, border:"3px solid #e2e8f0", borderTopColor:"#2563eb", borderRadius:"50%", margin:"0 auto 12px", animation:"spin 0.8s linear infinite" }} />
              <p>{t("op.fin.chargement")}</p>
            </div>
          ) : myPersonalBookings.length === 0 ? (
            <div style={{ textAlign:"center", padding:"3rem", color:"#94a3b8" }}>
              <div style={{ marginBottom:12, color:"#cbd5e1", display:"flex", justifyContent:"center" }}><Ticket size={44} aria-hidden="true" /></div>
              <p style={{ fontWeight:700, color:"#64748b" }}>{t("op.res.aucune")}</p>
              <p style={{ fontSize:"0.85rem" }}>{t("op.res.aucuneTxt")}</p>
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
              {myPersonalBookings.map((b) => {
                const STATUS_COLORS = {
                  pending:                   { label:"En attente",        color:"#f59e0b", bg:"#fffbeb" },
                  "À confirmer":             { label:"En attente",        color:"#f59e0b", bg:"#fffbeb" },
                  confirmed:                 { label:"Acceptée",          color:"#10b981", bg:"#ecfdf5" },
                  preparing:                 { label:"En préparation",    color:"#06b6d4", bg:"#ecfeff" },
                  ready:                     { label:"Prêt",              color:"#33508f", bg:"#f4f6fb" },
                  in_progress:               { label:"En route",          color:"#3b82f6", bg:"#eff6ff" },
                  client_arrived:            { label:"Vous êtes arrivé",  color:"#0ea5e9", bg:"#e0f2fe" },
                  waiting_client_validation: { label:"Validation",      color:"#d97706", bg:"#fef3c7" },
                  completed:                 { label:"Terminée",          color:"#64748b", bg:"#f8fafc" },
                  cancelled:                 { label:"Annulée",           color:"#ef4444", bg:"#fef2f2" },
                  disputed:                  { label:"Litige",            color:"#dc2626", bg:"#fef2f2" },
                };
                const sc = STATUS_COLORS[b.status] || STATUS_COLORS.pending;
                const fmtDate = (d) => d ? new Date(d).toLocaleDateString(localeDe(lang), { day:"2-digit", month:"short", year:"numeric" }) : "—";
                const needsValidation = b.status === "waiting_client_validation";
                return (
                  <div key={b.id} style={{
                    background:"#fff", borderRadius:14, border:`1.5px solid ${needsValidation ? "#f59e0b" : "#e2e8f0"}`,
                    padding:"16px 20px", boxShadow: needsValidation ? "0 0 0 3px rgba(245,158,11,0.12)" : "none",
                  }}>
                    {/* En-tête */}
                    <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom:12 }}>
                      <div>
                        <div style={{ fontWeight:800, color:"#0f1b3f", fontSize:"0.95rem" }}>{b.vehicleName}</div>
                        <div style={{ fontSize:"0.78rem", color:"#94a3b8", marginTop:2 }}>
                          {t("op.res.ref", { r: b.reference || "—", d: fmtDate(b.createdAt) })}
                        </div>
                        {b.partnerName && (
                          <div style={{ fontSize:"0.78rem", color:"#64748b", marginTop:2 }}>{t("op.res.partenaire", { n: b.partnerName })}</div>
                        )}
                      </div>
                      <span style={{ padding:"3px 12px", borderRadius:99, fontSize:"0.76rem", fontWeight:700, color:sc.color, background:sc.bg }}>
                        {libelleOu(t, `op.res.s.${statutCle(b.status)}`, sc.label)}
                      </span>
                    </div>

                    {/* Dates & montant */}
                    <div style={{ display:"flex", gap:16, flexWrap:"wrap", fontSize:"0.84rem", color:"#475569", marginBottom:12 }}>
                      {b.startDate && <span><CalendarDays size={16} aria-hidden="true" /> {fmtDate(b.startDate)} {lang === "ar" ? "←" : "→"} {fmtDate(b.endDate)}</span>}
                      {b.days > 0   && <span><Timer size={14} aria-hidden="true" /> {t(b.days > 1 ? "op.res.jours" : "op.res.jour1", { n: b.days })}</span>}
                      {b.montantTotal > 0 && <span style={{ fontWeight:700, color:"#0f1b3f" }}><Banknote size={16} aria-hidden="true" /> {fmtResa(b, b.montantTotal)}</span>}
                    </div>

                    {/* Bloc validation si en attente */}
                    {needsValidation && b.transaction && (
                      <div style={{ background:"#fef3c7", border:"1.5px solid #f59e0b", borderRadius:10, padding:"14px 16px", marginBottom:12 }}>
                        <p style={{ margin:"0 0 8px", fontWeight:800, color:"#92400e" }}><Hand size={16} aria-hidden="true" /> {t("op.res.validation")}</p>
                        <div style={{ display:"flex", gap:20, flexWrap:"wrap", fontSize:"0.86rem", color:"#78350f", marginBottom:12 }}>
                          <span>{t("op.res.montant")} <strong>{fmtResa(b, Number(b.transaction.finalAmount))}</strong></span>
                          <span>{t("op.res.mode")} <strong>{b.transaction.paymentMethod === "cash" ? t("gc.pay.cash") : b.transaction.paymentMethod}</strong></span>
                          {b.transaction.comment && <span>{t("op.res.note")} <em>{b.transaction.comment}</em></span>}
                        </div>
                        <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
                          <button
                            disabled={personalValidating === b.id}
                            onClick={() => handlePersonalValidate(b.id, "validate")}
                            style={{ background:"#10b981", color:"#fff", border:"none", borderRadius:8, padding:"9px 20px", fontWeight:700, fontSize:"0.88rem", cursor:"pointer", opacity: personalValidating === b.id ? 0.6 : 1 }}>
                            {personalValidating === b.id ? t("op.res.enCours") : t("op.res.valider")}
                          </button>
                          <button
                            disabled={personalValidating === b.id}
                            onClick={() => setPersonalDispute(b.id)}
                            style={{ background:"#fef2f2", color:"#dc2626", border:"1.5px solid #fca5a5", borderRadius:8, padding:"9px 18px", fontWeight:700, fontSize:"0.88rem", cursor:"pointer" }}>
                            <AlertTriangle size={16} aria-hidden="true" /> {t("op.res.signaler")}
                          </button>
                        </div>
                      </div>
                    )}

                    {b.status === "disputed" && (
                      <div style={{ background:"#fef2f2", border:"1px solid #fca5a5", borderRadius:8, padding:"10px 14px", fontSize:"0.85rem", color:"#991b1b" }}>
                        <AlertTriangle size={16} aria-hidden="true" /> {t("op.res.litige")}
                      </div>
                    )}

                    {b.status === "completed" && (
                      <div style={{ background:"#ecfdf5", border:"1px solid #a7f3d0", borderRadius:8, padding:"10px 14px", fontSize:"0.85rem", color:"#065f46", fontWeight:600 }}>
                        <Flag size={16} aria-hidden="true" /> {t("op.res.terminee")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Modal litige */}
          {personalDispute && (
            <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:9000, padding:"1rem" }}
              onClick={() => setPersonalDispute(null)}>
              <div style={{ background:"#fff", borderRadius:16, padding:"2rem", maxWidth:440, width:"100%", boxShadow:"0 20px 60px rgba(0,0,0,0.2)" }}
                onClick={(e) => e.stopPropagation()}>
                <h3 style={{ margin:"0 0 12px", color:"#0f1b3f" }}><AlertTriangle size={16} aria-hidden="true" /> {t("op.res.signaler")}</h3>
                <p style={{ fontSize:"0.9rem", color:"#64748b", marginBottom:12 }}>{t("op.res.litigeTxt")}</p>
                <textarea rows={4}
                  placeholder={t("op.res.litigePh")}
                  value={personalDisputeText}
                  onChange={(e) => setPersonalDisputeText(e.target.value)}
                  style={{ width:"100%", borderRadius:8, border:"1.5px solid #e2e8f0", padding:"10px 12px", fontSize:"0.88rem", fontFamily:"inherit", resize:"vertical", boxSizing:"border-box", marginBottom:14 }} />
                <div style={{ display:"flex", gap:10 }}>
                  <button
                    disabled={!personalDisputeText.trim() || personalValidating}
                    onClick={() => handlePersonalValidate(personalDispute, "dispute", personalDisputeText)}
                    style={{ flex:1, background:"#dc2626", color:"#fff", border:"none", borderRadius:8, padding:"10px", fontWeight:700, cursor:"pointer" }}>
                    {personalValidating ? t("op.res.envoi") : t("op.res.confirmerLitige")}
                  </button>
                  <button onClick={() => { setPersonalDispute(null); setPersonalDisputeText(""); }}
                    style={{ background:"transparent", border:"1.5px solid #e2e8f0", borderRadius:8, padding:"10px 16px", cursor:"pointer", color:"#64748b" }}>
                    {t("op.annuler")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODAL REFUS ═══════════════════════════════════════════════════ */}
      {rejectModal && (
        <div className={styles.modalBackdrop} onClick={() => { setRejectModal(null); setRejectReasonCode(""); setRejectNote(""); }}>
          <div className={styles.rejectModal} onClick={(e) => e.stopPropagation()}>
            <h3>{t("op.ref.titre")}</h3>
            <p>{t("op.ref.motif")} <span style={{ color: "#dc2626" }}>*</span> {t("op.ref.notifie")}</p>
            <select value={rejectReasonCode} onChange={(e) => setRejectReasonCode(e.target.value)} style={{ width: "100%", marginBottom: 10 }}>
              <option value="">{t("op.ref.choisir")}</option>
              {PARTNER_CANCEL_REASONS.map(([code, label]) => (
                <option key={code} value={code}>{libelleOu(t, `op.ref.m.${code}`, label)}</option>
              ))}
            </select>
            <p>{t("op.ref.precisions")}</p>
            <textarea rows={3} className={styles.rejectTextarea} placeholder={t("op.ref.ph")}
              value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} />
            <div className={styles.rejectActions}>
              <button className={styles.btnRefuseModal} disabled={!rejectReasonCode} onClick={handleReject}>{t("op.ref.confirmer")}</button>
              <button className={styles.btnSecondary} onClick={() => { setRejectModal(null); setRejectReasonCode(""); setRejectNote(""); }}>{t("op.annuler")}</button>
            </div>
          </div>
        </div>
      )}

      {boostModal && (
        <div className={styles.modalBackdrop} onClick={() => setBoostModal(null)}>
          <div className={styles.rejectModal} onClick={(e) => e.stopPropagation()}>
            <h3><Star size={16} aria-hidden="true" /> {t("fp.booster")} — {boostModal.title}</h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>{achatsNumeriquesPermis()
              ? t("fp.boostChoix")
              : `${t((includedBoosts?.restants || 0) > 1 ? "fp.boostInclusPl" : "fp.boostInclus", { n: includedBoosts?.restants || 0 })} ${MESSAGE_ACHAT_HORS_APP}`}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {Object.keys(BOOST_TIER_LABELS).filter((tier) => achatsNumeriquesPermis() || tier === TIER_BOOST_INCLUS).map((tier) => (
                <label key={tier} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 12px", border: `1.5px solid ${boostTier === tier ? "#1e3a6e" : "#e2e8f0"}`, borderRadius: 9, cursor: "pointer" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input type="radio" name="boostTier" checked={boostTier === tier} onChange={() => setBoostTier(tier)} />
                    {libelleOu(t, `fp.palier.${tier}`, BOOST_TIER_LABELS[tier])}
                  </span>
                  <strong>{!achatsNumeriquesPermis() ? t("fp.incluse") : boostPricing?.[tier]?.montant != null ? formatLiteral(boostPricing[tier].montant, boostPricing[tier].devise) : "—"}</strong>
                </label>
              ))}
            </div>
            {achatsNumeriquesPermis() && (
              <>
                <label style={{ fontSize: ".8rem", fontWeight: 600, color: "#475569", display: "block", marginBottom: 4 }}>{t("fp.codePromo")}</label>
                <input value={boostPromoCode} onChange={(e) => setBoostPromoCode(e.target.value)} placeholder={t("fp.codePromoEx")}
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".85rem", marginBottom: 14 }} />
              </>
            )}
            <div className={styles.rejectActions}>
              <button className={styles.btnPrimary} disabled={boostTarget === boostModal.vehicleId}
                onClick={() => handleBoost(boostModal.vehicleId, boostTier, boostPromoCode)}>
                {boostTarget === boostModal.vehicleId ? "…" : t("fp.confirmer")}
              </button>
              <button className={styles.btnSecondary} onClick={() => setBoostModal(null)}>{t("fp.annuler")}</button>
            </div>
          </div>
        </div>
      )}

      {promoModal && (
        <div className={styles.modalBackdrop} onClick={() => setPromoModal(null)}>
          <div className={styles.rejectModal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3><Tag size={16} aria-hidden="true" /> {t("fp.promotions")} — {promoModal.name}</h3>
            <VerrouOutil outils={outils} feature="promotions" nom={t("fp.promotions")} />
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              {t("fp.promoAide")}
            </p>

            {promoRules.length === 0 && (
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", margin: "0 0 14px" }}>{t("fp.aucuneRegle")}</p>
            )}

            {promoRules.map((rule, i) => (
              <div key={i} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, cursor: "pointer" }}>
                    <input type="checkbox" checked={rule.active}
                      onChange={(e) => updatePromoRule(i, { active: e.target.checked })} />
                    {t("fp.regleActive", { n: i + 1 })}
                  </label>
                  <button type="button" className={styles.btnDanger} style={{ padding: "3px 10px", fontSize: "0.78rem" }}
                    onClick={() => removePromoRule(i)}>{t("fp.supprimer")}</button>
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.typeRemise")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "100%" }}
                      value={rule.type}
                      onChange={(e) => updatePromoRule(i, { type: e.target.value })}>
                      <option value="percent">{t("fp.pourcentage")}</option>
                      <option value="fixed">{t("fp.montantFixe")}</option>
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
                      {rule.type === "percent" ? t("fp.remisePct") : t("fp.montantDeduit")}
                    </label>
                    <input type="number" min="1" max={rule.type === "percent" ? 90 : undefined}
                      className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={rule.value}
                      onChange={(e) => updatePromoRule(i, { value: Number(e.target.value) })} />
                    {rule.type === "fixed" && (
                      <p style={{ fontSize: "0.72rem", color: "#94a3b8", margin: "4px 0 0" }}>≈ {promoModal?.prixDevise ? formatLiteral(rule.value || 0, deviseDesPrix(promoModal)) : fmtXOF(rule.value || 0)} {t("fp.deduitSejour")}</p>
                    )}
                  </div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.aPartirJours")}</label>
                  <input type="number" min="1" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.minDays}
                    onChange={(e) => updatePromoRule(i, { minDays: Math.max(1, Number(e.target.value)) })} />
                </div>

                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.libelleOpt")}</label>
                  <input type="text" placeholder={t("fp.libelleEx")} className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.label}
                    onChange={(e) => updatePromoRule(i, { label: e.target.value })} />
                </div>

                <div style={{ display: "flex", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.debutOpt")}</label>
                    <input type="date" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "100%" }}
                      value={rule.startDate}
                      onChange={(e) => updatePromoRule(i, { startDate: e.target.value })} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.finOpt")}</label>
                    <input type="date" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "100%" }}
                      value={rule.endDate}
                      onChange={(e) => updatePromoRule(i, { endDate: e.target.value })} />
                  </div>
                </div>
              </div>
            ))}

            <button type="button" className={styles.btnSecondary} style={{ marginBottom: 14 }} onClick={addPromoRule}>
              <Plus size={16} aria-hidden="true" /> {t("fp.ajouterRegle")}
            </button>

            <div className={styles.rejectActions}>
              <button className={styles.btnAccept} onClick={handleSavePromo} disabled={promoSaving || outils.ferme("promotions")}>
                {promoSaving ? t("fp.envoi") : t("fp.enregistrer")}
              </button>
              <button className={styles.btnSecondary} onClick={() => setPromoModal(null)}>{t("fp.annuler")}</button>
            </div>
          </div>
        </div>
      )}

      {seasonalModal && (
        <div className={styles.modalBackdrop} onClick={() => setSeasonalModal(null)}>
          <div className={styles.rejectModal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3><CalendarDays size={16} aria-hidden="true" /> {t("fp.tarifsSaisonniers")} — {seasonalModal.name}</h3>
            <VerrouOutil outils={outils} feature="tarifsSaisonniers" nom={t("fp.tarifsSaisonniers")} />
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              {t("fp.saisonAide")}
            </p>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.deviseSaisie")}</label>
              <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "100%" }}
                value={seasonalCurrency} onChange={(e) => {
                  const code = e.target.value; // montants convertis, pas réinterprétés
                  setSeasonalRules((rules) => rules.map((r) => ({ ...r, price: convertirSaisie(r.price, seasonalCurrency, code, rateFromUSD) })));
                  setSeasonalCurrency(code);
                }}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
              </select>
            </div>

            {seasonalRules.length === 0 && (
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", margin: "0 0 14px" }}>{t("fp.aucuneSaison")}</p>
            )}

            {seasonalRules.map((rule, i) => (
              <div key={i} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, cursor: "pointer" }}>
                    <input type="checkbox" checked={rule.active}
                      onChange={(e) => updateSeasonalRule(i, { active: e.target.checked })} />
                    {t("fp.periodeActive", { n: i + 1 })}
                  </label>
                  <button type="button" className={styles.btnDanger} style={{ padding: "3px 10px", fontSize: "0.78rem" }}
                    onClick={() => removeSeasonalRule(i)}>{t("fp.supprimer")}</button>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.libelle")}</label>
                  <input type="text" placeholder={t("fp.hauteSaisonEx")} className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.label}
                    onChange={(e) => updateSeasonalRule(i, { label: e.target.value })} />
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-end" }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.duJourMois")}</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input type="number" min="1" max="31" placeholder={t("fp.jour")} className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.startDay} onChange={(e) => updateSeasonalRule(i, { startDay: e.target.value })} />
                      <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.startMonth} onChange={(e) => updateSeasonalRule(i, { startMonth: e.target.value })}>
                        {(lang === "fr" ? MONTH_NAMES : MONTH_NAMES.map((_, i_) => new Date(2020, i_, 1).toLocaleDateString(localeDe(lang), { month: "long" }))).map((m, idx) => <option key={idx} value={idx + 1}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.auJourMois")}</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input type="number" min="1" max="31" placeholder={t("fp.jour")} className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.endDay} onChange={(e) => updateSeasonalRule(i, { endDay: e.target.value })} />
                      <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.endMonth} onChange={(e) => updateSeasonalRule(i, { endMonth: e.target.value })}>
                        {(lang === "fr" ? MONTH_NAMES : MONTH_NAMES.map((_, i_) => new Date(2020, i_, 1).toLocaleDateString(localeDe(lang), { month: "long" }))).map((m, idx) => <option key={idx} value={idx + 1}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.prixJourPeriode", { d: seasonalCurrency })}</label>
                  <input type="number" min="0" step="0.01" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.price}
                    onChange={(e) => updateSeasonalRule(i, { price: e.target.value })} />
                </div>
              </div>
            ))}

            <button type="button" className={styles.btnSecondary} style={{ marginBottom: 14 }} onClick={addSeasonalRule}>
              <Plus size={16} aria-hidden="true" /> {t("fp.ajouterPeriode")}
            </button>

            <div className={styles.rejectActions}>
              <button className={styles.btnAccept} onClick={handleSaveSeasonal} disabled={seasonalSaving || outils.ferme("tarifsSaisonniers")}>
                {seasonalSaving ? t("fp.envoi") : t("fp.enregistrer")}
              </button>
              <button className={styles.btnSecondary} onClick={() => setSeasonalModal(null)}>{t("fp.annuler")}</button>
            </div>
          </div>
        </div>
      )}

      {maintenanceModal && (
        <div className={styles.modalBackdrop} onClick={() => setMaintenanceModal(null)}>
          <div className={styles.rejectModal} style={{ maxWidth: 560, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Wrench size={16} aria-hidden="true" /> {t("fp.journal")} — {maintenanceModal.name}</h3>
            <VerrouOutil outils={outils} feature="journalVehicule" nom={t("fp.journal")}
              lecture={t("fp.journalLecture")} />
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              {t("fp.journalAide")}
            </p>

            <div style={{ background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <select value={maintenanceForm.type} onChange={(e) => setMaintenanceForm((p) => ({ ...p, type: e.target.value }))}
                  style={{ padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }}>
                  <option value="entretien">{t("fp.entretien")}</option>
                  <option value="incident">{t("fp.incident")}</option>
                  <option value="dommage">{t("fp.dommage")}</option>
                </select>
                <input type="number" placeholder={t("fp.kilometrage")} value={maintenanceForm.kilometrage}
                  onChange={(e) => setMaintenanceForm((p) => ({ ...p, kilometrage: e.target.value }))}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                <ChampMontant placeholder={t("fp.cout")} valeurUSD={maintenanceForm.cost}
                  onChangeUSD={(v) => setMaintenanceForm((p) => ({ ...p, cost: v }))}
                  style={{ width: 110, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
              </div>
              <textarea placeholder={t("fp.descriptionObl")} value={maintenanceForm.description}
                onChange={(e) => setMaintenanceForm((p) => ({ ...p, description: e.target.value }))}
                className={styles.rejectTextarea} style={{ width: "100%", boxSizing: "border-box", minHeight: 60 }} />
              <button className={styles.btnAccept} disabled={maintenanceSubmitting || !maintenanceForm.description.trim() || outils.ferme("journalVehicule")}
                onClick={handleAddMaintenanceLog} style={{ marginTop: 8 }}>
                {maintenanceSubmitting ? t("fp.envoi") : t("fp.ajouterJournal")}
              </button>
            </div>

            {maintenanceLoading ? (
              <p style={{ fontSize: ".85rem", color: "#94a3b8" }}><Hourglass size={16} aria-hidden="true" /> {t("fp.chargement")}</p>
            ) : maintenanceLogs.length === 0 ? (
              <p style={{ fontSize: ".85rem", color: "#94a3b8" }}>{t("fp.aucuneEntree")}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {maintenanceLogs.map((log) => (
                  <div key={log._id} style={{ padding: 10, border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong>
                        {{ entretien: t("fp.entretien"), incident: t("fp.incident"), dommage: t("fp.dommage") }[log.type]} — {new Date(log.date).toLocaleDateString(localeDe(lang))}
                      </strong>
                      <button onClick={() => handleDeleteMaintenanceLog(log._id)} disabled={outils.ferme("journalVehicule")} aria-label={t("fp.supprimerEntree")} style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: ".8rem" }}><Trash2 size={16} aria-hidden="true" /></button>
                    </div>
                    <p style={{ margin: "4px 0 0", color: "#334155" }}>{log.description}</p>
                    <div style={{ display: "flex", gap: 12, marginTop: 4, color: "#64748b", fontSize: ".78rem" }}>
                      {log.kilometrage != null && <span>{log.kilometrage.toLocaleString("fr-FR")} km</span>}
                      {log.cost > 0 && <span>{fmtXOF(log.cost)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className={styles.rejectActions} style={{ marginTop: 14 }}>
              <button className={styles.btnSecondary} onClick={() => setMaintenanceModal(null)}>{t("fp.fermer")}</button>
            </div>
          </div>
        </div>
      )}

      {driverEditModal && driverEditForm && (
        <div className={styles.modalBackdrop} onClick={() => setDriverEditModal(null)}>
          <div className={styles.rejectModal} style={{ maxWidth: 560, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Pencil size={16} aria-hidden="true" /> {t("fp.modifier")} — {driverEditModal.firstName} {driverEditModal.lastName}</h3>

            <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "10px 0 16px" }}>
              {driverEditForm.profilePhoto
                ? <img src={driverEditForm.profilePhoto} alt="" style={{ width: 72, height: 72, borderRadius: "50%", objectFit: "cover" }} />
                : <div style={{ width: 72, height: 72, borderRadius: "50%", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.6rem" }}><IdCard size={16} aria-hidden="true" /></div>}
              <label className={styles.btnSecondary} style={{ cursor: "pointer" }}>
                {t("fp.changerPhoto")}
                <input type="file" accept="image/*" hidden onChange={handleDriverEditPhotoFile} />
              </label>
            </div>

            {/* ── Prix en tête (2026-12-25) : c'est ce qu'un chauffeur vient
                modifier le plus souvent ; ils étaient sous la photo, le
                téléphone, la description et le forfait — introuvables sur
                téléphone. Grille qui passe à 2 colonnes sur petit écran. */}
            <fieldset aria-label={t("fp.prixPrestation")} style={{ border: "1.5px solid #fed7aa", background: "#fff7ed", borderRadius: 10, padding: 10, margin: "0 0 12px" }}>
              <legend style={{ fontSize: ".85rem", fontWeight: 700, color: "#0f1b3f", padding: "0 6px" }}>{t("fp.prixPrestation")} ({driverEditForm.deviseSaisie})</legend>
              <p style={{ fontSize: ".75rem", color: "#64748b", margin: "0 0 6px" }}>{t("fp.tarifNecessaire")}</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
                {[["tarifHeure", t("fp.tarifHeure")], ["tarifDemiJournee", t("fp.tarifDemi")], ["tarif", t("fp.tarifJour")], ["tarifMois", t("fp.tarifMois")]].map(([cle, libelle]) => (
                  <div key={cle}>
                    <label htmlFor={`drv-edit-${cle}`} style={{ fontSize: ".78rem", color: "#64748b" }}>{libelle}</label>
                    <input id={`drv-edit-${cle}`} type="number" inputMode="decimal" min="0" value={driverEditForm[cle]}
                      onChange={(e) => setDriverEditForm((p) => ({ ...p, [cle]: e.target.value }))} style={MI} />
                  </div>
                ))}
              </div>
            </fieldset>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.prenom")}</label>
                <input type="text" value={driverEditForm.firstName} onChange={(e) => setDriverEditForm((p) => ({ ...p, firstName: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.nom")}</label>
                <input type="text" value={driverEditForm.lastName} onChange={(e) => setDriverEditForm((p) => ({ ...p, lastName: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.telephone")}</label>
              <input type="text" value={driverEditForm.phone} onChange={(e) => setDriverEditForm((p) => ({ ...p, phone: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.titreProfil")}</label>
              <input type="text" value={driverEditForm.title} onChange={(e) => setDriverEditForm((p) => ({ ...p, title: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.description")}</label>
              <textarea rows={3} value={driverEditForm.description} onChange={(e) => setDriverEditForm((p) => ({ ...p, description: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem", resize: "vertical" }} />
            </div>

            {/* ── Transfert à prix fixe (2026-11-30) ───────────────────────── */}
            <div style={{ marginBottom: 10, padding: 10, border: "1px solid #e2e8f0", borderRadius: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".85rem", fontWeight: 700, cursor: "pointer" }}>
                <input type="checkbox" checked={driverEditForm.forfaitTransfert.actif}
                  onChange={(e) => setDriverEditForm((p) => ({ ...p, forfaitTransfert: { ...p.forfaitTransfert, actif: e.target.checked } }))} />
                {t("fp.transfertFixe")}
              </label>
              {driverEditForm.forfaitTransfert.actif && (
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 8, marginTop: 8 }}>
                  <div>
                    <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.trajet")}</label>
                    <input value={driverEditForm.forfaitTransfert.libelle} maxLength={80} placeholder={t("fp.trajetEx")}
                      onChange={(e) => setDriverEditForm((p) => ({ ...p, forfaitTransfert: { ...p.forfaitTransfert, libelle: e.target.value } }))} style={MI} />
                  </div>
                  <div>
                    <label style={{ fontSize: ".78rem", color: "#64748b" }}>Prix / trajet ({driverEditForm.deviseSaisie})</label>
                    <input type="number" min="0" value={driverEditForm.forfaitTransfert.prix}
                      onChange={(e) => setDriverEditForm((p) => ({ ...p, forfaitTransfert: { ...p.forfaitTransfert, prix: e.target.value } }))} style={MI} />
                  </div>
                  <div>
                    <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.dureeBloquee")}</label>
                    <select value={driverEditForm.forfaitTransfert.dureeHeures}
                      onChange={(e) => setDriverEditForm((p) => ({ ...p, forfaitTransfert: { ...p.forfaitTransfert, dureeHeures: Number(e.target.value) } }))} style={MI}>
                      {[1, 1.5, 2, 3, 4, 6].map((h) => <option key={h} value={h}>{String(h).replace(".", ",")} h</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* ── Zones tarifaires (outil du palier Essentiel) ───────────── */}
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>
                <MapPin size={16} aria-hidden="true" /> {t("fp.zonesTarifaires")} <span style={{ color: "#94a3b8" }}>{t("fp.inclusPro")}</span>
              </label>
              <p style={{ fontSize: ".75rem", color: "#94a3b8", margin: "2px 0 6px" }}>
                {t("fp.zonesAide")}
              </p>
              {driverEditForm.zonesTarifaires.map((z, i) => (
                <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6, alignItems: "center" }}>
                  <div style={{ flex: 2, minWidth: 160 }}>
                    <ChoixDansListe ariaLabel={t("fp.zone")} value={z.nom} options={zonesProposees(driverEditForm.ville, user?.country)} vide={t("fp.choisirZone")}
                      onChange={(v) => setDriverEditForm((p) => ({ ...p, zonesTarifaires: p.zonesTarifaires.map((x, idx) => idx === i ? { ...x, nom: v } : x) }))}
                      style={{ ...MI, marginTop: 0, width: "100%" }} />
                  </div>
                  <input type="number" inputMode="decimal" min="0" step="any" value={z.supplement ?? ""}
                    placeholder={symboleDe(driverEditForm.deviseSaisie)} aria-label={t("fp.supplementZone", { d: symboleDe(driverEditForm.deviseSaisie) })}
                    onChange={(e) => setDriverEditForm((p) => ({ ...p, zonesTarifaires: p.zonesTarifaires.map((x, idx) => idx === i ? { ...x, supplement: e.target.value } : x) }))}
                    style={{ ...MI, marginTop: 0, flex: 1 }} />
                  <button type="button" onClick={() => setDriverEditForm((p) => ({ ...p, zonesTarifaires: p.zonesTarifaires.filter((_, idx) => idx !== i) }))}
                    style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", fontSize: ".9rem" }} aria-label={t("fp.retirerZone")}>✕</button>
                </div>
              ))}
              <button type="button" disabled={driverEditForm.zonesTarifaires.length >= 12}
                onClick={() => setDriverEditForm((p) => ({ ...p, zonesTarifaires: [...p.zonesTarifaires, { nom: "", supplement: "" }] }))}
                style={{ padding: "5px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", background: "#fff", fontSize: ".78rem", cursor: "pointer" }}>
                {t("fp.ajouterZone")}
              </button>
            </div>

            {/* ── Mise à disposition longue durée (palier Business) ──────── */}
            {Number(driverEditForm.tarifMois) > 0 && (
              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>
                  <FileText size={16} aria-hidden="true" /> {t("fp.miseADispo")} <span style={{ color: "#94a3b8" }}>{t("fp.inclusPro")}</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".82rem", margin: "6px 0" }}>
                  <input type="checkbox" checked={driverEditForm.miseADisposition.active}
                    onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, active: e.target.checked } }))} />
                  {t("fp.miseADispoProposer")}
                </label>
                {driverEditForm.miseADisposition.active && (
                  <>
                    <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ fontSize: ".75rem", color: "#94a3b8" }}>{t("fp.engagementMin")}</label>
                        <input type="number" min="1" max="24" value={driverEditForm.miseADisposition.dureeMinMois}
                          onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, dureeMinMois: e.target.value } }))} style={MI} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ fontSize: ".75rem", color: "#94a3b8" }}>{t("fp.engagementMax")}</label>
                        <input type="number" min="1" max="36" value={driverEditForm.miseADisposition.dureeMaxMois}
                          onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, dureeMaxMois: e.target.value } }))} style={MI} />
                      </div>
                    </div>
                    {driverEditForm.miseADisposition.paliers.map((x, i) => (
                      <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6, alignItems: "center" }}>
                        <input type="number" min="1" value={x.aPartirDeMois} placeholder={t("fp.aPartirMois")}
                          onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, paliers: p.miseADisposition.paliers.map((y, idx) => idx === i ? { ...y, aPartirDeMois: e.target.value } : y) } }))}
                          style={{ ...MI, marginTop: 0, flex: 1 }} />
                        <input type="number" min="0" max="100" value={x.remisePourcent} placeholder={t("fp.remisePctCourt")}
                          onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, paliers: p.miseADisposition.paliers.map((y, idx) => idx === i ? { ...y, remisePourcent: e.target.value } : y) } }))}
                          style={{ ...MI, marginTop: 0, flex: 1 }} />
                        <button type="button" onClick={() => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, paliers: p.miseADisposition.paliers.filter((_, idx) => idx !== i) } }))}
                          style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", fontSize: ".9rem" }} aria-label={t("fp.retirerPalier")}>✕</button>
                      </div>
                    ))}
                    <button type="button" disabled={driverEditForm.miseADisposition.paliers.length >= 6}
                      onClick={() => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, paliers: [...p.miseADisposition.paliers, { aPartirDeMois: "", remisePourcent: "" }] } }))}
                      style={{ padding: "5px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", background: "#fff", fontSize: ".78rem", cursor: "pointer" }}>
                      {t("fp.ajouterPalierRemise")}
                    </button>
                    <textarea value={driverEditForm.miseADisposition.conditions} rows={2} maxLength={600}
                      onChange={(e) => setDriverEditForm((p) => ({ ...p, miseADisposition: { ...p.miseADisposition, conditions: e.target.value } }))}
                      style={MI} placeholder={t("fp.fournitures")} />
                  </>
                )}
              </div>
            )}

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.deviseAffichage")}</label>
              <select value={driverEditForm.currency || ""} onChange={(e) => setDriverEditForm((p) => ({ ...p, currency: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}>
                <option value="">{t("fp.deviseAuto")}</option>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
              <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                {driverEditForm.currency
                  ? t("fp.deviseFixeTarifs", { d: driverEditForm.currency })
                  : t("fp.deviseAutoTarifs")}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.zone")}</label>
                <input type="text" value={driverEditForm.zone} onChange={(e) => setDriverEditForm((p) => ({ ...p, zone: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }} htmlFor="drv-edit-ville">{t("fp.ville")}</label>
                <ChoixDansListe id="drv-edit-ville" ariaLabel={t("fp.ville")} value={driverEditForm.ville} options={villesDuPays(user?.country)}
                  vide={t("fp.choisirVille")} onChange={(v) => setDriverEditForm((p) => ({ ...p, ville: v }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.disponibilite")}</label>
              <input type="text" placeholder={t("fp.dispoEx")} value={driverEditForm.disponibilite} onChange={(e) => setDriverEditForm((p) => ({ ...p, disponibilite: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b", display: "block", marginBottom: 6 }}>{t("fp.categoriesPermis")}</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6 }}>
                {LICENSE_CATEGORIES.map((c) => (
                  <label key={c} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".78rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={driverEditForm.permisCategorie.includes(c)}
                      onChange={(e) => setDriverEditForm((p) => ({
                        ...p,
                        permisCategorie: e.target.checked
                          ? [...p.permisCategorie, c]
                          : p.permisCategorie.filter((x) => x !== c),
                      }))} />
                    {LICENSE_CATEGORY_LABELS[c] || c}
                  </label>
                ))}
              </div>
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, minHeight: 44, fontSize: ".85rem", cursor: "pointer" }}>
              <input type="checkbox" checked={!!driverEditForm.proposeEmploi}
                onChange={(e) => setDriverEditForm((p) => ({ ...p, proposeEmploi: e.target.checked }))} />
              {t("fp.embauche")}
            </label>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b", display: "block", marginBottom: 4 }}>
                CV {driverEditForm.proposeEmploi || Number(driverEditForm.tarifMois) > 0 ? t("fp.cvObl") : t("fp.facultatif")}
              </label>
              <label className={styles.btnSecondary} style={{ cursor: "pointer", display: "inline-block" }}>
                {driverEditCvName || (driverEditForm.cv ? t("fp.changerCv") : t("fp.ajouterCv"))}
                <input type="file" accept="application/pdf,image/*" hidden onChange={handleDriverEditCvFile} />
              </label>
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14, fontSize: ".85rem", cursor: "pointer" }}>
              <input type="checkbox" checked={driverEditForm.vehiculePersonnel}
                onChange={(e) => setDriverEditForm((p) => ({ ...p, vehiculePersonnel: e.target.checked }))} />
              {t("fp.vehiculePerso")}
            </label>

            {driverEditForm.vehiculePersonnel && (
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.typeVehicule")}</label>
                <input type="text" value={driverEditForm.typeVehicule} onChange={(e) => setDriverEditForm((p) => ({ ...p, typeVehicule: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem", marginBottom: 8 }} />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {driverEditForm.images.map((img, i) => (
                    <div key={i} style={{ position: "relative" }}>
                      <img src={img} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8 }} />
                      <button type="button" onClick={() => removeDriverEditVehiclePhoto(i)}
                        style={{ position: "absolute", top: -6, right: -6, background: "#dc2626", color: "#fff", border: "none", borderRadius: "50%", width: 20, height: 20, fontSize: ".7rem", cursor: "pointer" }}>×</button>
                    </div>
                  ))}
                  {driverEditForm.images.length < 6 && (
                    <label style={{ width: 64, height: 64, border: "1.5px dashed #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.3rem", color: "#94a3b8" }}>
                      +
                      <input type="file" accept="image/*" multiple hidden onChange={(e) => addDriverEditVehiclePhotos(e.target.files)} />
                    </label>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className={styles.btnSecondary} onClick={() => setDriverEditModal(null)}>{t("fp.annuler")}</button>
              <button className={styles.btnAccept} disabled={driverEditSaving} onClick={handleSaveDriverEdit}>
                {driverEditSaving ? t("fp.enregistrement") : t("fp.enregistrer")}
              </button>
            </div>
          </div>
        </div>
      )}

      {partEditModal && partEditForm && (
        <div className={styles.modalBackdrop} onClick={() => { setPartEditModal(null); setPartEditForm(null); }}>
          <div className={styles.rejectModal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, maxHeight: "85vh", overflowY: "auto" }}>
            <h3><Pencil size={16} aria-hidden="true" /> {t("fp.modifier")} — {partEditModal.title}</h3>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.titre")}
                <input type="text" value={partEditForm.title} onChange={(e) => setPartEditForm((p) => ({ ...p, title: e.target.value }))} style={MI} maxLength={160} />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.fabricant")}
                  <input type="text" value={partEditForm.brand} onChange={(e) => setPartEditForm((p) => ({ ...p, brand: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.reference")}
                  <input type="text" value={partEditForm.reference} onChange={(e) => setPartEditForm((p) => ({ ...p, reference: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.etat")}
                  <select value={partEditForm.condition} onChange={(e) => setPartEditForm((p) => ({ ...p, condition: e.target.value }))} style={MI}>
                    {PART_CONDITIONS.map((c) => <option key={c} value={c}>{PART_CONDITION_LABELS[c]}</option>)}
                  </select></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.modeVente")}
                  <select value={partEditForm.saleMode} onChange={(e) => setPartEditForm((p) => ({ ...p, saleMode: e.target.value }))} style={MI}>
                    {Object.entries(PART_SALE_MODE_LABELS).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                  </select></label>
              </div>
              {partEditForm.saleMode === "import" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.paysOrigine")}
                    <select value={partEditForm.originCountry} onChange={(e) => setPartEditForm((p) => ({ ...p, originCountry: e.target.value }))} style={MI}>
                      <option value="">—</option>
                      {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                    </select></label>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.delaiJours")}
                    <input type="number" min="1" max="120" value={partEditForm.leadTimeDays} onChange={(e) => setPartEditForm((p) => ({ ...p, leadTimeDays: e.target.value }))} style={MI} /></label>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>Frais d'importation ({symboleDe(partEditForm.priceCurrency)} / commande)
                    <input type="number" min="0" value={partEditForm.importFees} onChange={(e) => setPartEditForm((p) => ({ ...p, importFees: e.target.value }))} style={MI} /></label>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.acompte")}
                    <input type="number" min="0" max="100" value={partEditForm.depositPercent} onChange={(e) => setPartEditForm((p) => ({ ...p, depositPercent: e.target.value }))} style={MI} /></label>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.prixUnitaire")}
                  <input type="number" min="0" value={partEditForm.priceEntry} onChange={(e) => setPartEditForm((p) => ({ ...p, priceEntry: e.target.value }))} style={MI} /></label>
                {/* Devise de la pièce (celle de son pays) : fixe, aucun montant n'est converti. */}
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.devise")}
                  <input type="text" value={partEditForm.priceCurrency} readOnly style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.stock")}
                  <input type="number" min="0" value={partEditForm.stock} placeholder={t("fp.surCommande")} onChange={(e) => setPartEditForm((p) => ({ ...p, stock: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.qteMin")}
                  <input type="number" min="1" value={partEditForm.minOrderQty} onChange={(e) => setPartEditForm((p) => ({ ...p, minOrderQty: e.target.value }))} style={MI} /></label>
              </div>
              {partEditForm.stock !== "" && (
                <label style={{ fontSize: ".78rem", color: "#64748b", display: "block", marginBottom: 10 }}>
                  {t("fp.alerterSous")} <span style={{ color: "#94a3b8" }}>{t("fp.alerteAide")}</span>
                  <input type="number" min="0" value={partEditForm.seuilStockBas} placeholder={t("fp.ex3")}
                    onChange={(e) => setPartEditForm((p) => ({ ...p, seuilStockBas: e.target.value }))} style={MI} />
                </label>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.livraison")}
                  <select value={partEditForm.shippingMode} onChange={(e) => setPartEditForm((p) => ({ ...p, shippingMode: e.target.value }))} style={MI}>
                    {PART_SHIPPING_MODES.map((m) => <option key={m} value={m}>{PART_SHIPPING_MODE_LABELS[m]}</option>)}
                  </select></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.forfait", { d: symboleDe(partEditForm.priceCurrency) })}
                  <input type="number" min="0" value={partEditForm.forfait} disabled={partEditForm.shippingMode !== "forfait"} onChange={(e) => setPartEditForm((p) => ({ ...p, forfait: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.offerteDes", { d: symboleDe(partEditForm.priceCurrency) })}
                  <input type="number" min="0" value={partEditForm.freeAbove} disabled={partEditForm.shippingMode !== "forfait"} onChange={(e) => setPartEditForm((p) => ({ ...p, freeAbove: e.target.value }))} style={MI} /></label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 2fr", gap: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.delaiMin")}
                  <input type="number" min="0" value={partEditForm.deliveryDaysMin} onChange={(e) => setPartEditForm((p) => ({ ...p, deliveryDaysMin: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.delaiMax")}
                  <input type="number" min="0" value={partEditForm.deliveryDaysMax} onChange={(e) => setPartEditForm((p) => ({ ...p, deliveryDaysMax: e.target.value }))} style={MI} /></label>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.villeExpedition")}
                  <input type="text" value={partEditForm.ville} onChange={(e) => setPartEditForm((p) => ({ ...p, ville: e.target.value }))} style={MI} /></label>
              </div>
              {/* Zones tarifaires — un forfait par groupe de pays. Sans elles,
                  livrer dans sa propre ville coûte au client le même prix qu'à
                  l'autre bout du corridor. */}
              {partEditForm.shippingMode === "forfait" && (
                <label style={{ fontSize: ".78rem", color: "#64748b", display: "block" }}>
                  {t("fp.fraisPortZone")} <span style={{ color: "#94a3b8" }}>{t("fp.fraisPortAide1")} <SymboleDevise /> {t("fp.fraisPortAide2")}</span>
                  <textarea
                    rows={3}
                    value={partEditForm.zonesTexte}
                    onChange={(e) => setPartEditForm((p) => ({ ...p, zonesTexte: e.target.value }))}
                    placeholder={t("fp.fraisPortEx")}
                    style={{ ...MI, fontFamily: "monospace", resize: "vertical" }}
                  />
                </label>
              )}
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.compatibilite")}
                <input type="text" value={partEditForm.compatibilityText} onChange={(e) => setPartEditForm((p) => ({ ...p, compatibilityText: e.target.value }))} style={MI} maxLength={500} /></label>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.description")}
                <textarea rows={3} value={partEditForm.description} onChange={(e) => setPartEditForm((p) => ({ ...p, description: e.target.value }))} style={MI} maxLength={4000} /></label>
              <div>
                <span style={{ fontSize: ".78rem", color: "#64748b" }}>Photos ({partEditForm.images.length}/8)</span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                  {partEditForm.images.map((img, i) => (
                    <div key={i} style={{ position: "relative" }}>
                      <img src={img} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8, border: "1px solid #e2e8f0" }} />
                      <button type="button" onClick={() => setPartEditForm((p) => ({ ...p, images: p.images.filter((_, idx) => idx !== i) }))}
                        style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: "none", background: "#dc2626", color: "#fff", fontSize: 11, cursor: "pointer" }}>✕</button>
                    </div>
                  ))}
                  {partEditForm.images.length < 8 && (
                    <label style={{ width: 64, height: 64, border: "1.5px dashed #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 20 }}>
                      +
                      <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
                        const files = Array.from(e.target.files || []).slice(0, 8 - partEditForm.images.length);
                        const lus = await Promise.all(files.map((f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); })));
                        setPartEditForm((p) => ({ ...p, images: [...p.images, ...lus] }));
                      }} />
                    </label>
                  )}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
              <button className={styles.btnSecondary} onClick={() => { setPartEditModal(null); setPartEditForm(null); }}>{t("fp.annuler")}</button>
              <button className={styles.btnAccept} disabled={partEditSaving} onClick={handleSavePartEdit}>{partEditSaving ? t("fp.enregistrement") : t("fp.enregistrer")}</button>
            </div>
          </div>
        </div>
      )}

      {activityEditModal && activityEditForm && (
        <div className={styles.modalBackdrop} onClick={() => setActivityEditModal(null)}>
          <div className={styles.rejectModal} style={{ maxWidth: 560, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Pencil size={16} aria-hidden="true" /> {t("fp.modifier")} — {activityEditModal.title}</h3>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b", display: "block", marginBottom: 6 }}>{t("fp.typeActivite")}</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 6 }}>
                {ACTIVITY_TYPES.map((ty) => (
                  <button key={ty} type="button" onClick={() => setActivityEditForm((p) => ({ ...p, activityType: ty }))}
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "8px 4px",
                      borderRadius: 8, cursor: "pointer", fontSize: ".72rem", fontFamily: "inherit",
                      border: `1.5px solid ${activityEditForm.activityType === ty ? "#1e3a6e" : "#e2e8f0"}`,
                      background: activityEditForm.activityType === ty ? "#eef1f8" : "#fff",
                      color: activityEditForm.activityType === ty ? "#0f1b3f" : "#475569" }}>
                    <span style={{ fontSize: "1.2rem" }}>{ACTIVITY_TYPE_ICONS[ty] || <Ticket size={16} aria-hidden="true" />}</span>
                    {ACTIVITY_TYPE_LABELS[ty] || ty}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.titreAnnonce")}</label>
              <input type="text" value={activityEditForm.title} onChange={(e) => setActivityEditForm((p) => ({ ...p, title: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.description")}</label>
              <textarea rows={3} value={activityEditForm.description} onChange={(e) => setActivityEditForm((p) => ({ ...p, description: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem", resize: "vertical" }} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.ville")}</label>
                <input type="text" value={activityEditForm.ville} onChange={(e) => setActivityEditForm((p) => ({ ...p, ville: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.adresse")}</label>
                <input type="text" value={activityEditForm.adresse} onChange={(e) => setActivityEditForm((p) => ({ ...p, adresse: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.prix")}</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input type="number" min="0" value={activityEditPriceEntry} onChange={(e) => setActivityEditPriceEntry(e.target.value)}
                    style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
                  <select value={activityEditPriceCurrency} onChange={(e) => {
                    const code = e.target.value; // montant converti, pas réinterprété
                    setActivityEditPriceEntry((m) => convertirSaisie(m, activityEditPriceCurrency, code, rateFromUSD));
                    setActivityEditEssaiPriceEntry((m) => convertirSaisie(m, activityEditPriceCurrency, code, rateFromUSD));
                    setActivityEditPriceCurrency(code);
                  }}
                    style={{ padding: "7px 6px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}>
                    {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.unitePrix")}</label>
                <select value={activityEditForm.priceUnit} onChange={(e) => setActivityEditForm((p) => ({ ...p, priceUnit: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}>
                  {ACTIVITY_PRICE_UNITS.map((u) => <option key={u} value={u}>{u === "per_person" ? t("fp.parPersonne") : t("fp.forfaitSortie")}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.dureeSession")}</label>
                <input type="number" min="1" value={activityEditForm.durationMinutes} onChange={(e) => setActivityEditForm((p) => ({ ...p, durationMinutes: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.capacite")}</label>
                <input type="number" min="1" value={activityEditForm.capacity} onChange={(e) => setActivityEditForm((p) => ({ ...p, capacity: e.target.value }))}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
              </div>
            </div>

            {/* ── Tarifs de groupe (outil du palier Business) ───────────── */}
            {activityEditForm.priceUnit === "per_person" && (
              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: ".78rem", color: "#64748b" }}>
                  <Users size={16} aria-hidden="true" /> {t("fp.tarifsGroupe")} <span style={{ color: "#94a3b8" }}>{t("fp.inclusPro")}</span>
                </label>
                <p style={{ fontSize: ".75rem", color: "#94a3b8", margin: "2px 0 6px" }}>
                  {t("fp.groupeAide")}
                </p>
                {activityEditForm.tarifsGroupe.map((x, i) => (
                  <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6, alignItems: "center" }}>
                    <input type="number" min="2" value={x.aPartirDe} placeholder={t("fp.aPartirPers")}
                      onChange={(e) => setActivityEditForm((p) => ({ ...p, tarifsGroupe: p.tarifsGroupe.map((y, idx) => idx === i ? { ...y, aPartirDe: e.target.value } : y) }))}
                      style={{ ...MI, marginTop: 0, flex: 1 }} />
                    <input type="number" inputMode="decimal" min="0" step="any" value={x.prixParPersonne ?? ""}
                      placeholder={t("fp.prixPers", { d: symboleDe(activityEditPriceCurrency) })} aria-label={t("fp.prixParPersonne", { d: symboleDe(activityEditPriceCurrency) })}
                      onChange={(e) => setActivityEditForm((p) => ({ ...p, tarifsGroupe: p.tarifsGroupe.map((y, idx) => idx === i ? { ...y, prixParPersonne: e.target.value } : y) }))}
                      style={{ ...MI, marginTop: 0, flex: 1 }} />
                    <button type="button" onClick={() => setActivityEditForm((p) => ({ ...p, tarifsGroupe: p.tarifsGroupe.filter((_, idx) => idx !== i) }))}
                      style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", fontSize: ".9rem" }} aria-label={t("fp.retirerPalier")}>✕</button>
                  </div>
                ))}
                <button type="button" disabled={activityEditForm.tarifsGroupe.length >= 6}
                  onClick={() => setActivityEditForm((p) => ({ ...p, tarifsGroupe: [...p.tarifsGroupe, { aPartirDe: "", prixParPersonne: "" }] }))}
                  style={{ padding: "5px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", background: "#fff", fontSize: ".78rem", cursor: "pointer" }}>
                  {t("fp.ajouterPalierGroupe")}
                </button>
              </div>
            )}

            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontSize: ".85rem", cursor: "pointer" }}>
              <input type="checkbox" checked={!!activityEditForm.weatherDependent}
                onChange={(e) => setActivityEditForm((p) => ({ ...p, weatherDependent: e.target.checked }))} />
              <Sun size={16} aria-hidden="true" /> {t("fp.meteo")}
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontSize: ".85rem", cursor: "pointer" }}>
              <input type="checkbox" checked={activityEditForm.essaiDisponible}
                onChange={(e) => setActivityEditForm((p) => ({ ...p, essaiDisponible: e.target.checked }))} />
              {t("fp.essai")}
            </label>

            {activityEditForm.essaiDisponible && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
                <div>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.dureeEssai")}</label>
                  <input type="number" min="1" value={activityEditForm.essaiDurationMinutes} onChange={(e) => setActivityEditForm((p) => ({ ...p, essaiDurationMinutes: e.target.value }))}
                    style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
                </div>
                <div>
                  <label style={{ fontSize: ".78rem", color: "#64748b" }}>{t("fp.prixEssai", { d: activityEditPriceCurrency })}</label>
                  <input type="number" min="0" value={activityEditEssaiPriceEntry} onChange={(e) => setActivityEditEssaiPriceEntry(e.target.value)}
                    style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
                </div>
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: ".78rem", color: "#64748b", display: "block", marginBottom: 6 }}>{t("fp.photos")}</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {activityEditForm.images.map((img, i) => (
                  <div key={i} style={{ position: "relative" }}>
                    <img src={img} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8 }} />
                    <button type="button" onClick={() => removeActivityEditPhoto(i)}
                      style={{ position: "absolute", top: -6, right: -6, background: "#dc2626", color: "#fff", border: "none", borderRadius: "50%", width: 20, height: 20, fontSize: ".7rem", cursor: "pointer" }}>×</button>
                  </div>
                ))}
                {activityEditForm.images.length < 8 && (
                  <label style={{ width: 64, height: 64, border: "1.5px dashed #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.3rem", color: "#94a3b8" }}>
                    +
                    <input type="file" accept="image/*" multiple hidden onChange={(e) => addActivityEditPhotos(e.target.files)} />
                  </label>
                )}
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className={styles.btnSecondary} onClick={() => setActivityEditModal(null)}>{t("fp.annuler")}</button>
              <button className={styles.btnAccept} disabled={activityEditSaving} onClick={handleSaveActivityEdit}>
                {activityEditSaving ? t("fp.enregistrement") : t("fp.enregistrer")}
              </button>
            </div>
          </div>
        </div>
      )}

      {blackoutModal && (
        <div className={styles.modalBackdrop} onClick={() => setBlackoutModal(null)}>
          <div className={styles.rejectModal} style={{ maxWidth: 520, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Ban size={16} aria-hidden="true" /> {t("fp.conges")} — {blackoutModal.firstName} {blackoutModal.lastName}</h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              {t("fp.congesChauffeur")}
            </p>

            <div style={{ background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <input type="date" value={blackoutForm.start} onChange={(e) => setBlackoutForm((p) => ({ ...p, start: e.target.value }))}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                <input type="date" value={blackoutForm.end} onChange={(e) => setBlackoutForm((p) => ({ ...p, end: e.target.value }))}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
              </div>
              <input type="text" placeholder={t("fp.motifOpt")} value={blackoutForm.reason}
                onChange={(e) => setBlackoutForm((p) => ({ ...p, reason: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
              <button className={styles.btnAccept} disabled={blackoutSaving || !blackoutForm.start || !blackoutForm.end}
                onClick={handleAddBlackout} style={{ marginTop: 8 }}>
                {blackoutSaving ? t("fp.envoi") : "+ Bloquer cette période"}
              </button>
            </div>

            {(blackoutModal.blackoutDates || []).length === 0 ? (
              <p style={{ fontSize: ".85rem", color: "#94a3b8" }}>{t("fp.aucunePeriodeBloquee")}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {blackoutModal.blackoutDates.map((b) => (
                  <div key={b._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem" }}>
                    <div>
                      <strong>{new Date(b.start).toLocaleDateString("fr-FR")} → {new Date(b.end).toLocaleDateString("fr-FR")}</strong>
                      {b.reason && <p style={{ margin: "2px 0 0", color: "#64748b" }}>{b.reason}</p>}
                    </div>
                    <button onClick={() => handleRemoveBlackout(b._id)} style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: ".8rem" }} aria-label={t("fp.supprimer")}><Trash2 size={16} aria-hidden="true" /></button>
                  </div>
                ))}
              </div>
            )}

            <div className={styles.rejectActions} style={{ marginTop: 14 }}>
              <button className={styles.btnSecondary} onClick={() => setBlackoutModal(null)}>{t("fp.fermer")}</button>
            </div>
          </div>
        </div>
      )}

      {activityBlackoutModal && (
        <div className={styles.modalBackdrop} onClick={() => setActivityBlackoutModal(null)}>
          <div className={styles.rejectModal} style={{ maxWidth: 520, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Ban size={16} aria-hidden="true" /> {t("fp.conges")} — {activityBlackoutModal.title}</h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              {t("fp.congesActivite")}
            </p>

            <div style={{ background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <input type="date" value={activityBlackoutForm.start} onChange={(e) => setActivityBlackoutForm((p) => ({ ...p, start: e.target.value }))}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                <input type="date" value={activityBlackoutForm.end} onChange={(e) => setActivityBlackoutForm((p) => ({ ...p, end: e.target.value }))}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
              </div>
              <input type="text" placeholder={t("fp.motifOpt")} value={activityBlackoutForm.reason}
                onChange={(e) => setActivityBlackoutForm((p) => ({ ...p, reason: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
              <button className={styles.btnAccept} disabled={activityBlackoutSaving || !activityBlackoutForm.start || !activityBlackoutForm.end}
                onClick={handleAddActivityBlackout} style={{ marginTop: 8 }}>
                {activityBlackoutSaving ? t("fp.envoi") : "+ Bloquer cette période"}
              </button>
            </div>

            {(activityBlackoutModal.blackoutDates || []).length === 0 ? (
              <p style={{ fontSize: ".85rem", color: "#94a3b8" }}>{t("fp.aucunePeriodeBloquee")}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activityBlackoutModal.blackoutDates.map((b) => (
                  <div key={b._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem" }}>
                    <div>
                      <strong>{new Date(b.start).toLocaleDateString("fr-FR")} → {new Date(b.end).toLocaleDateString("fr-FR")}</strong>
                      {b.reason && <p style={{ margin: "2px 0 0", color: "#64748b" }}>{b.reason}</p>}
                    </div>
                    <button onClick={() => handleRemoveActivityBlackout(b._id)} style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: ".8rem" }} aria-label={t("fp.supprimer")}><Trash2 size={16} aria-hidden="true" /></button>
                  </div>
                ))}
              </div>
            )}

            <div className={styles.rejectActions} style={{ marginTop: 14 }}>
              <button className={styles.btnSecondary} onClick={() => setActivityBlackoutModal(null)}>{t("fp.fermer")}</button>
            </div>
          </div>
        </div>
      )}

      {editModal && (
        <div className={styles.modalBackdrop} onClick={() => { setEditModal(null); setEditPhotos([]); }}>
          <div className={styles.rejectModal} style={{ maxWidth: 640, maxHeight: "88vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3><Pencil size={16} aria-hidden="true" /> {t("fp.modifier")} — {editModal.name}</h3>
            {editLoading || !editForm ? (
              <p style={{ textAlign: "center", color: "#94a3b8", padding: "2rem 0" }}>{t("fp.chargementAnnonce")}</p>
            ) : (
              <>
                {/* Type d'annonce */}
                <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                  {[{ v: "location", l: t("fp.location") }, { v: "vente", l: t("fp.vente") }].map((o) => (
                    <button key={o.v} type="button"
                      onClick={() => { setExportMode(false); setEditForm((p) => ({ ...p, type: o.v })); }}
                      style={{
                        flex: 1, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: ".85rem",
                        border: !exportMode && editForm.type === o.v ? "2px solid #ff4d2d" : "1.5px solid #e2e8f0",
                        background: !exportMode && editForm.type === o.v ? "rgba(255,77,45,.08)" : "#fff",
                        color: !exportMode && editForm.type === o.v ? "#ff4d2d" : "#475569",
                      }}>
                      {o.l}
                    </button>
                  ))}
                  <button type="button" onClick={() => setExportMode(true)}
                    style={{
                      flex: 1, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: ".85rem",
                      border: exportMode ? "2px solid #1e3a6e" : "1.5px solid #e2e8f0",
                      background: exportMode ? "rgba(30, 58, 110,.08)" : "#fff",
                      color: exportMode ? "#1e3a6e" : "#475569",
                    }}>
                    <Globe size={16} aria-hidden="true" /> {t("fp.exportation")}
                  </button>
                </div>

                {exportMode && (
                  <div style={{ marginBottom: 16, padding: 14, background: "#f8fafc", borderRadius: 10, border: "1.5px solid #e2e8f0" }}>
                    <p style={{ fontSize: ".8rem", color: "#475569", margin: "0 0 12px" }}>
                      {t(editForm.type === "vente" ? "fp.exportAideVente" : "fp.exportAideLocation")}
                    </p>
                    <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.prixExport")}</label>
                        <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                          value={exportForm.price} onChange={(e) => setExportForm((p) => ({ ...p, price: e.target.value }))} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.devise")}</label>
                        <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                          value={exportForm.currency} onChange={(e) => setExportForm((p) => ({ ...p, currency: e.target.value }))}>
                          {IE_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                        </select>
                      </div>
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.paysDestination")}</label>
                      <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                        <input list="dl-export-avail" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", flex: 1 }}
                          value={exportAvailText} onChange={(e) => setExportAvailText(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addExportAvail())}
                          placeholder={t("fp.paysEx")} />
                        <datalist id="dl-export-avail">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>
                        <button type="button" onClick={addExportAvail}
                          style={{ padding: "8px 14px", background: "#1e3a6e", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}>+</button>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {exportForm.availableIn.map((c) => (
                          <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(30, 58, 110,.1)", color: "#1e3a6e", borderRadius: 99, padding: "3px 10px", fontSize: ".78rem", fontWeight: 600 }}>
                            {getCountryFlag(c)} {c}
                            <button onClick={() => setExportForm((p) => ({ ...p, availableIn: p.availableIn.filter((x) => x !== c) }))}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "#1e3a6e", padding: 0, lineHeight: 1 }}>×</button>
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className={styles.rejectActions}>
                      <button className={styles.btnAccept} onClick={handleConvertToExport} disabled={exportSaving}>
                        {exportSaving ? "Conversion…" : t("fp.transformerExport")}
                      </button>
                      <button className={styles.btnSecondary} onClick={() => setExportMode(false)}>{t("fp.annuler")}</button>
                    </div>
                  </div>
                )}

                {/* Photos */}
                {!exportMode && (<>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 6 }}>Photos ({editPhotos.length}/6)</label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                    {editPhotos.map((p) => (
                      <div key={p.id} style={{ position: "relative", width: 72, height: 72 }}>
                        <img src={p.preview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8 }} />
                        <button type="button" onClick={() => removeEditPhoto(p.id)}
                          style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: "none", background: "#dc2626", color: "#fff", cursor: "pointer", fontSize: ".7rem", lineHeight: 1 }}>✕</button>
                      </div>
                    ))}
                    {editPhotos.length < 6 && (
                      <label style={{ width: 72, height: 72, border: "1.5px dashed #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.4rem", color: "#94a3b8" }}>
                        +
                        <input type="file" accept="image/*" multiple hidden onChange={(e) => addEditPhotos(e.target.files)} />
                      </label>
                    )}
                  </div>
                  <p style={{ fontSize: ".72rem", color: "#94a3b8", margin: 0 }}>{t("fp.premierePhoto")}</p>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.titreAnnonce")}</label>
                  <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} />
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.marque")}</label>
                    <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.marque} onChange={(e) => setEditForm((p) => ({ ...p, marque: e.target.value }))} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.modele")}</label>
                    <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.modele} onChange={(e) => setEditForm((p) => ({ ...p, modele: e.target.value }))} />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.annee")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.annee} onChange={(e) => setEditForm((p) => ({ ...p, annee: e.target.value }))}>
                      {Array.from({ length: 30 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.etatGeneral")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.etat} onChange={(e) => setEditForm((p) => ({ ...p, etat: e.target.value }))}>
                      {["Neuf", "Comme neuf", "Bon état", "À réparer"].map((e_) => <option key={e_} value={e_}>{libelleOu(t, `fp.etat.${ETAT_CLE[e_]}`, e_)}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.couleur")}</label>
                    <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.couleur} onChange={(e) => setEditForm((p) => ({ ...p, couleur: e.target.value }))} />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 140px" }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.typeVehicule")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.vehicleType} onChange={(e) => setEditForm((p) => ({ ...p, vehicleType: e.target.value }))}>
                      {["SUV", "Berline", "Sportif", "Citadine", "Monospace", "Pick-up", "Cabriolet", "Utilitaire"].map((ty) => <option key={ty} value={ty}>{ty}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: "1 1 140px" }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.carburant")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.carburant} onChange={(e) => setEditForm((p) => ({ ...p, carburant: e.target.value }))}>
                      {["Essence", "Diesel", "Hybride", "Électrique", "GPL"].map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: "1 1 140px" }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.transmission")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.transmission} onChange={(e) => setEditForm((p) => ({ ...p, transmission: e.target.value }))}>
                      {["Automatique", "Manuelle"].map((ty) => <option key={ty} value={ty}>{ty}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.places")}</label>
                    <input type="number" min="1" max="20" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.nombrePlaces} onChange={(e) => setEditForm((p) => ({ ...p, nombrePlaces: e.target.value }))} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.portes")}</label>
                    <input type="number" min="2" max="6" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.nombrePortes} onChange={(e) => setEditForm((p) => ({ ...p, nombrePortes: e.target.value }))} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.kilometrage")}</label>
                    <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.kilometrage} onChange={(e) => setEditForm((p) => ({ ...p, kilometrage: e.target.value }))} />
                  </div>
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", marginBottom: 12 }}>
                  <input type="checkbox" checked={editForm.climatisation} onChange={(e) => setEditForm((p) => ({ ...p, climatisation: e.target.checked }))} />
                  <Snowflake size={16} aria-hidden="true" /> Climatisation
                </label>

                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
                      {editForm.type === "vente" ? t("fp.prixVente") : t("fp.prixJour")}
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", flex: 1 }}
                        value={editForm.type === "vente" ? editPriceEntryForSale : editPriceEntryPerDay}
                        onChange={(e) => handleEditPriceEntryChange(editForm.type === "vente" ? "priceForSale" : "pricePerDay", e.target.value)} />
                      <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "auto" }}
                        value={editPriceCurrency} onChange={(e) => handleEditPriceCurrencyChange(e.target.value)}>
                        {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                      </select>
                    </div>
                  </div>
                  {editForm.type !== "vente" && (
                    <div style={{ flex: 1 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.caution")}</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", flex: 1 }}
                          value={editCautionEntry} onChange={(e) => handleEditPriceEntryChange("caution", e.target.value)} />
                        <span style={{ display: "flex", alignItems: "center", padding: "0 8px", fontSize: "0.82rem", color: "#64748b" }}>{editPriceCurrency}</span>
                      </div>
                    </div>
                  )}
                  {editForm.type !== "vente" && (
                    <div style={{ flex: 1 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.tarifSemaine")}</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", flex: 1 }}
                          value={editWeekEntry} onChange={(e) => handleEditPriceEntryChange("pricePerWeek", e.target.value)} placeholder={t("fp.des7")} />
                        <span style={{ display: "flex", alignItems: "center", padding: "0 8px", fontSize: "0.82rem", color: "#64748b" }}>{editPriceCurrency}</span>
                      </div>
                    </div>
                  )}
                  {editForm.type !== "vente" && (
                    <div style={{ flex: 1 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.tarifMensuel")}</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", flex: 1 }}
                          value={editMonthEntry} onChange={(e) => handleEditPriceEntryChange("pricePerMonth", e.target.value)} placeholder={t("fp.des30")} />
                        <span style={{ display: "flex", alignItems: "center", padding: "0 8px", fontSize: "0.82rem", color: "#64748b" }}>{editPriceCurrency}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.deviseAffichage")}</label>
                  <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={editForm.currency || ""} onChange={(e) => setEditForm((p) => ({ ...p, currency: e.target.value }))}>
                    <option value="">{t("fp.deviseAuto")}</option>
                    {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </select>
                  <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                    {editForm.currency
                      ? t("fp.deviseFixePrix", { d: editForm.currency })
                      : t("fp.deviseAutoPrix")}
                  </span>
                </div>

                {editForm.type !== "vente" && (
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.dureeLocation")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.rentalDurationType} onChange={(e) => setEditForm((p) => ({ ...p, rentalDurationType: e.target.value }))}>
                      <option value="les_deux">{t("fp.courteLongue")}</option>
                      <option value="courte">{t("fp.courte")}</option>
                      <option value="longue">{t("fp.longue")}</option>
                    </select>
                  </div>
                )}

                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.pays")}</label>
                    <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.country} onChange={(e) => setEditForm((p) => ({ ...p, country: e.target.value }))}>
                      <option value="">{t("fp.nonPrecise")}</option>
                      {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.ville")}</label>
                    <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.ville} onChange={(e) => setEditForm((p) => ({ ...p, ville: e.target.value }))} />
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.adresse")}</label>
                  <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={editForm.adresse} onChange={(e) => setEditForm((p) => ({ ...p, adresse: e.target.value }))} />
                </div>

                {/* Bug réel corrigé (audit) : contactNom/contactTel sont saisis
                    une seule fois à la publication (identity.telephone, voir
                    VendorSubmit.jsx) et n'apparaissaient ensuite NULLE PART en
                    édition — aucun moyen de corriger un numéro faux ou de le
                    mettre à jour, alors que le backend l'accepte déjà (EDITABLE,
                    vehicleController.updateVehicle). */}
                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.nomContact")}</label>
                    <input type="text" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.contactNom} onChange={(e) => setEditForm((p) => ({ ...p, contactNom: e.target.value }))} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.telContact")}</label>
                    <input type="tel" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                      value={editForm.contactTel} onChange={(e) => setEditForm((p) => ({ ...p, contactTel: e.target.value }))} />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.description")}</label>
                  <textarea className={styles.rejectTextarea} rows={3}
                    value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
                    {editForm.type === "vente" ? t("fp.condVente") : t("fp.condLocation")}
                  </label>
                  {editForm.type === "vente" ? (
                    <textarea className={styles.rejectTextarea} rows={3}
                      placeholder={t("fp.condVenteEx")}
                      value={editForm.conditionsVente} onChange={(e) => setEditForm((p) => ({ ...p, conditionsVente: e.target.value }))} />
                  ) : (
                    <textarea className={styles.rejectTextarea} rows={3}
                      placeholder={t("fp.condLocationEx")}
                      value={editForm.conditionsLocation} onChange={(e) => setEditForm((p) => ({ ...p, conditionsLocation: e.target.value }))} />
                  )}
                </div>
                {editForm.type === "vente" && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                      <div style={{ flex: "1 1 160px" }}>
                        <label htmlFor="edit-mec" style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.premiereMec")}</label>
                        <input id="edit-mec" type="month" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                          value={editForm.miseEnCirculation} onChange={(e) => setEditForm((p) => ({ ...p, miseEnCirculation: e.target.value }))} />
                      </div>
                      <div style={{ flex: "2 1 220px" }}>
                        <label htmlFor="edit-vin" style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.vin")}</label>
                        <input id="edit-vin" type="text" maxLength={20} className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", textTransform: "uppercase" }}
                          placeholder={t("fp.vinEx")} value={editForm.vin} onChange={(e) => setEditForm((p) => ({ ...p, vin: e.target.value }))} />
                      </div>
                    </div>
                    <span style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.equipements")}</span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
                      {EQUIPEMENTS_VENTE.map(([cle, lib]) => (
                        <label key={cle} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", minHeight: 44, cursor: "pointer" }}>
                          <input type="checkbox" checked={editForm.equipements.includes(cle)}
                            onChange={() => setEditForm((p) => ({ ...p, equipements: p.equipements.includes(cle) ? p.equipements.filter((x) => x !== cle) : [...p.equipements, cle] }))} />
                          {lib}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                {editForm.type === "vente" && (
                  <div style={{ marginBottom: 14, padding: 12, background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", fontWeight: 700, marginBottom: editForm.leasing.disponible ? 10 : 0 }}>
                      <input type="checkbox" checked={editForm.leasing.disponible}
                        onChange={(e) => setEditForm((p) => ({ ...p, leasing: { ...p.leasing, disponible: e.target.checked } }))} />
                      <Landmark size={16} aria-hidden="true" /> {t("fp.optionLeasing")}
                    </label>
                    {editForm.leasing.disponible && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.apport", { d: editPriceCurrency })}</label>
                          <input type="number" min="0" step="any" inputMode="decimal" value={editForm.leasing.apportInitial ?? ""} aria-label={t("fp.apport", { d: editPriceCurrency })}
                            onChange={(e) => setEditForm((p) => ({ ...p, leasing: { ...p.leasing, apportInitial: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.mensualite", { d: editPriceCurrency })}</label>
                          <input type="number" min="0" step="any" inputMode="decimal" value={editForm.leasing.mensualite ?? ""} aria-label={t("fp.mensualite", { d: editPriceCurrency })}
                            onChange={(e) => setEditForm((p) => ({ ...p, leasing: { ...p.leasing, mensualite: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.duree")}</label>
                          <select value={editForm.leasing.duree}
                            onChange={(e) => setEditForm((p) => ({ ...p, leasing: { ...p.leasing, duree: Number(e.target.value) } }))}
                            style={{ width: "100%", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }}>
                            {[12, 24, 36, 48, 60].map((m) => <option key={m} value={m}>{m} mois</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.taux")}</label>
                          <input type="number" min="0" max="30" step="0.5" value={editForm.leasing.tauxInteret}
                            onChange={(e) => setEditForm((p) => ({ ...p, leasing: { ...p.leasing, tauxInteret: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {editForm.type === "vente" && (
                  <div style={{ marginBottom: 14, padding: 12, background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", fontWeight: 700, marginBottom: editForm.credit.disponible ? 10 : 0 }}>
                      <input type="checkbox" checked={editForm.credit.disponible}
                        onChange={(e) => setEditForm((p) => ({ ...p, credit: { ...p.credit, disponible: e.target.checked } }))} />
                      <CreditCard size={16} aria-hidden="true" /> {t("fp.optionCredit")}
                    </label>
                    {editForm.credit.disponible && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.apport", { d: editPriceCurrency })}</label>
                          <input type="number" min="0" step="any" inputMode="decimal" value={editForm.credit.apportInitial ?? ""} aria-label={t("fp.apport", { d: editPriceCurrency })}
                            onChange={(e) => setEditForm((p) => ({ ...p, credit: { ...p.credit, apportInitial: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.mensualite", { d: editPriceCurrency })}</label>
                          <input type="number" min="0" step="any" inputMode="decimal" value={editForm.credit.mensualite ?? ""} aria-label={t("fp.mensualite", { d: editPriceCurrency })}
                            onChange={(e) => setEditForm((p) => ({ ...p, credit: { ...p.credit, mensualite: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.duree")}</label>
                          <select value={editForm.credit.duree}
                            onChange={(e) => setEditForm((p) => ({ ...p, credit: { ...p.credit, duree: Number(e.target.value) } }))}
                            style={{ width: "100%", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }}>
                            {[12, 24, 36, 48, 60].map((m) => <option key={m} value={m}>{m} mois</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: ".76rem", color: "#64748b" }}>{t("fp.taux")}</label>
                          <input type="number" min="0" max="30" step="0.5" value={editForm.credit.tauxInteret}
                            onChange={(e) => setEditForm((p) => ({ ...p, credit: { ...p.credit, tauxInteret: e.target.value } }))}
                            style={{ width: "100%", boxSizing: "border-box", padding: "6px 9px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {editForm.type !== "vente" && (
                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.ageMin")}</label>
                      <input type="number" min="0" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                        value={editForm.ageMin} onChange={(e) => setEditForm((p) => ({ ...p, ageMin: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>{t("fp.dureeMin")}</label>
                      <input type="number" min="1" max="30" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                        value={editForm.dureeMinLocation} onChange={(e) => setEditForm((p) => ({ ...p, dureeMinLocation: e.target.value }))} />
                    </div>
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                  {editForm.type !== "vente" && (
                    <>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem" }}>
                        <input type="checkbox" checked={editForm.permisRequis} onChange={(e) => setEditForm((p) => ({ ...p, permisRequis: e.target.checked }))} />
                        {t("fp.permisRequis")}
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem" }}>
                        <input type="checkbox" checked={editForm.assuranceOptionnelle} onChange={(e) => setEditForm((p) => ({ ...p, assuranceOptionnelle: e.target.checked }))} />
                        {t("fp.assuranceOpt")}
                      </label>
                      {user?.partenaireVerifie ? (
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem" }}>
                          <input type="checkbox" checked={editForm.instantBook} onChange={(e) => setEditForm((p) => ({ ...p, instantBook: e.target.checked }))} />
                          <Zap size={16} aria-hidden="true" /> {t("fp.instantBook")}
                        </label>
                      ) : (
                        <p style={{ margin: 0, fontSize: ".78rem", color: "#94a3b8" }}>
                          <Zap size={16} aria-hidden="true" /> {t("fp.instantBookAttente")}
                        </p>
                      )}
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem" }}>
                        <input type="checkbox" checked={editForm.withDriver} onChange={(e) => setEditForm((p) => ({ ...p, withDriver: e.target.checked }))} />
                        {t("fp.avecChauffeur")}
                      </label>
                    </>
                  )}
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.85rem", fontWeight: 700 }}>
                    <input type="checkbox" checked={editForm.available} onChange={(e) => setEditForm((p) => ({ ...p, available: e.target.checked }))} />
                    {t("fp.disponible")}
                  </label>
                </div>
                <div className={styles.rejectActions}>
                  <button className={styles.btnAccept} onClick={handleSaveEdit} disabled={editSaving}>
                    {editSaving ? t("fp.envoi") : t("fp.enregistrer")}
                  </button>
                  <button className={styles.btnSecondary} onClick={() => { setEditModal(null); setEditPhotos([]); }}>{t("fp.annuler")}</button>
                </div>
                </>)}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
