# Système de paiement VIT AUTO — Phase 1 : audit de l'existant

Base auditée : `main` = `8ae88de` (identique à la production), 28 novembre 2026.
Aucun code modifié pendant cette phase.

## 0. Synthèse en cinq points

1. **Un système de paiement existe déjà, et il est bien construit** : passerelle multi-fournisseurs,
   webhooks signés, confirmation atomique et idempotente, remboursements tracés avec preuve,
   registre des commissions, factures mensuelles. Il est **fermé en production** par deux
   interrupteurs volontaires (`PAYMENTS_ENABLED`, `ENCAISSEMENT_TIERS_AUTORISE`).
2. **Aucun des trois prestataires visés n'est intégré.** Le code connaît Stripe, Wave, Orange Money
   et PayDunya, qui encaissent tous en USD ou en XOF. **Aucun n'encaisse en dirhams (MAD).**
   « GeniusPay, solution existante » : il n'y en a aucune trace dans le dépôt.
3. **L'acompte et le solde sont impossibles en l'état** : une réservation ne porte qu'un seul
   paiement (champ `Booking.payment` et index unique « un paiement actif par réservation »).
4. **La répartition automatique n'est confirmée chez aucun prestataire.** Sans elle, tout
   encaissement en ligne d'une prestation fait transiter l'argent du partenaire par le compte de
   VIT AUTO, ce qui est interdit par la règle du 31/10 et par la présente mission (§5).
5. **Plusieurs règles métier nécessaires n'existent pas** : taux d'acompte par service, règles
   d'annulation et de remboursement, devise d'encaissement, prise en charge des frais du
   prestataire. Elles doivent être fixées par l'exploitant (§7) : je n'invente aucune valeur.

## 1. Cartographie des modules existants

### Serveur

| Rôle | Fichier | État |
|---|---|---|
| Interrupteurs | `server/config/featureFlags.js` | `PAYMENTS_ENABLED`, `ENCAISSEMENT_TIERS_AUTORISE`, `IE_ESCROW_ENABLED` : tous fermés par défaut |
| Passerelle (abstraction) | `server/services/payment/gateway.js` | choix du fournisseur **par moyen de paiement** (`card` → Stripe, `wave`, `orange_money`) ; PayDunya prioritaire s'il est configuré ; simulateur interdit en production |
| Fournisseurs | `server/services/payment/providers/` | `stripeProvider`, `waveProvider`, `orangeMoneyProvider`, `paydunyaProvider`, `simulatedProvider` |
| Contrôleur | `server/controllers/paymentController.js` | initiation, statut, simulation, webhooks, liste admin, remboursement admin, `completePayment` / `failPayment` |
| Remboursements | `server/services/payment/refundService.js` | total et partiel, automatique (Stripe, Wave) ou manuel avec référence obligatoire, garde contre le double remboursement |
| Paiement | `server/models/Payment.js` | une cible exactement (réservation, demande de service, assurance), montant, devise, méthode, statut, référence externe, historique `remboursements` |
| Réservation et commande | `server/models/Booking.js` | **un seul modèle** pour location, chauffeur, loisirs, pièces (`type`), plus essai (vente, hors périmètre) et leasing |
| Registre | `server/models/CommissionLedger.js`, `server/utils/commissionLedger.js` | une ligne par transaction : commission due (`platform_fee`) ou reversement (`partner_direct`) |
| Factures de commission | `server/models/Invoice.js`, `invoiceController.js` | facture mensuelle par partenaire, PDF, marquage « payée » manuel |
| Grille tarifaire | `server/services/grilleTarifaire.js`, `pricingEngine.js` | taux versionnés, figés par réservation (`commissionFigee`, `grilleVersion`) |
| Portefeuilles | `server/models/Wallet.js`, `WalletTransaction.js` | **modèles morts** : aucun code ne les lit ni ne les écrit |
| Journal | `AuditLog` via `logPaymentEvent` | trace des confirmations et des échecs, **sans identifiant d'événement du prestataire** |
| Import/Export | `ieTransactionController.js` (séquestre) | **hors périmètre**, fermé, à ne pas toucher |

