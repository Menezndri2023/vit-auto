# Parcours de réservation et de paiement — état au 29/11/2026

Ce document décrit ce que vivent **aujourd'hui** le client, le partenaire et l'équipe VIT AUTO pour chaque
service. Il est tiré du code en production, pas d'une intention.

## La règle qui commande tout

VIT AUTO **n'encaisse aucun argent pour le compte d'un tiers**. Le paiement en ligne (carte, Orange Money,
Wave) existe dans le code mais reste **fermé** (`PAYMENTS_ENABLED` et `ENCAISSEMENT_TIERS_AUTORISE` éteints).

Trois circuits d'argent, jamais mélangés (référentiel financier v1.0) :

| Circuit | Qui paie qui | Comment | Ce que VIT AUTO touche |
|---|---|---|---|
| **B — prestations** | le client paie **le partenaire** | directement, sur place ou à la livraison, par le moyen que le partenaire accepte | rien au moment du paiement |
| **C — services externalisés** | le client paie **le prestataire** (assureur, transporteur, transitaire, inspecteur…) | directement, sur son devis | rien |
| **A — revenus de VIT GLOBAL** | le partenaire (ou le client importateur) paie **VIT GLOBAL** | **virement** sur le compte de VIT GLOBAL, avec une référence | commissions, abonnements, mises en avant, frais d'accompagnement import |

La commission d'une prestation (circuit B) n'est jamais prélevée sur le paiement : elle est **calculée** à la
fin de la prestation, **regroupée** sur la facture mensuelle du partenaire, puis **réglée par virement** à
VIT GLOBAL (circuit A).

Toutes les demandes sont **transmises directement au partenaire**, sans validation préalable de l'équipe
(décision du 14/09). Un compte est obligatoire pour tout service.

---

## 1. Location de véhicule (circuit B — commission 10 %)

1. Le client choisit un véhicule, des dates, retrait en agence ou livraison, options.
2. Il fournit sa pièce d'identité et son permis (transmis au partenaire, conservés pour la réservation).
3. Étape « Paiement » : un seul cas, **règlement direct au partenaire à la remise du véhicule**, en espèces ou
   par un autre moyen qu'il accepte. La **caution** se règle aussi au partenaire et n'est pas comprise dans le total.
