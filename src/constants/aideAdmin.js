// ══════════════════════════════════════════════════════════════════════════════
// AIDE DE CHAQUE ONGLET D'ADMINISTRATION (lot 5 « clarté », 2026-12-10)
//
// Demande de l'exploitant : une interface compréhensible et facile à utiliser,
// par chaque poste. Sous le titre de l'onglet ouvert : à quoi il sert (role) et
// ce qu'on y fait (action), en une phrase chacun, sans jargon.
// src/constants/aideAdmin.test.js vérifie que CHAQUE onglet du menu a son aide.
// ══════════════════════════════════════════════════════════════════════════════

export const AIDE_ONGLETS = {
  // ── Pilotage ──
  mon_poste:          { role: "Votre file de travail : uniquement les dossiers de votre poste, du plus pressé au moins pressé.", action: "Prenez un dossier en charge, puis « Traiter » pour l'ouvrir. La Direction peut confier un dossier à un administrateur." },
  dashboard:          { role: "Les grands chiffres de la plateforme et tout ce qui attend une décision.", action: "Cliquez sur une ligne « À traiter » pour aller directement au bon onglet." },
  direction:          { role: "Le tableau de bord de la Direction : partenaires, offres, conversion, économie, délais de l'équipe.", action: "Choisissez une période ; exportez un tableau en CSV pour Excel." },
  validations:        { role: "Les actions sensibles proposées par un administrateur délégué, en attente de la Direction.", action: "Approuvez (l'action s'exécute) ou refusez avec un motif." },
  analytics:          { role: "Statistiques détaillées d'usage et de revenus.", action: "Consultez les tendances ; rien ne se modifie ici." },
  // ── Comptes et conformité ──
  users:              { role: "Tous les comptes : clients, partenaires, administrateurs.", action: "Recherchez un compte, changez son rôle, activez-le, bloquez-le ou supprimez-le." },
  kyc:                { role: "Les pièces d'identité envoyées pour vérification.", action: "Comparez la pièce et le selfie, puis validez, refusez ou demandez une nouvelle pièce." },
  partner_verif:      { role: "La vérification complète des partenaires (registre, représentant, documents).", action: "Cochez les points contrôlés ; le score de confiance se calcule tout seul." },
  // ── Partenaires ──
  secteurs:           { role: "Les demandes d'un partenaire pour exercer un métier supplémentaire.", action: "Acceptez ou refusez l'ouverture du secteur demandé." },
  founding_partners:  { role: "Le programme Partenaire Fondateur : lettres d'intention et accords.", action: "Suivez chaque dossier, envoyez ou relancez la signature." },
  partner_crm:        { role: "Le suivi commercial des partenaires et prospects.", action: "Notez les échanges, fixez la prochaine relance, attribuez un responsable." },
  pms_partners:       { role: "Les vitrines en ligne des partenaires (page /p/nom).", action: "Publiez ou masquez une vitrine, vérifiez son contenu." },
  // ── Annonces ──
  catalogue:          { role: "Les annonces de véhicules (location et vente) et celles qui attendent une validation.", action: "Validez, refusez avec un motif, ou corrigez une annonce." },
  chauffeurs:         { role: "Les profils chauffeur : en attente, publiés, retirés.", action: "Lisez le contrôle automatique et les pièces, puis validez, refusez ou retirez le profil." },
  activites:          { role: "Les activités de loisirs proposées par les partenaires.", action: "Validez ou refusez chaque activité en attente." },
  pieces:             { role: "Les pièces détachées mises en vente.", action: "Validez ou refusez les pièces en attente ; vérifiez prix et photos." },
  marketing:          { role: "La mise en avant sur le site et les contenus éditoriaux.", action: "Choisissez les annonces vedettes et réglez les règles de mise en avant." },
  ads:                { role: "Les emplacements publicitaires.", action: "Créez, activez ou arrêtez une publicité." },
  // ── Réservations et services ──
  bookings:           { role: "Toutes les réservations, de la demande à la fin de mission.", action: "Recherchez une réservation, suivez son statut, intervenez en cas de problème." },
  pending_validation: { role: "Les demandes de réservation et d'achat qui attendent l'accord de VIT AUTO.", action: "Approuvez (le partenaire est prévenu) ou refusez avec un motif." },
  contrats:           { role: "Les contrats générés pour les réservations.", action: "Consultez ou téléchargez un contrat." },
  sales_leads:        { role: "Les demandes d'essai pour l'achat d'un véhicule.", action: "Suivez chaque demande jusqu'à la vente ou l'abandon." },
  financement:        { role: "Les demandes de financement (crédit, leasing).", action: "Examinez la demande et transmettez-la ou répondez au client." },
  assurance:          { role: "Les demandes d'assurance des clients.", action: "Proposez une prime ou refusez la demande." },
  service_requests:   { role: "Les autres demandes de service (convoyage, entretien…).", action: "Acceptez ou refusez, puis suivez la prestation." },
  rental_policies:    { role: "Les conditions de location des partenaires (caution, kilométrage, annulation).", action: "Vérifiez que chaque politique est claire et conforme." },
  // ── Import-export ──
  import_export:      { role: "Les transactions et demandes d'import-export.", action: "Validez les achats directs, suivez chaque transaction jusqu'à la livraison." },
  exportateurs:       { role: "Les profils des partenaires exportateurs.", action: "Vérifiez les documents et validez ou refusez le profil." },
  dossiers_import:    { role: "Les dossiers d'importation des clients (documents, frais).", action: "Contrôlez les pièces fournies et l'avancement du dossier." },
  zone_transit:       { role: "Les véhicules en transit entre pays.", action: "Mettez à jour l'étape et l'emplacement de chaque véhicule." },
  logistique:         { role: "Les demandes de transport et leurs devis.", action: "Mettez en relation, suivez les devis et l'expédition." },
  transport:          { role: "Les tarifs de transport international par trajet.", action: "Ajoutez ou corrigez un tarif de ligne maritime ou routière." },
  import_cost:        { role: "Les paramètres de calcul des coûts d'importation.", action: "Ajustez droits, taxes et frais par pays." },
  // ── Finance ──
  factures:           { role: "Les factures de commission adressées aux partenaires.", action: "Suivez les paiements, relancez les factures échues." },
  tableau_finance:    { role: "Ce que VIT AUTO réclame et reçoit, par devise : à facturer, facturé, encaissé, reste dû, retards.", action: "Repérez les retards et téléchargez le relevé de compte d'un partenaire avant de le relancer." },
  commissions:        { role: "Le registre des commissions de chaque transaction.", action: "Contrôlez les montants et leur statut." },
  paiements:          { role: "Les paiements reçus (abonnements, mises en avant).", action: "Confirmez la réception d'un paiement déclaré." },
  reversements:       { role: "Les sommes dues aux partenaires.", action: "Enregistrez un reversement effectué avec sa référence." },
  business_config:    { role: "Les réglages métier : commissions, abonnements, devises par pays.", action: "Modifiez un réglage. Un administrateur délégué propose ; la Direction valide les changements sensibles." },
  // ── Support et modération ──
  litiges:            { role: "Les désaccords entre un client et un partenaire.", action: "Lisez les pièces des deux parties, demandez des preuves, rendez une décision." },
  support:            { role: "Les conversations avec les clients et partenaires qui écrivent au support.", action: "Répondez ; les conversations sans réponse sont en tête." },
  assistance:         { role: "Les demandes d'assistance (tickets).", action: "Prenez le ticket, répondez, passez-le en « résolu »." },
  chat_supervision:   { role: "Les conversations entre clients et partenaires.", action: "Consultez en cas de signalement ou de litige ; n'intervenez qu'à bon escient." },
  reports:            { role: "Les signalements envoyés par les utilisateurs.", action: "Examinez, prenez une mesure ou classez sans suite." },
  reviews:            { role: "Les avis laissés par les clients.", action: "Masquez un avis abusif ; les autres restent publiés." },
  // ── Communication ──
  notifications:      { role: "Les annonces envoyées aux utilisateurs.", action: "Rédigez un message et choisissez à qui l'envoyer." },
  whatsapp:           { role: "Le bot WhatsApp qui répond aux partenaires.", action: "Reprenez une conversation escaladée par le bot." },
  email_delivery:     { role: "L'état d'envoi des e-mails de la plateforme.", action: "Repérez les e-mails non remis et leur cause." },
  // ── Système ──
  roles:              { role: "Les comptes administrateurs et leur poste.", action: "Nommez un administrateur, attribuez-lui un poste, suspendez-le. Direction seulement." },
  audit:              { role: "Le journal de toutes les actions sensibles : qui, quoi, quand.", action: "Recherchez une action ; rien ne s'y modifie." },
  system_health:      { role: "L'état technique de la plateforme (serveur, base, services).", action: "Vérifiez qu'aucun service n'est en panne." },
};
