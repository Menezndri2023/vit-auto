# Système de paiement VIT AUTO — Phase 1 : audit de l'existant

Base auditée : `main` = `8ae88de` (identique à la production), 28 novembre 2026.
Aucun code modifié pendant la phase 1. Mis à jour le même jour avec les décisions de l'exploitant
(§7) et le lot 0 réalisé (§9).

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
| R12 | Métier | Annulation d'une réservation payée (par le client **ou** le partenaire) : `refundPayment` est appelé pour le **montant intégral**, sans règle de délai ni de frais. Depuis le 31/10, ce remboursement est neutralisé tant que l'encaissement pour tiers est fermé (l'équipe est alertée et décide), mais il redeviendrait intégral et automatique à l'ouverture. La politique d'annulation d'une annonce est un **texte libre** (`Vehicle.cancellationPolicy`). | `cancelBookingByClient`, `updateBookingStatus`, `refundService.js` |
| R13 | Contractuel | Les Conditions partenaires annoncent des frais de service client de 0,5 % (min. 1 $, max. 25 $), suspendus dans le code depuis b891fca. | `ConditionsPartenaires.jsx:140` |
| R15 | Haute | Wave et Orange Money reçoivent le montant **en USD arrondi à l'unité**, avec la devise `USD` : Wave n'encaisse qu'en XOF, et 45,50 $ deviendrait 46 $. Seul PayDunya convertit. | `waveProvider`, `orangeMoneyProvider` |
| R16 | Contractuel | Les frais de service client (0,5 %) sont **retirés de la part du partenaire** (`partnerPayout = total − commission − frais`) au lieu d'être une ligne à la charge du client. Sans effet aujourd'hui (frais suspendus), contraire à la décision Q7. | `bookingController` (4 calculs de `partnerPayout`) |
| R17 | Moyenne | Webhook Wave : le code lisait la session **à plat**, alors que Wave l'enveloppe dans `{ id, type, data }` (documentation publique). Une vraie notification n'aurait jamais été rattachée à son paiement. À confirmer en bac à sable. | `waveWebhook` |
| R18 | Moyenne | Un échec annoncé en retard pouvait faire passer un paiement **remboursé** à « échoué ». | `failPayment` |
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

## 6. Plan de modification révisé (décisions du 28/11 intégrées)

Feu vert de l'exploitant le 28/11 pour les lots structurels 1, 3, 6, 2 et 8 ; le périmètre des autres
demandes de service (Q6, dernier point) reste en attente.

| Lot | Contenu | État |
|---|---|---|
| 0 | Corrections R1–R4, R17, R18 ; périmètre verrouillé (Q6) | **TERMINÉE** (§9) |
| 1 | Plusieurs paiements par réservation, reste à payer calculé | **TERMINÉE** (§10) |
| 2 | Modalités choisies par le partenaire dans les bornes de VIT AUTO | **TERMINÉE**, inactive tant que l'exploitant n'a pas fixé les bornes (§10) |
| 3 | Devise de l'annonce, capacités des prestataires, conversion acceptée, activation par pays | **TERMINÉE** (§10) |
| 4 | Fournisseur ChariPay en bac à sable | **BLOQUÉE PAR UN PRESTATAIRE** (clés de test) |
| 5 | Profil de règlement partenaire, bénéficiaire chez le prestataire (*split*) | **BLOQUÉE PAR UN PRESTATAIRE** (confirmation écrite) |
| 6 | Frais de service client en ligne distincte (corrige R16), ventilation, frais du prestataire | **TERMINÉE** (§10) |
| 7 | Écrans | **TERMINÉE** (§11) : réglages de l'exploitant, choix du partenaire, file des remboursements, reçu de chaque paiement |
| 8 | Annulation, calcul du remboursement, exécution séparés | **TERMINÉE**, barèmes à saisir par l'exploitant (§10) |
| 9 | Tests de bout en bout en bac à sable et dossier d'activation | **PRÉPARÉE** (§11) : parcours complet automatisé avec le prestataire simulé, dossier d'activation rédigé ; à rejouer avec ChariPay en bac à sable (lot 4) |

## 7. Décisions de l'exploitant (28/11) confrontées au code

### Q1 — Circuit financier : bac à sable seulement, *split* préparé, modèle « part VIT AUTO » à étudier

- **Existant conforme** : `PAYMENTS_ENABLED` et `ENCAISSEMENT_TIERS_AUTORISE` fermés en production ;
  simulateur interdit en production ; aucune redistribution (`Wallet` inutilisé).
- **Divergence** : aucune donnée de bénéficiaire (R8) ; aucun fournisseur ne déclare de capacité.
- **Modification minimale** : lots 3 et 5. Le *split* ne sera déclaré « disponible » qu'avec une
  confirmation écrite **et** un essai réussi en bac à sable.
- **Modèle alternatif** (le client paie en ligne la seule part de VIT AUTO) : techniquement, c'est un
  paiement de `nature` « commission » (lot 1). **À valider par le juriste** et suppose une
  modification des CGV et des Conditions partenaires. Non développé avant cet avis.

### Q2 — Acompte et solde : liberté du partenaire dans les bornes de VIT AUTO

- **Existant** :
  - pièces importées : `SparePart.importInfo.depositPercent`, choisi par le vendeur (0–100, 50 par
    défaut), recopié sur la commande (`Booking.piece.depositPercent` / `depositUSD`) ;
  - exportateurs : `PartnerOnboarding.commercialTerms.depositPercentage` / `depositTiming`
    (Import/Export, hors périmètre) ;
  - chauffeurs au mois : échéancier `Booking.chauffeur.contrat.echeances` ;
  - location : `PartnerBusiness.rentalPolicy` existe (âge, permis, caution), **sans** acompte.
- **Divergence** : aucune borne centrale ; aucune modalité pour la location, les chauffeurs à
  l'heure ou à la journée, ni les activités ; un seul paiement par réservation (R5).
- **Modification minimale** : lot 1, puis lot 2. Les bornes vont dans `PricingConfig`. Le choix du
  partenaire va dans `PartnerBusiness` et peut être précisé par annonce. Les modalités sont figées sur
  la réservation comme la commission (`commissionFigee`).
- **À fixer par l'exploitant** : les bornes elles-mêmes (acompte minimal et maximal, montant minimal,
  dernier moment possible pour le solde). Je n'invente aucune valeur.

