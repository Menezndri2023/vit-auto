# Pôle financier : audit, conformité et mise en œuvre du référentiel v1.0

- **Date :** 2026-11-28
- **Référentiel :** `docs/finance-referentiel-v1.0.md`
- **Branche :** `finance/referentiel-v1`
- **Ce document couvre :** les livrables des phases 1 et 2 (audit, matrice, écarts), et l'état des phases 3 et 4 (virement, facturation, relances).

**État : aucun paiement réel ouvert.** Les interrupteurs sont inchangés : `PAYMENTS_ENABLED`, `ENCAISSEMENT_TIERS_AUTORISE` et `PAYMENTS_SIMULATION` restent fermés. Le virement bancaire, autorisé par le §4.1, ne passe par aucun prestataire.

## 1. Cartographie de l'existant (phase 1)

| Objet du référentiel (§11) | Module existant, réutilisé | Ajout |
|---|---|---|
| Facture (créance due à VIT GLOBAL) | `Invoice` : facture mensuelle de commissions, par partenaire et par entité | Statuts complétés, montant réglé, relances, contestation et annulation |
| Créance partenaire | `CommissionLedger` (lignes `platform_fee` : dû à VIT AUTO) et `Booking.commissionAmount` | Aucun : le calcul et les taux sont intacts |
| Commande de paiement | Ligne `pending` de `Subscription.paymentHistory` (abonnement) et ligne non payée de `Subscription.boosts` (mise en avant) | Référence de paiement `VA-ABO-…` et `VA-BST-…` |
| Déclaration, règlement bancaire, rapprochement | Rien n'existait : un bouton passait la facture à « payée » sans aucune trace | `ReglementVitAuto`, un seul circuit pour les trois créances |
| Transaction PSP | `Payment`, `EvenementPrestataire` (paiements des clients, circuit B, lots 0 à 9) | Aucun : séparé du circuit A |
| Remboursement | `refundService`, `Booking.remboursementPropose` (lot 8) | Aucun |
| Journal financier | `AuditLog` (`logAction`) | Actions `reglement.*` et `invoice.*` |
| Configuration financière | `PricingConfig`, édité par section en Configuration métier | Sections `coordonneesBancaires` et `relancesFactures`, vides par défaut |

**Constats de l'audit :**
- **Factures de commissions :** le statut `overdue` existait mais rien ne l'attribuait. Le statut « payée » se donnait d'un clic, sans référence ni montant ni auteur. Aucun règlement partiel n'était possible, aucune coordonnée bancaire n'était affichée et il n'y avait aucune relance.
- **Abonnements et mises en avant :** ils s'activaient sur une confirmation manuelle sans trace d'encaissement. La commande n'avait pas de référence et le partenaire ne savait pas comment payer.
- **Publicités :** les tarifs existent dans l'administration mais ne sont montrés nulle part au public. Conforme au §3.3.
- **Services externalisés :** l'inspection, le transport, le transit, les douanes, l'immatriculation et la garantie restaient payables en ligne en un seul règlement, avec un bouton « Payer ce devis » pour le client. Le paiement n'était bloqué que par les interrupteurs, ce qui est contraire au §2.3.
- **Frais de service client de 0,5 % :** `PricingConfig.serviceFee` existe et est suspendu. Il n'est pas dupliqué (§6).
- **Caution :** elle reste hors du total et n'est pas encaissée (§7.2).

## 2. Ce qui a été construit (phases 2 à 4)

### 2.1 Circuit C : services externalisés
- Le paiement en ligne de toute demande de service est refusé (`HORS_PERIMETRE_PAIEMENT`), quelle que soit la catégorie, même avec les paiements ouverts. Aucun `Payment` n'est créé.
- Le client voit à la place : « Ce devis se règle directement auprès du prestataire ».
- Un paiement de devis ouvert avant ce changement reste appliqué au devis s'il se règle : rien n'est perdu.

