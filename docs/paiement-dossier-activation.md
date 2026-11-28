# Paiement en ligne — dossier d'activation (lot 9, préparé le 2026-11-28)

**État : paiements réels FERMÉS.** Ce dossier liste, dans l'ordre, tout ce qui doit être vrai avant
d'ouvrir l'encaissement en ligne dans un pays. Rien ne s'ouvre automatiquement : chaque étape est
une décision de l'exploitant. Référence métier : décisions Q1–Q7 du 28/11
(`docs/paiement-phase1-audit.md`, §7).

## 1. Préalables extérieurs (bloquants)

| # | Préalable | Responsable | Preuve attendue |
|---|---|---|---|
| E1 | Confirmation **écrite** du prestataire : pays et devises couverts, remboursement total et partiel, frais, délais de versement | ChariPay (puis Attijari Payment, GeniusPay) | Courriel ou contrat archivé |
| E2 | Confirmation écrite du *split* (part partenaire versée directement au partenaire) ou des sous-marchands | Prestataire | Idem ; sans elle, `capacites.split` reste `false` |
| E3 | Clés de **bac à sable** | Exploitant | Clés reçues, jamais dans le dépôt |
| E4 | Validation juridique : fonds de tiers, Office des Changes, TVA sur la commission, frais de service client (assiette, HT/TTC, remboursement), CGV et conditions partenaires | Juriste | Avis écrit |
| E5 | Modèles de politique d'annulation relus par le juriste | Juriste | Avis écrit |

Tant que E2 et E4 ne sont pas levés, **aucun fonds appartenant à un partenaire ne transite par le
compte de VIT GLOBAL** (`ENCAISSEMENT_TIERS_AUTORISE` reste fermé).

## 2. Réglages à saisir par l'exploitant (Administration → Configuration métier → « Paiement : acomptes et annulations »)

Tous sont vides par défaut ; rien n'est inventé.

1. **Bornes d'acompte**, par service (location, chauffeur, activités, pièces) : acompte minimal et
   maximal (%), montant minimal (USD), moments autorisés pour le solde, délai maximal avant le
   début ; puis la case « Autoriser les partenaires à demander un acompte ».
2. **Modèles de politique d'annulation** : paliers d'annulation par le client, pourcentage rendu
   pour chaque autre cas, frais de service remboursables ou non. Un cas vide reste « à décider par
   l'équipe ».
3. **Prestataires autorisés par pays** : un pays listé n'accepte que les prestataires cochés.
4. Les **frais de service client** (0,5 %, `PricingConfig.serviceFee`) restent suspendus jusqu'à
   l'avis E4.

Le serveur refuse un réglage incohérent avec un message lisible (minimum supérieur au maximum,
code de politique en double, pays ou prestataire inconnu, politique en usage supprimée au lieu
d'être désactivée).

## 3. Interrupteurs techniques (variables d'environnement du serveur)

| Variable | Rôle | Valeur actuelle en production |
|---|---|---|
| `PAYMENTS_ENABLED` | Ouvre le paiement en ligne | fermé |
| `ENCAISSEMENT_TIERS_AUTORISE` | Autorise un encaissement pour compte d'un partenaire | fermé |
| `PAYMENTS_SIMULATION` | Rouvre la page de simulation (démonstration seulement) | fermé |
| Clés du prestataire (`STRIPE_*`, `WAVE_*`, `ORANGE_MONEY_*`, `PAYDUNYA_*`, puis ChariPay) | Identifiants | non renseignées |

Les adresses de notification à déclarer chez le prestataire :
`/api/payments/webhook/stripe`, `/api/payments/webhook/wave`, `/api/payments/webhook/paydunya`,
`/api/payments/webhook/orange-money` (ChariPay : à ajouter au lot 4).

## 4. Essais en bac à sable (à rejouer avec le vrai prestataire, clés de test)

Le parcours complet est déjà automatisé avec le prestataire simulé
(`server/tests/paiementParcoursBacASable.test.js`). Avec les clés de test, rejouer à la main :

| # | Scénario | Résultat attendu |
|---|---|---|
| S1 | Paiement intégral dans la devise de l'annonce | Confirmé seulement si montant **et** devise notifiés concordent ; reçu envoyé |
| S2 | Acompte puis solde | Deux paiements, deux reçus (« Reçu d'acompte », « Reçu de solde ») ; réservation payée après le solde seulement |
| S3 | Devise non prise par le prestataire | Conversion affichée, refus tant que le client n'a pas accepté ce montant ; taux et source enregistrés |
| S4 | Notification rejouée deux fois | Appliquée une seule fois (journal `EvenementPrestataire`) |
| S5 | Notification au montant faux | Paiement laissé en attente, équipe alertée (`payment.amount_mismatch`) |
| S6 | Tentative abandonnée puis réglée | Rien de confirmé en double ; règlement tardif signalé, remboursable |
| S7 | Annulation par le client, par le partenaire, par VIT AUTO | Proposition conforme à la politique figée ; aucun remboursement automatique |
| S8 | Exécution du remboursement (total, partiel) | Montant rendu dans la devise encaissée, au taux de l'encaissement ; statut du prestataire suivi (en attente, échoué) |
| S9 | Classement sans remboursement | Motif obligatoire, aucun mouvement d'argent |
| S10 | Frais du prestataire | Saisis à part (`Payment.fraisPrestataire`), jamais retirés de la part partenaire |
| S11 | Pays non autorisé dans la table d'activation | Paiement refusé avant tout appel au prestataire |

Chaque essai est consigné : date, scénario, référence prestataire, résultat, captures.

## 5. Ouverture, pays par pays

1. E1 à E5 levés et archivés.
2. Réglages §2 saisis et relus.
3. S1 à S11 passés en bac à sable, consignés.
4. Clés de production posées, table d'activation limitée au pays ouvert.
5. `PAYMENTS_ENABLED=true` (et `ENCAISSEMENT_TIERS_AUTORISE=true` seulement si E2 et E4 le
   permettent), déploiement, un paiement réel de faible montant remboursé dans la foulée.
6. Surveillance la première semaine : onglet Paiements (statuts, règlements tardifs, remboursements
   en attente), journal d'audit.

## 6. Retour arrière

Remettre `PAYMENTS_ENABLED` à `false` ferme immédiatement tout nouveau paiement. Les paiements déjà
confirmés, les propositions de remboursement et leur exécution restent accessibles à la finance.