### Q3 — Annulations et remboursements

- **Existant** :
  - motifs d'annulation codifiés pour le client et le partenaire
    (`constants/bookingCancelReasons.js`), y compris l'annulation automatique faute de réponse du
    partenaire ;
  - `refundService` est le point d'entrée unique : partiel ou total, avec une preuve, sans double
    remboursement ;
  - l'administrateur décide quand l'encaissement pour tiers est fermé.
- **Divergences** :
  - remboursement **intégral** appelé à chaque annulation d'une réservation payée (R12) ;
  - aucun motif « annulation par VIT AUTO », « prestation commencée » ou « solde non réglé » ;
  - politique d'annulation en texte libre.
- **Modification minimale (lot 8)** :
  - l'annulation **calcule** un montant remboursable à partir des conditions figées sur la
    réservation et l'enregistre comme une **proposition** ;
  - l'exécution reste `refundService`, déclenchée par une décision ;
  - les appels qui remboursent tout aujourd'hui sont remplacés par cette proposition.
- **À valider** : le barème de chaque cas (client, partenaire, VIT AUTO, indisponibilité, prestation
  commencée, solde impayé). Le seul texte existant est la politique libre de chaque annonce. Je
  propose un barème **choisi par le partenaire parmi des modèles définis par VIT AUTO**, à faire
  valider.

### Q4 — Devises : devise de l'annonce, aucune conversion silencieuse

- **Existant** :
  - devise d'affichage figée par annonce (`Vehicle.currency`) ;
  - taux gérés dans `ExchangeRate` ;
  - PayDunya convertit en XOF et vérifie le montant reçu.
- **Divergence** : les montants des réservations sont **stockés en USD** (`Booking.devise` = `USD`)
  et envoyés tels quels aux prestataires (R15). Aucune trace du taux appliqué ni de sa source sur le
  paiement.
- **Modification minimale (lot 3)** : chaque paiement enregistre le montant dans la devise de
  l'annonce, la devise de règlement, le taux, sa source et sa date, ainsi que les éventuels frais de
  conversion. Le client voit le montant converti et l'accepte avant d'être redirigé. Un prestataire
  ne reçoit jamais une devise qu'il ne déclare pas prendre en charge.