4. La demande part chez le partenaire, qui **accepte ou refuse** (rappels automatiques s'il tarde).
5. Remise du véhicule → le client paie le partenaire → à la fin, le partenaire **enregistre la transaction**
   (montant réel, moyen utilisé).
6. Le client **valide** la transaction depuis son tableau de bord (ou la conteste) → réservation terminée.
7. Le client reçoit son **reçu PDF** par e-mail ; le partenaire reçoit un **récapitulatif de prestation**
   (montant réglé par le client, commission due).
8. La commission (10 %) rejoint la **facture mensuelle** du partenaire (voir §10).

Livraison à domicile : pendant le trajet, le partenaire partage sa position d'un bouton ; le client
suit le véhicule sur une carte avec la distance et l'heure d'arrivée estimée (position effacée à la
remise). Même suivi pour les pièces détachées livrées.

Annulation : la politique choisie par le partenaire est figée à la réservation ; un montant remboursable est
**calculé**, jamais remboursé automatiquement (décision de l'équipe, preuve obligatoire).

Le panier (plusieurs locations d'un coup) suit le même parcours, une réservation par véhicule.

## 2. Chauffeur (circuit B — commission 10 %)

Comme la location : demande transmise directement au chauffeur, règlement direct au chauffeur, puis
enregistrement et validation de la transaction, reçu, commission sur la facture mensuelle. C'est le
**client** qui confirme l'arrivée du chauffeur pour démarrer la mission.

## 3. Activités de loisirs (circuit B — commission 10 %)

Réservation d'un créneau (nombre de participants), règlement direct au prestataire sur place, billet
présenté et scanné par le partenaire, puis même fin de parcours (transaction, validation, reçu, commission).

## 4. Pièces détachées (circuit B — commission 5 %)

1. Commande avec adresse de livraison (toujours livrée ; frais affichés avant validation).
2. Règlement **en espèces au livreur, à la réception**. Pièce importée : un **acompte** (pourcentage annoncé)
   se règle **au vendeur** à la confirmation.
3. Le client confirme la réception → transaction terminée → commission 5 % sur la facture mensuelle.

## 5. Vente de véhicule — demande d'essai (circuit B — commission 2 %)

Pas d'achat en ligne. Le client demande un **essai** ou d'être rappelé ; VIT AUTO transmet le prospect au
vendeur, la vente se conclut chez le vendeur et le prix se règle **directement au vendeur**. Le vendeur
déclare la vente ; la commission (2 %) est facturée en fin de mois.

**Aucun paiement** n'est demandé à l'essai (corrigé le 29/11 : l'écran proposait encore des moyens de
paiement et un « mode simulation »).

## 6. Leasing et crédit (mise en relation — commission 5 % sur le leasing)

Le client envoie une demande de financement sur une voiture en vente ; le partenaire l'étudie avec
l'organisme de financement. **Aucun paiement sur VIT AUTO** : l'apport et les mensualités se règlent
directement au partenaire ou à l'organisme, une fois le financement accepté (corrigé le 29/11 : l'écran
proposait un moyen de paiement et le serveur enregistrait un paiement « en attente »).

## 7. Import/Export — transaction avec un exportateur (circuit B — commission 2 %)

1. Le client réserve une annonce export (négociation, offre finale) ou l'achète directement au prix affiché
   (achat direct validé par l'équipe).
2. **Règlement direct en trois étapes obligatoires** :
   conditions acceptées par les deux parties → l'acheteur **déclare** son règlement (preuve facultative) →
   l'exportateur **confirme** la réception.
3. Préparation de l'export, expédition, livraison, suivi dans la transaction. Litige possible à tout moment
   (il ne change aucun statut).
4. VIT AUTO ne reçoit, ne bloque ni ne garantit les fonds ; la commission (2 %) est facturée à l'exportateur.

## 8. Importation accompagnée — dossier suivi par un conseiller (circuit A pour les frais d'accompagnement)

1. Le client fait une demande d'accompagnement (pack Silver, Gold, Platinum ou Executive). Depuis le 29/11,
   le bouton « 🚢 Acheter à l'import » d'une voiture située à l'étranger ouvre cette demande, **préremplie**
   avec la voiture (il menait auparavant à une réservation d'essai que le serveur refusait).
2. Les **frais d'accompagnement** sont un revenu de VIT GLOBAL, dans le **même circuit** que les abonnements
   (depuis le 29/11) : l'écran « Mes importations » affiche les coordonnées bancaires et la référence du
   dossier ; le client déclare son virement (montant, devise acceptée, référence) ; la finance le
   **rapproche** dans Finance › Paiements (ou le conseiller confirme « réglé », enregistré comme
   confirmation de l'équipe) ; le dossier passe « réglé », l'étape avance, le client télécharge son reçu.
   Ces frais apparaissent dans la synthèse de la finance et au tableau de Direction.
3. Recherche, réservation du véhicule, inspection avant départ, règlement du véhicule **directement à
   l'exportateur**, préparation, expédition, dédouanement, livraison : chaque étape est visible du client.
   Transitaire, inspecteur, assureur du transport : réglés **directement** (circuit C).

## 9. Services externalisés (circuit C — rien n'est encaissé)

| Service | Parcours | Paiement |
|---|---|---|
| Logistique (transport de véhicule ou de pièces) | demande → devis de transporteurs → le client accepte un devis | directement au transporteur ; accepter un devis n'est pas un paiement ; 0 % de commission au lancement |
| Inspection, transit, douanes, immatriculation, garantie, financement | demande → l'équipe la traite et indique le devis du prestataire | directement au prestataire (la route de paiement répond « hors périmètre ») |
| Assurance | demande → l'équipe propose la prime de l'assureur | directement à l'assureur (corrigé le 29/11 : un bouton « Payer cette prime » existait, toujours refusé) |

## 10. Ce que le partenaire paie à VIT GLOBAL (circuit A)

Tout se trouve dans **Tableau de bord › Finances › Sommes dues à VIT AUTO** :

- **Facture mensuelle de commissions** : les commissions des prestations terminées du mois ; échéance,
  relances (si l'exploitant les active, trois au plus) ;
- **Abonnement** (Individuel Plus, Business, Exportateur) : commande avec une référence `VA-ABO-…` ;
- **Mise en avant** payante : commande avec une référence `VA-BST-…` (celles incluses dans le plan sont
  immédiates et gratuites).

Parcours : le partenaire voit le montant, la référence et les **coordonnées bancaires de VIT GLOBAL** → il
fait le virement → il le **déclare** (montant, devise, date, justificatif facultatif) → l'équipe finance le
**rapproche** du relevé (référence ou preuve, conversion saisie si la devise diffère) et le confirme → la
facture passe réglée (ou partiellement), l'abonnement ou la mise en avant **s'active** au solde. Un reçu de
règlement est téléchargeable. Un virement non retrouvé est rejeté avec un motif ; un trop-perçu ou une
annulation se rembourse **à la main** et s'enregistre (jamais automatique).

---

## Corrections apportées le 29/11 (vérification complète)

| Problème | Effet pour l'utilisateur | Correction |
|---|---|---|
| Essai, leasing, crédit : étape « Paiement » avec moyens de paiement, « Paiement sécurisé… CVV » et « Mode simulation actif — Stripe sera activé » | message faux affiché en production ; le leasing enregistrait un paiement « en attente » | étape remplacée par une explication, bouton « Envoyer ma demande », aucun paiement enregistré côté serveur (test ajouté) |
| « Acheter à l'import » menait à une réservation d'essai | formulaire complet puis refus du serveur : impasse | ouvre la demande d'accompagnement préremplie |
| Assurance : bouton « Payer cette prime » | toujours refusé par le serveur | remplacé par « se règle directement auprès de l'assureur » (test ajouté) |
| Finances du partenaire : liens « Télécharger la facture PDF » | « non autorisé » : le lien n'envoyait pas la connexion | téléchargement authentifié |
| « Facture de prestation » avec « NET À PERCEVOIR » | laissait croire que VIT AUTO reverse de l'argent au partenaire | « Récapitulatif de prestation » : réglé par le client au partenaire, commission due à VIT AUTO sur la facture mensuelle |
| Messages de commande et relances renvoyant vers « Factures et règlements » | onglet introuvable | « Tableau de bord › Finances » |
| Compteur de l'onglet Finances | ignorait les factures en retard ou partiellement réglées | les compte |
| Message de règlement : « en espèces » seulement, alors que la FAQ, l'accueil et les CGV disent « par les moyens que le partenaire accepte » | contradiction | message unique : « directement le partenaire, en espèces ou par un autre moyen qu'il accepte » |
| Frais d'accompagnement import : « selon les instructions de votre conseiller », confirmation à part | aucune coordonnée de virement ; frais absents de la finance et de la Direction | même circuit que les abonnements : coordonnées et référence affichées, déclaration, rapprochement, reçu, synthèse, Direction ; historique repris |
| Politique de sécurité / confidentialité : « paiement par carte traité par Stripe », prestataires de paiement listés | décrivait un paiement en ligne non ouvert | texte conforme : aucun paiement en ligne aujourd'hui |
| Textes publics « compte séquestre VIT AUTO » restés dans les traductions | inutilisés, mais interdits | supprimés |

## Reste à décider ou à construire

- Facture fiscale (TVA) des revenus propres : en attente de l'expert-comptable (`finance-audit-conformite.md` §4 bis).
- Paiement en ligne des revenus propres (prestataire de paiement) et parcours d'achat des publicités : non commencés.