### Interface

| Espace | Écran | Ce qui existe |
|---|---|---|
| Client | `Booking.jsx` (location, chauffeur), `ActivityBooking.jsx`, `Dashboard.jsx` (« payer maintenant »), `PaymentResult.jsx`, `PaymentSimulate.jsx` | paiement intégral uniquement |
| Client | `PartOrder.jsx` | **aucun paiement en ligne** pour les pièces |
| Partenaire | `VendorDashboard.jsx` | reversements et commissions dues (deux encadrés depuis le 06/11), factures |
| Admin | `PaiementsSection.jsx` (contient `PaymentsSection.jsx`), `CommissionsSection.jsx`, `FacturesSection.jsx`, `LitigesSection.jsx` | liste paginée des paiements, remboursements, registre, factures, litiges ; pas de doublon |

### Périmètre de la mission dans le modèle `Booking`

| `Booking.type` | Service | Périmètre |
|---|---|---|
| `location` | location, avec ou sans chauffeur | **inclus** |
| `chauffeur` | chauffeur professionnel (heure, journée, mois, échéancier `chauffeur.contrat.echeances`) | **inclus** |
| `activite` | loisirs | **inclus** |
| `piece` | pièces détachées (acompte `piece.depositPercent` pour l'import) | **inclus** |
| `essai` | vente de véhicule par demande d'essai | **exclu** (achat direct) |
| `leasing` | leasing / crédit | **à confirmer** (§7, Q6) |
| `IETransaction` | import-export | **exclu** |

## 2. Ce qui fonctionne et est à conserver

- Confirmation atomique (`findOneAndUpdate` sur le statut) : un webhook rejoué ne renvoie ni
  deux reçus ni deux notifications.
- Signatures vérifiées sur corps brut (Stripe, Wave, Resend, WhatsApp), hash et relecture du statut
  chez PayDunya, jeton secret à usage unique pour Orange Money, limiteur dédié aux webhooks.
- Montant toujours relu en base (`montantTotal`), jamais depuis le navigateur ; un retour du
  navigateur ne confirme jamais un paiement (seul le webhook ou une relecture serveur le fait).
- Contrôle d'accès : seul le client de la commande (ou un admin) peut l'initier, la consulter ou la
  simuler.
- Remboursements : jamais « remboursé » sans identifiant du prestataire ou référence d'une opération
  réelle ; garde optimiste contre le double remboursement ; aucun remboursement automatique hors
  décision admin tant que l'encaissement pour tiers est fermé.
- Commission figée par réservation, grille versionnée avec préavis de 30 jours pour une hausse.
- Caution (`cautionAmount`, `cautionClaim`) déjà séparée du montant de la prestation : à garder
  hors de tout encaissement en ligne.

## 3. Anomalies et risques constatés

| # | Gravité | Constat | Où |
|---|---|---|---|
| R1 | Haute | Webhooks Stripe et Wave : le paiement est confirmé **sans comparer le montant ni la devise** reçus à ceux attendus. Seul PayDunya le fait. | `paymentController.stripeWebhook`, `waveWebhook` |
| R2 | Haute | Un remboursement Stripe est enregistré comme exécuté dès que l'appel API répond. Or Stripe peut le laisser `pending` puis le faire échouer, et aucun webhook de remboursement n'est traité. Le remboursement Wave est marqué « non testé » dans le code. | `refundService.js`, `stripeProvider.refund`, `waveProvider.refund` |
| R3 | Moyenne | Pas de journal des événements du prestataire avec identifiant unique : l'idempotence repose sur le seul statut du paiement. | `logPaymentEvent` (AuditLog) |
| R4 | Moyenne | Aucune expiration des paiements `pending` (sauf la session Stripe expirée). Un paiement abandonné reste en attente indéfiniment et sera réutilisé tel quel, même si le client change de moyen de paiement. | `initiatePayment` |
| R5 | Structurel | Un seul paiement par réservation : acompte puis solde impossibles. | `Booking.payment`, index `unique_active_payment_per_booking` |
| R6 | Structurel | Le registre n'admet qu'une ligne par transaction (index unique `transactionId + transactionType`) : impossible d'y inscrire séparément commission, part du partenaire, frais du prestataire et corrections après remboursement. | `CommissionLedger` |
| R7 | Structurel | Frais du prestataire jamais enregistrés. | `Payment` |
| R8 | Structurel | Aucune donnée de bénéficiaire exploitable : `PartnerOnboarding.paymentInfo` ne contient que `bankName` et `preferredCurrency`. Pas d'IBAN ou RIB structuré et chiffré, pas d'identifiant de bénéficiaire chez un prestataire, pas d'activation par pays. | `PartnerOnboarding.js` |
| R9 | Fonctionnel | Aucun fournisseur actuel n'encaisse en MAD, alors que le Maroc est le marché prioritaire. | `providers/*` |
| R10 | Fonctionnel | Le choix du fournisseur dépend du seul moyen de paiement, pas du pays, de la devise ni du service. | `gateway.fournisseurPour` |
| R11 | Fonctionnel | Pièces détachées : aucun paiement en ligne. L'acompte d'import est seulement noté reçu à la main (`depositReceivedAt`). | `PartOrder.jsx`, `bookingController` |
| R12 | Métier | Annulation par le client d'une réservation payée : remboursement **intégral** tenté, sans règle de délai ni de frais. La politique d'annulation d'une annonce est un **texte libre** (`Vehicle.cancellationPolicy`). | `cancelBookingByClient` |
| R13 | Contractuel | Les Conditions partenaires annoncent des frais de service client de 0,5 % (min. 1 $, max. 25 $), suspendus dans le code depuis b891fca. | `ConditionsPartenaires.jsx:140` |
| R14 | Dette | `Wallet` et `WalletTransaction` sont inutilisés. Ne pas les réactiver par défaut : un portefeuille interne qui détient des soldes de partenaires est un encaissement pour compte de tiers. | `models/` |

## 4. Prestataires : ce qui est public, ce qui reste à confirmer

Les informations ci-dessous viennent de pages publiques consultées le 28/11. Elles ne valent pas
confirmation contractuelle : chaque capacité marquée « à confirmer » doit l'être **par écrit** par
le prestataire.

| Capacité | ChariPay (Chari Money) | Attijari Payment | GeniusPay |
|---|---|---|---|
| Statut | Passerelle marchande marocaine | Filiale d'Attijariwafa bank, acquéreur depuis juillet 2025 (reprend des contrats CMI) | Agrégateur ivoirien ; ses CGU disent qu'il **n'est ni un PSP ni un établissement de paiement** |
| Documentation publique | Oui : sessions de paiement, liens, remboursements, statut de transaction, webhooks signés HMAC-SHA256, clés `chari_sk_test_` / `chari_sk_live_` | Non : « API et plugins » annoncés, aucune référence publique trouvée | Oui : paiements, payouts unitaires et par lot, wallets |
| Devise | MAD (cartes Visa, Mastercard, Maroc Pay, 3-D Secure) | MAD | XOF par défaut (EUR et USD annoncés), minimum 200 XOF |
| Bac à sable | Oui (clés de test) | À confirmer | À confirmer |
| Remboursement par API | Oui (documenté) | À confirmer | À confirmer |
| Répartition automatique entre bénéficiaires (*split*) | **Non documentée** : à confirmer (offre « Distribution » ?) | **Non documentée** | **Non** : seuls existent des payouts depuis le compte du marchand |
| Sous-marchands ou bénéficiaires KYC chez le prestataire | Le BaaS Chari Money gère des portefeuilles et un KYC : produit distinct, à confirmer pour un usage marketplace | À confirmer | Non documenté |
| Partenaires étrangers (France, Chine, Émirats) | À confirmer | À confirmer | Non : zone XOF |

**Conséquence.** Un payout effectué depuis le compte de VIT AUTO (GeniusPay, ou tout prestataire
sans *split*) suppose que l'argent du partenaire soit d'abord crédité à VIT AUTO : c'est le cas
interdit. Seul un prestataire qui encaisse **directement pour le compte du partenaire** (*split* ou
sous-marchand KYC) permet la répartition voulue au §5 de la mission.

Sources :
[documentation ChariPay](https://charipay.ma/en/blog/api-de-paiement-au-maroc),
[ChariPay chez Chari Group](https://chari.group/en/brands/charipay),
[API BaaS Chari Money](https://www.baas.ma/en/api-docs),
[FAQ Attijari Payment](https://attijaripayment.com/fr/questions-frequentes),
[reprise des contrats CMI](https://www.lenouvelliste.ma/le-cmi-cede-une-partie-de-ses-contrats-a-attijari-payment/),
[API marchand GeniusPay](https://pay.genius.ci/docs/api),
[API payout GeniusPay](https://pay.genius.ci/docs/payout-api),
[CGU GeniusPay](https://pay.genius.ci/mentions/cgu).

## 5. Architecture cible (compatible avec l'existant)

Principe : **étendre, pas remplacer.** Aucun nouveau système de paiement ni second registre.

1. **Passerelle** (`gateway.js`, conservée) : chaque fournisseur déclare ses **capacités** (pays,
   devises, services, remboursement total ou partiel, *split*, bénéficiaires, bac à sable). Le choix
   se fait sur pays × devise × service × capacité, selon une table d'activation par pays. Les
   fournisseurs actuels restent branchés tels quels.
2. **ChariPay** : premier nouveau fournisseur, en bac à sable seulement, en suivant le même contrat
   que les fournisseurs existants (`createCheckout`, `verifyWebhookSignature`, `refund`,
   `isConfigured`). Attijari Payment et GeniusPay ne sont pas codés tant qu'aucune documentation
   contractuelle n'est fournie : pas de simulation de capacités non confirmées.
3. **Paiements multiples par réservation** : `Payment` reçoit une nature (`integral`, `acompte`,
   `solde`) ; l'index unique devient « un paiement actif par réservation **et par nature** » ; le
   reste à payer est **calculé** depuis les paiements confirmés (jamais saisi). `Booking.payment`
   reste en place pour la compatibilité des écrans.
4. **Journal des événements du prestataire** : celui prévu en §7 de
   `docs/import-export-paiement-securise.md` (`EvenementPrestataire`, identifiant d'événement
   unique) : idempotence par événement, et non plus seulement par statut.
5. **Registre** : `CommissionLedger` est complété, pas doublé. Une nature de mouvement s'ajoute
   (commission, part partenaire, frais du prestataire, correction compensatoire) et l'unicité porte
   sur transaction + nature. Les lignes existantes restent valides (nature par défaut).
6. **Bénéficiaires** : profil de règlement du partenaire (pays, devise, coordonnées bancaires
   chiffrées avec `utils/fieldEncryption.js` déjà en place, identifiant de bénéficiaire par
   prestataire, statut KYB chez le prestataire, activation par pays et par prestataire).
7. **Interrupteurs inchangés** : tout ce qui encaisse pour un partenaire reste derrière
   `encaissementPourTiersOuvert()`. On ajoute seulement une condition : le fournisseur doit déclarer
   le *split* et le bénéficiaire doit être activé chez lui.

## 6. Plan de modification minimal proposé (à valider)

| Lot | Contenu | Dépend d'une décision ? | Change le comportement en production ? |
|---|---|---|---|
| 0 | Corriger R1 à R4 : contrôle montant et devise sur Stripe et Wave ; remboursement « en attente » jusqu'à confirmation du prestataire ; journal d'événements idempotent ; expiration des paiements en attente | Non | Non (paiements fermés) |
| 1 | Paiements multiples (nature, index, reste à payer calculé) + migration (`runOnceMigration`) : paiements existants → `integral` | Non | Non |
| 2 | Acompte configurable par service dans la configuration tarifaire existante (`PricingConfig`), et pièces branchées sur `piece.depositPercent` | **Oui : Q2** | Non |
| 3 | Capacités et routage multi-fournisseurs dans `gateway.js` + table d'activation par pays | Non | Non |
| 4 | Fournisseur ChariPay en bac à sable | Contrat ChariPay (clés de test) | Non |
| 5 | Profil de règlement partenaire et KYB prestataire | **Oui : Q1** | Non |
| 6 | Registre par nature de mouvement + frais du prestataire | **Oui : Q5** | Non |
| 7 | Écrans : solde à régler et historique (client), paiement des pièces, vue des règlements (partenaire), filtres et journal (admin), dans les écrans existants | Q2, Q3 | Non tant que les interrupteurs restent fermés |
| 8 | Règles d'annulation et de remboursement structurées | **Oui : Q3** | Oui, une fois activées |
| 9 | Tests (fonctionnels, sécurité, cohérence financière, non-régression) et dossier d'activation en production | Non | Non |

Les lots 0, 1 et 3 peuvent démarrer dès ton accord. Ils ne changent rien pour les utilisateurs
tant que les interrupteurs restent fermés.

## 7. Décisions à prendre avant les changements structurels

| # | Question | Pourquoi |
|---|---|---|
| Q1 | **Circuit de l'argent.** (a) *Split* chez un prestataire : bloqué tant qu'aucun ne le confirme par écrit. (b) En ligne, le client ne paie que la **commission de VIT AUTO** (revenu propre, déjà autorisé) et règle le reste au partenaire : cela règle aussi le recouvrement des commissions, mais modifie les CGV et demande l'avis du juriste. (c) Tout construire en bac à sable et garder l'encaissement fermé. | Règle du 31/10 et §5 de la mission |
| Q2 | Taux d'acompte et échéance du solde **par service** (location, chauffeur, loisirs, pièces). | Aucune valeur n'existe (sauf pièces importées, réglé par le vendeur) |
| Q3 | Règles d'annulation et de remboursement par service (délais, retenues). | Seul un texte libre existe ; l'annulation rembourse aujourd'hui tout |
| Q4 | Devise d'encaissement : celle de l'annonce (MAD, EUR…) ou une conversion ? | Montants stockés en USD, prix saisis en devise locale |
| Q5 | Qui supporte les frais du prestataire : VIT AUTO, le partenaire ou le client ? | Aucune règle |
| Q6 | Leasing et demandes de service ou d'assurance (déjà payables en ligne dans le code) : dans le périmètre ? | Non cités par la mission |
| Q7 | Clause « frais de service client 0,5 % » : la retirer ou la marquer suspendue ? | R13 |

## 8. Dépendances extérieures (bloquantes)

| Sujet | Responsable | État |
|---|---|---|
| Confirmation écrite du *split* ou des sous-marchands, des pays et devises couverts, des remboursements, des frais | ChariPay, Attijari Payment, GeniusPay | **Bloqué par les prestataires** |
| Clés de bac à sable ChariPay | Exploitant | À demander |
| Montage juridique (fonds de tiers, Office des Changes, TVA sur la commission, CGV) | Juriste | **Bloqué par une validation juridique** |
| Apple : aucun achat de fonctionnalité numérique hors achat intégré dans l'app iOS | Exploitant | Règle à respecter (prestations physiques non concernées) |