### 2.2 Circuit A : règlement par virement des sommes dues à VIT GLOBAL
- **Coordonnées bancaires** (Configuration métier › Virement et relances) :
  - champs : bénéficiaire, banque, RIB, IBAN, BIC, devises, instructions, contact ;
  - le serveur vérifie la saisie : saisie complète ou rien, format de l'IBAN et du BIC, devises en trois lettres ;
  - chaque changement est enregistré au journal d'audit et **signalé à tous les administrateurs** ;
  - tant que la section est vide, aucune déclaration n'est possible et aucun RIB n'est exposé.
- **Référence de paiement :** le numéro de la facture (`FACT-AAAA-NNNNNN`), ou celui de la commande (`VA-ABO-AAAA-XXXXXXXX`, `VA-BST-…`). Elle figure sur le PDF de la facture, avec les coordonnées.
- **Parcours partenaire** (Tableau de bord › Finances › « Sommes dues à VIT AUTO ») :
  1. le partenaire voit le dû, le confirmé et le reste ;
  2. il déclare son virement : montant, devise acceptée, date, référence et justificatif facultatif (dépôt privé) ;
  3. il suit la vérification ;
  4. il télécharge le reçu une fois le règlement confirmé.
- **Rapprochement** (Finance › Paiements › « Revenus propres : virements à rapprocher ») :
  - une confirmation exige le montant reçu, une référence du relevé ou une preuve, et la source (relevé, avis de la banque, autre) ;
  - un montant reçu dans une autre devise exige le montant imputé, le taux et sa source : il n'y a jamais de conversion silencieuse ;
  - un écart avec le déclaré doit être expliqué ;
  - imputer plus que le reste dû est refusé ;
  - le rejet exige un motif, que le partenaire lit ;
  - chaque passage d'état est atomique : deux administrateurs ne confirment jamais deux fois la même déclaration.
- **Saisie directe :** l'administrateur peut enregistrer un virement constaté sur le relevé sans déclaration préalable, avec les mêmes exigences. C'est le bouton « Enregistrer un règlement » de l'onglet Factures.
- **Effets d'un règlement confirmé :**
  - **Facture :** le payé est la somme des règlements confirmés. Le statut devient partiellement réglée, en retard ou réglée. À la réglée, `paidAt` est renseigné et le partenaire est prévenu.
  - **Abonnement et mise en avant :** l'activation n'a lieu qu'au **solde entièrement confirmé**, par les fonctions d'activation existantes, désormais uniques et atomiques (`activerPlanPaye`, `activerBoostPaye`). Durées, parrainage et codes promo sont décomptés au même moment qu'avant. La durée de la mise en avant part de l'activation.
- **Anciens boutons « Confirmer »** des abonnements et des mises en avant : ils fonctionnent toujours. Ils laissent maintenant une trace de règlement de source `confirmation_admin`. Une commande offerte à 100 % par un code s'active sans règlement.
- **Synthèse des revenus propres :** montants reçus et confirmés par nature et par devise, déclarés à vérifier, factures restant dues, commandes en attente.

### 2.3 Facturation, relances et impayés (§5)

**Statuts.** Ils sont adaptés à l'existant, sans duplication.

| Statut du référentiel | Statut ou trace dans le code |
|---|---|
| Émise | `pending` |
| Envoyée | `pending`, avec la date `envoyeeLe` et une ligne `emission` dans les relances |
| Partiellement réglée | `partially_paid` |
| Réglée | `paid` |
| En retard | `overdue` |
| Contestée | `disputed`, avec motif |
| Annulée | `cancelled`, avec motif |
| Paiement déclaré, en vérification | Pas un statut stocké : ce sont les règlements `declare`, qui n'entrent jamais dans le payé |
| Brouillon | Non utilisé : la facture est générée à partir des commandes terminées |

**Contestation et annulation.**
- Une facture contestée est gelée : pas de déclaration ni d'imputation.
- Une annulation est refusée dès qu'un règlement est imputé.
- Les commandes restent rattachées à la facture annulée : il n'y a aucune refacturation automatique.

**Relances quotidiennes** (avec verrou entre instances).
- Le passage « en retard » est toujours appliqué : c'est un constat, sans pénalité.
- Les relances elles-mêmes ne partent **que si l'exploitant les active** : rappel avant échéance, première relance après échéance, puis fréquence choisie, 3 relances au plus.
- Chaque envoi est historisé sur la facture.
- Les comptes de test, supprimés ou désactivés ne sont jamais relancés.