### Q5 — Frais du prestataire à la charge de VIT GLOBAL

- **Existant** : aucun frais de prestataire n'est enregistré (R7) ; la part du partenaire n'en est
  jamais diminuée.
- **Modification minimale (lot 6)** : un mouvement « frais du prestataire » est ajouté au registre
  existant (`CommissionLedger`), au débit de VIT GLOBAL, et le montant reçu du prestataire est
  conservé sur le paiement. La part du partenaire ne change jamais.

### Q6 — Leasing et assurance : présentation et mise en relation, aucun encaissement

- **Existant** :
  - demandes d'assurance (`InsuranceRequest`) et de financement (`ServiceRequest`, catégorie
    `financement`), réservations de type `leasing` ;
  - assurance proposée **par le partenaire** comme option de location (`rentalOptionsFournisseur`).
- **Divergence corrigée au lot 0** : la route de paiement acceptait la prime d'assurance, le devis de
  financement et toute réservation (y compris l'achat direct `essai` et le `leasing`) dès l'ouverture
  des interrupteurs.
  - Elle n'accepte plus que la **location, les chauffeurs, les activités et les pièces**.
  - Elle refuse aussi les services soumis à agrément (financement, change, séquestre).
  - Les primes et devis **déjà payés** restent consultables.
- **À valider** : les autres demandes de service (inspection, transport, transit, douanes,
  immatriculation, garantie) restent payables en ligne dans le code, **sans être dans le périmètre de
  la mission**. Faut-il aussi les exclure ? Transit et douanes touchent à l'Import/Export.

### Q7 — Frais de service client 0,5 % : conservés, ligne distincte

- **Existant** : mécanisme unique à conserver.
  - `PricingConfig.serviceFee` contient `actif`, `percent` (0,005), `minUSD` (1) et `maxUSD` (25).
  - `computeServiceFee` calcule les frais et `fraisServiceAuReglement` les retient au règlement.
  - Ils sont figés sur la réservation (`serviceFeeFCFA`) et suspendus (`actif: false`).
- **Divergences** :
  - ils sont **retirés de la part du partenaire** (R16) ;
  - le champ s'appelle `serviceFeeFCFA` mais contient des USD ;
  - aucune ligne distincte n'existe dans le registre.
- **Modification minimale (lot 6)** :
  - les frais s'ajoutent au total du client au lieu d'être retirés au partenaire ;
  - ils figurent en ligne propre sur le récapitulatif avant confirmation, sur le reçu et dans le
    registre ;
  - le champ existant est conservé, sans nouvelle implémentation ;
  - ils restent suspendus jusqu'à la décision d'activation.
- **À vérifier avant activation (juriste / comptable)** :
  - l'assiette : prestation seule, ou prestation avec les options et la livraison ;
  - la TVA sur ces frais, et l'affichage HT ou TTC ;
  - leur remboursement en cas d'annulation ;
  - la clause des Conditions partenaires (`ConditionsPartenaires.jsx:140`) et l'absence de clause
    équivalente dans les CGV clients.

## 8. Dépendances extérieures (bloquantes)

| Sujet | Responsable | État |
|---|---|---|
| Confirmation écrite du *split* ou des sous-marchands, des pays et devises couverts, des remboursements, des frais | ChariPay, Attijari Payment, GeniusPay | **Bloqué par les prestataires** |
| Clés de bac à sable ChariPay | Exploitant | À demander |
| Montage juridique (fonds de tiers, Office des Changes, TVA sur la commission, CGV) | Juriste | **Bloqué par une validation juridique** |
| Apple : aucun achat de fonctionnalité numérique hors achat intégré dans l'app iOS | Exploitant | Règle à respecter (prestations physiques non concernées) |

## 9. Lot 0 réalisé (28/11) — aucun effet en production

Les paiements restent fermés. Ces corrections s'appliqueront dès l'ouverture, en bac à sable d'abord.

| # | Correction | Fichiers |
|---|---|---|
| R1 | Stripe et Wave ne confirment un paiement que si le **montant et la devise annoncés** sont identiques à ceux demandés, et, pour Stripe, si la session est réellement payée (`payment_status = paid`). Un écart laisse le paiement en attente, est consigné (`payment.amount_mismatch`) et alerte l'équipe. Orange Money n'envoie pas le montant : seul son jeton secret rattache la notification (limite connue). | `services/payment/montants.js` (nouveau, partagé avec `stripeProvider`), `paymentController.js` |
| R2 | Un remboursement Stripe laissé « en attente » est tracé comme tel (`remboursements[].statut`) ; le webhook `refund.updated` le confirme, ou l'annule et retire son montant. Un refus immédiat n'enregistre rien. | `refundService.js` (`appliquerStatutRemboursement`), `stripeProvider.refund` |
| R3 | Journal des notifications des prestataires (`EvenementPrestataire`, unique par prestataire et identifiant d'événement) : un événement rejoué n'est appliqué qu'une fois ; un traitement en erreur reste à retraiter. | `models/EvenementPrestataire.js`, `services/payment/journalEvenements.js` |
| R4 | Une tentative en attente n'est réutilisée que si elle a le même moyen de paiement, le même montant et la même devise, et moins de 30 minutes. Sinon elle passe à « Abandonné » (`expired`) et la page Stripe correspondante est fermée. Si elle est réglée quand même alors qu'une autre tentative est active, rien n'est confirmé en double : le règlement est consigné (`encaissementTardif`), l'équipe est alertée et peut le rembourser. | `paymentController.initiatePayment`, `completePayment`, `gateway.abandonnerCheckout`, `stripeProvider.expirerCheckout`, `Payment.js` |
| R17 | Webhook Wave : enveloppe `{ id, type, data }` lue, ancienne forme acceptée ; la référence enregistrée est celle de la **session** (celle qu'utilise le remboursement). | `paymentController.waveWebhook` |
| R18 | Seule une tentative **en attente** peut passer à « échouée ». | `failPayment` |
| Q6 | Périmètre verrouillé : seules la location, les chauffeurs, les activités et les pièces se paient en ligne ; refus `HORS_PERIMETRE_PAIEMENT` pour l'achat direct (`essai`), le leasing, les primes d'assurance et les devis de financement, de change ou de séquestre. | `paymentController.initiatePayment` |
| — | Admin : statut « Abandonné », remboursement « en attente » ou « échoué » chez le prestataire, règlement tardif signalé. | `PaymentsSection.jsx` |

Tests : `tests/paiementLot0.test.js` (18 cas). Les tests existants ont été ajustés aux nouvelles
règles : montant et devise dans les notifications simulées, refus de la prime d'assurance, devis
« transport » au lieu de « financement ». Fichiers de paiement relancés : 86 tests verts.

## 10. Lots 1, 2, 3, 6 et 8 réalisés (28/11) — aucun effet en production

Les interrupteurs restent fermés ; tout ce qui suit ne s'exerce qu'en bac à sable tant qu'ils le
sont. Aucune valeur métier n'a été inventée : les bornes d'acompte et les politiques d'annulation
sont **vides par défaut** et se saisissent dans la Configuration métier (sections
`modalitesPaiement`, `politiquesAnnulation`, `activationPaiement` de `PricingConfig`, éditables par
l'API d'administration existante).

### Lot 1 — acompte et solde

- `Payment.nature` (`integral` / `acompte` / `solde`). L'index unique devient « un paiement actif
  par réservation **et par nature** ».
- Migration automatique au démarrage (`paiement-nature-2026-11-28`) : les paiements existants
  deviennent `integral` et l'ancien index est supprimé.
- Le reste à payer est **calculé** depuis les paiements confirmés (`services/payment/reglement.js`).
  `isPaid` ne passe à vrai que quand il est nul ; `acompteRegleLe` date l'acompte.
- Le serveur choisit la nature et le montant. Avant l'acompte, le client peut tout régler d'un
  coup ; ensuite, il ne peut régler que le solde. La tentative de l'autre nature est abandonnée.
- `GET /api/payments/booking/:id` renvoie le reste à payer, les modalités et l'historique des
  paiements.

### Lot 2 — modalités du partenaire

- **Bornes VIT AUTO** (`PricingConfig.modalitesPaiement`), par service :
  - interrupteur général `acomptesAutorises` ;
  - acompte minimal et maximal (%), montant minimal exigible ;
  - moments autorisés pour le solde, délai maximal avant le début.
- **Choix du partenaire** (`PartnerBusiness.modalitesPaiement`), validé contre les bornes :
  - `GET /api/partner/businesses/modalites-paiement/bornes` ;
  - `PATCH /api/partner/businesses/:id/modalites-paiement`.
- **Figé sur la réservation** à sa création (`Booking.modalitesPaiement`), avec la politique
  d'annulation copiée en entier.
- Un choix devenu hors bornes retombe en paiement intégral. Pour une pièce importée, l'acompte déjà
  fixé sur l'annonce (`SparePart.importInfo.depositPercent`) est repris s'il respecte les bornes ;
  sinon, l'acompte manuel existant reste inchangé.
- **Affiché avant confirmation** : conditions de location (`GET /api/vehicles/:id/rental-conditions`,
  page de réservation) et devis de paiement.

### Lot 3 — devises et prestataires

- Chaque fournisseur déclare ses capacités (`capacites` : devises, pays, remboursement total ou
  partiel, *split*, bac à sable, `confirme: false` tant que rien n'est confirmé par écrit).
  Le *split* est déclaré **absent** partout.
- La devise de transaction est celle de l'annonce (devise figée, sinon celle du pays, sinon USD).
- Le montant de règlement (`Payment.reglement`) enregistre le montant, la devise, le taux, sa source
  et sa date.
- Si le prestataire ne prend pas cette devise, `POST /api/payments/devis` montre la conversion, et
  `initiate` la refuse (`CONVERSION_A_ACCEPTER`) tant que le client n'a pas accepté **ce** montant.
- Les fournisseurs encaissent le montant de règlement, et les webhooks le vérifient (lot 0). R15 est
  corrigé : plus de dollars arrondis envoyés à Wave ou Orange Money.
- Une devise sans taux actif bloque le paiement : aucun taux n'est deviné.
- Table d'activation par pays : un pays listé n'autorise que les prestataires nommés.
- Limite connue : les montants étant stockés en USD, le montant dans la devise de l'annonce est
  recalculé au taux du jour, qui peut différer de quelques centimes du prix saisi par le partenaire.

### Lot 6 — frais de service et frais du prestataire

- R16 corrigé : les frais de service client **s'ajoutent** au total dû par le client
  (`totalDuClient`) et ne sont plus retirés de `partnerPayout` (6 calculs du contrôleur de
  réservation). L'espace partenaire ne les affiche plus en déduction.
- Le mécanisme reste **unique** (`PricingConfig.serviceFee`) et **suspendu**.
- Ventilation enregistrée sur chaque paiement : part partenaire, commission, frais de service client,
  au prorata.
- Frais du prestataire : champ séparé `Payment.fraisPrestataire`, à la charge de VIT GLOBAL, saisi
  depuis le relevé (`PATCH /api/payments/:id/frais-prestataire`). Ils ne modifient ni le montant
  client ni la part partenaire. Le registre des commissions reste inchangé : y ajouter d'autres
  natures de lignes aurait faussé les totaux de la Direction, qui les additionnent.

### Lot 8 — annulation, calcul, exécution

1. **Annulation**, inchangée, avec un nouveau motif partenaire « Le client n'a pas réglé le solde ».
2. **Calcul** (`services/payment/annulation.js`) :
   - il couvre six cas : client, partenaire, VIT AUTO, indisponibilité, prestation commencée, solde
     impayé ;
   - il applique la politique **acceptée par le client**, avec des paliers horaires pour une
     annulation par le client ;
   - sans politique, ou si la politique ne prévoit pas le cas, le remboursement est « à décider » ;
   - la proposition est enregistrée (`Booking.remboursementPropose`) et l'équipe est alertée.
3. **Exécution** après décision (`POST /api/payments/booking/:id/refund`, périmètre finance) :
   elle répartit le remboursement sur le solde puis l'acompte et passe par `refundService` (preuve
   exigée pour un remboursement manuel). Elle ne rembourse jamais plus que le montant réglé.

Le remboursement intégral systématique déclenché par une annulation (R12) est **supprimé**.

### À fixer par l'exploitant avant l'ouverture

- Bornes d'acompte par service et ouverture des acomptes (`acomptesAutorises`).
- Modèles de politique d'annulation : paliers client et pourcentage de chaque cas, et si les frais de
  service sont remboursables (Q7).
- Table d'activation par pays.

Tests : `tests/paiementLots.test.js` (21 cas) et `src/utils/initierPaiement.test.js` (4 cas).

## 11. Lot 7 réalisé et lot 9 préparé (28/11) — aucun effet en production

### Lot 7 — écrans

- **Exploitant** (Configuration métier → « Paiement : acomptes et annulations ») :
  - bornes d'acompte par service et ouverture des acomptes ;
  - modèles de politique d'annulation ;
  - prestataires autorisés par pays.

  Rien n'est prérempli. Le serveur vérifie l'ensemble avant d'enregistrer
  (`services/payment/configPaiement.js`) : minimum ≤ maximum, codes uniques, paliers distincts,
  pays et prestataires connus. Une politique déjà choisie par un partenaire se désactive mais ne se
  supprime pas. Une valeur refusée par le schéma renvoie désormais un 400 lisible, plus une erreur
  500.
- **Partenaire** (Mes entreprises → « Modalités de paiement ») :
  - paiement intégral, ou acompte puis solde, seulement dans les bornes ouvertes ;
  - moment du solde, politique d'annulation (résumée à l'écran), conditions particulières.

  Le choix s'applique aux réservations futures.
- **Finance** (onglet Paiements → « Remboursements après annulation ») :
  - file des propositions à décider ;
  - exécution du montant proposé ou corrigé (référence exigée pour un remboursement manuel) ;
  - classement sans remboursement, avec un motif obligatoire.

  La décision enregistre qui a décidé, quand, quel montant et pourquoi (`remboursementPropose.decision`,
  `montantExecute`, `motifDecision`, `decidePar`). Une décision prise ne s'exécute pas deux fois. Une
  exécution interrompue chez le prestataire consigne ce qui est déjà parti.
- **Client** (tableau de bord) :
  - « Payer l'acompte », puis « Régler le solde » ;
  - après une annulation, l'état de l'examen du remboursement.
- **Reçu de chaque paiement** (acompte, solde, intégral), en PDF et par e-mail. Il donne :
  - le montant réglé, dans la devise encaissée ;
  - le total dû, le montant réglé à ce jour et le reste à payer, au taux enregistré ;
  - la conversion acceptée, le cas échéant.

  Avant, aucun reçu ne partait pour un acompte.
- Liste admin des paiements : nature (acompte ou solde), montant réglé dans la devise du prestataire,
  frais du prestataire.

### Lot 9 — préparation

- Parcours complet automatisé, avec le prestataire simulé, à travers les points d'entrée réels
  (`tests/paiementParcoursBacASable.test.js`) :
  1. bornes et politique saisies par l'exploitant ;
  2. choix du partenaire, refusé hors bornes ;
  3. modalités figées sur la réservation ;
  4. acompte, puis solde, avec deux reçus ;
  5. annulation par le partenaire et proposition à 100 % ;
  6. exécution par la finance.
- Dossier d'activation : `docs/paiement-dossier-activation.md` (préalables, réglages, interrupteurs,
  11 essais en bac à sable, ouverture pays par pays, retour arrière).

Reste, pour clore le lot 9 : rejouer ces essais avec les clés de test ChariPay (lot 4), une fois
les préalables levés.

Tests : `tests/paiementLot7.test.js` (12 cas), `tests/paiementParcoursBacASable.test.js` (1 parcours),
`src/pages/screens.paiementLot7.render.test.jsx` (3 écrans).

## 12. Référentiel financier v1.0 (28/11) — circuit A et circuit C

Le référentiel de l'exploitant (`docs/finance-referentiel-v1.0.md`) sépare trois circuits. Ce
chantier de paiement (lots 0 à 9) couvre le **circuit B** (paiements des clients aux partenaires,
toujours fermé). Le **circuit A** (sommes dues à VIT GLOBAL : commissions, abonnements, mises en
avant, réglées par virement) et le **circuit C** (services externalisés, jamais encaissés) sont
décrits, avec la matrice de conformité, dans `docs/finance-audit-conformite.md`.