**Totaux de l'onglet Factures.** Le payé est la somme des règlements confirmés et le reste à encaisser exclut les factures annulées ou contestées. Auparavant, une facture en retard n'entrait dans aucun total.

**Migration automatique** (`factures-montant-regle-2026-11-28`). Une facture déjà marquée payée reçoit `montantRegle` égal à son total.

### 2.4 Publicités (§3.3)
Les tarifs restent une grille interne, avec une mention explicite dans l'administration. Aucun parcours d'achat n'est créé (phase 6).

## 3. Matrice de conformité (§15)

| # | Critère | État | Preuve |
|---|---|---|---|
| 1 | Le partenaire connaît les sommes dues | Conforme | `GET /api/reglements/mine`, écran « Sommes dues à VIT AUTO » |
| 2 | Une facture est émise et consultable | Conforme (existant) | Génération mensuelle, PDF |
| 3 | Coordonnées et référence affichées | Conforme, **dès que l'exploitant les saisit** | Écran partenaire et PDF de la facture |
| 4 | Un virement déclaré reste en attente | Conforme | Test « déclaré ≠ payé » |
| 5 | Un administrateur autorisé rapproche et confirme | Conforme | Périmètre `finance`, journal d'audit, `verifiePar` |
| 6 | Règlements partiels suivis | Conforme | Factures et commandes, tests |
| 7 | Relances historisées | Conforme | `Invoice.relances` ; envoi seulement si activé |
| 8 | Abonnements et boosts activés après confirmation seulement | Conforme | Tests acompte, solde et rejet ; essai et code à 100 % inchangés |
| 9 | Commissions calculées selon les règles existantes | Conforme | Aucun taux ni calcul modifié |
| 10 | Paiements directs non comptés comme revenus | Conforme | Direction sépare volume d'affaires et commissions ; revenus propres = `ReglementVitAuto` |
| 11 | Services externalisés sans encaissement non autorisé | Conforme | `HORS_PERIMETRE_PAIEMENT`, tests |
| 12 | Restrictions : achat direct, Import/Export, assurance, leasing, séquestre, change | Conforme (existant) | Lots 0 et 6, `encaissementTiers.test.js` |
| 13 | Transactions PSP traçables et idempotentes | Conforme (existant, lots 0 et 3) | `EvenementPrestataire` ; le circuit A n'utilise aucun PSP |
| 14 | Test et production séparés | Conforme | Interrupteurs fermés ; parcours en bac à sable (lot 9) |
| 15 | Aucune règle modifiée sans décision | Conforme | Seul changement de règle : le circuit C, décidé au §2.3 du référentiel |

## 4. Écarts et points à décider

Décisions de l'exploitant du 2026-11-29 :

1. **Direction › « commissions encaissées » — fait.** Le chiffre lit désormais les règlements **confirmés** de `ReglementVitAuto` (factures de commissions), nets des remboursements, datés du constat sur le compte. Deux lignes s'ajoutent : abonnements encaissés, mises en avant encaissées. Une déclaration du partenaire, un compte de test ou le statut « payée » du registre ne comptent pas.
2. **Facture fiscale — à trancher avec l'expert-comptable** (voir §4 bis). Le circuit délivre toujours un **reçu de règlement** qui ne remplace pas la facture.
3. **Raison sociale — SARLAU retenue.** C'est la forme des pièces officielles (`server/constants/company.js`) ; la mention « SARLU » du référentiel est une coquille.
4. **Historique — fait.** Migration unique `reglements-reprise-historique-2026-11-29` : chaque facture payée, chaque abonnement et chaque mise en avant **payante** confirmés avant ce circuit reçoivent un règlement confirmé (origine `reprise_historique`, source `confirmation_admin`), daté de leur paiement d'origine. Idempotente ; rien n'est activé ni notifié ; les mises en avant incluses dans un plan (0 USD) et les commandes en attente sont ignorées.
5. **Remboursement d'un virement — fait.** Finance › Paiements › règlement confirmé › « Enregistrer un remboursement » (`POST /api/reglements/admin/:id/rembourser`) :
   - le virement retour est **fait à la main** depuis la banque de VIT GLOBAL, puis enregistré avec sa référence et un motif lu par le partenaire — rien n'est jamais remboursé automatiquement ;
   - **trop-perçu rendu** : la créance reste réglée ; **règlement annulé** : la créance redevient due d'autant (une facture repasse « à régler » et peut alors être annulée) ;
   - jamais au-delà du reçu ni de l'imputé, garde de concurrence (jamais deux fois) ; reçu, synthèse et Direction en tiennent compte ;
   - un abonnement ou une mise en avant déjà actifs ne sont **jamais coupés d'office** : l'administrateur est averti et décide.

6. **Frais d'accompagnement import — faits (2026-11-29).** Quatrième créance du circuit (`frais_import`, `DossierImport.pack`, payée par le client importateur) : déclaration depuis « Mes importations », rapprochement en Finance › Paiements, confirmation du conseiller enregistrée comme `confirmation_admin`, dossier « réglé » et étape `pack_regle` au solde, reçu, remboursement, synthèse et Direction (« frais d'accompagnement import encaissés »). Reprise des dossiers déjà réglés : migration `reglements-reprise-frais-import-2026-11-29`.

## 4 bis. Facture fiscale : éléments pour trancher

Aujourd'hui : la facture de commissions mensuelle existe (`FACT-AAAA-NNNNNN`, sans TVA) ; abonnements et mises en avant n'ont qu'un reçu.

**Recommandation :** une facture numérotée pour **chaque** revenu propre (commissions, abonnement, mise en avant, publicité), émise au règlement confirmé, avec HT / TVA / TTC ; le reçu reste la preuve d'encaissement. Le taux ne doit jamais être codé en dur : il se saisit en configuration, après avis de l'expert-comptable.

Questions à poser à l'expert-comptable de VIT GLOBAL (réponses nécessaires avant de construire) :

1. **Assujettissement** : la société est-elle assujettie à la TVA, et sous quel régime (encaissements ou débits) ? Les prestations de services au Maroc relèvent en principe du taux normal de 20 %.
2. **Prix affichés HT ou TTC** : 49 USD « TTC » donne 40,83 HT + 8,17 de TVA ; 49 USD « HT » fait payer 58,80. Cela change les grilles tarifaires publiées.
3. **Partenaires hors du Maroc** (France, exportateurs) : régime des prestations de services rendues à des non-résidents (exonération à l'export ou autoliquidation chez le preneur), et mention à porter sur la facture.
4. **Devise** : facturer et encaisser en USD un partenaire **résident au Maroc** est-il admis par la réglementation des changes, ou faut-il facturer et encaisser en MAD ? (Les prix sont aujourd'hui exprimés en USD.)
5. **Mentions obligatoires** : IF, ICE, RC, taxe professionnelle sont déjà dans `server/constants/company.js` ; confirmer la liste et la numérotation (série unique continue ou série par nature).
6. **Avoir** : document à émettre lors d'un remboursement d'un règlement facturé.

Dès les réponses reçues : génération de la facture au règlement confirmé, taux et mentions administrables, avoir lié au remboursement.

## 5. À faire par l'exploitant avant usage

1. Saisir les coordonnées bancaires de VIT GLOBAL (Configuration métier › Virement et relances).
2. Si souhaité, activer les relances et fixer leur calendrier. Le calendrier doit respecter les conditions partenaires.
3. Désigner les administrateurs du périmètre `finance` qui rapprochent les virements.

## 6. Phases suivantes (bloquées ou non commencées)

- **Phase 5, PSP pour les revenus propres :**
  - confirmation écrite du prestataire : compte marchand au nom de VIT GLOBAL, activités, frais, webhooks ;
  - puis un connecteur qui créera un `ReglementVitAuto` confirmé par webhook vérifié ;
  - le circuit, les écrans et l'activation ne changent pas.
- **Phase 6, publicités :** le parcours de commande est à construire.
- **Frais de service client de 0,5 %, split, compte de tiers :** conditionnels (§16).
