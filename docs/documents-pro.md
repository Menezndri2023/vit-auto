# Documents pro — les documents du partenaire à son client (lots 1 à 3, 30/11/2026)

Le partenaire émet **son** contrat de location et **sa** facture à son client depuis une
commande acceptée. Le client les retrouve dans sa réservation : il consulte, signe le
contrat, télécharge. VIT AUTO fournit l'outil, n'est pas partie au document et
n'encaisse rien (pied de page de chaque PDF).

## Parcours
- **Partenaire, onglet Documents :**
  - identité légale (raison sociale, adresse, ICE, IF, RC, patente) ;
  - TVA ;
  - logo ;
  - mentions en bas de facture ;
  - clauses personnalisées ;
  - registre des documents émis.
- **Partenaire, Commandes › Gérer** (demande acceptée) :
  - générer le contrat, avec immatriculation, kilométrage et carburant au départ ;
  - émettre la facture ;
  - envoyer, télécharger, annuler.
- **Client, sa réservation :** « Vos documents », avec téléchargement PDF et « Lire et signer » (signature au doigt, horodatée, IP enregistrée).

## Règles
- Aucun document tant que la demande est en attente ou annulée. Un seul document actif de chaque type par réservation.
- Numérotation continue par partenaire et par année (CL-2026-0001, FA-2026-0001), par un compteur atomique. Un numéro annulé n'est jamais réutilisé. Une correction se fait par annulation puis nouveau document.
- Facture refusée s'il manque une mention obligatoire (Maroc : raison sociale, adresse, ICE, IF, RC).
- Devise : celle de saisie de l'annonce, à défaut celle du pays du partenaire. La conversion depuis la réservation (USD) se fait au taux VIT AUTO, imprimé sur la facture.
- Prix de la réservation considérés comme TTC. Si le partenaire est assujetti, la facture détaille le HT et la TVA.
- Jamais de commission VIT AUTO sur un document remis au client. La ligne a aussi été retirée du reçu de réservation, et du JSON lu par le client.

## Paliers (formules du 11/12/2026 : Gratuit, Pro, Premium — identifiant interne du Pro : `business`)
| Outil | Palier |
|---|---|
| Contrat standard, téléchargé par le partenaire (brouillon, invisible du client) | Gratuit |
| Envoi au client, signature en ligne, logo (`documentsClient`) | Pro |
| Facture client (`factureClient`) — location, chauffeur, loisirs | Pro |
| Clauses personnalisées (`clausesContrat`) | Pro |

## Code
- Logique métier : `server/services/documentsPro/documentsPro.js`.
- PDF : `server/utils/pdfDocumentsPro.js`.
- Routes : `server/routes/documentsPro.js` (`/api/documents-pro`).
- Modèles : `DocumentPartenaire`, `CompteurDocument`, `User.documentsPro`.
- Écrans : `src/components/DocumentsPro/`.
- Tests : `server/tests/documentsPro.test.js`, `src/components/DocumentsPro/DocumentsPro.render.test.jsx`.

## À valider (exploitant)
- **Juriste :** les clauses standard du contrat, et la valeur de la signature électronique simple (loi 43-20).
- **Expert-comptable :** les mentions de facture et l'arrivée de la facture électronique DGI.

## Lots 2 et 3 (30/11/2026)
Un seul moteur pour tous les documents. Chaque type est décrit dans `server/services/documentsPro/catalogue.js` : source, moment où il devient possible, signature, palier et champs à compléter. L'écran reçoit ces règles du serveur (`possibles`) et n'en duplique aucune.

| Document | Source | Possible quand | Signé par le client | Palier |
|---|---|---|---|---|
| Contrat de location (CL) | location | demande acceptée | oui | gratuit en brouillon, envoi Pro |
| Contrat téléversé par le partenaire | location | idem | oui | Pro (`contratTeleverse`) |
| État des lieux départ / retour (EL) | location | relevé photo fait | oui | Pro (`etatDesLieux`) |
| Facture (FA) | location, chauffeur, loisirs, pièce, vente | demande acceptée ; vente déclarée | non | Pro (`factureClient`) |
| Avoir (AV) | depuis une facture | à tout moment | non | Pro |
| Devis (DV) | pièce | avant ou juste après acceptation | non | gratuit en brouillon, envoi Pro |
| Bon de livraison (BL) | pièce | commande acceptée | oui (réception) | idem |
| Ordre de mission (OM) | chauffeur | demande acceptée | non | idem |
| Décharge de responsabilité (DR) | loisirs | demande acceptée | oui | idem |
| Bon de commande (BC) | vente (demande d'essai) | après l'essai | oui | idem |
| Reçu d'acompte (RA) | vente | après l'essai, plusieurs possibles | non | Pro (`factureClient`) |
| Facture proforma (PF) | import | dossier confirmé | non | gratuit en brouillon, envoi Pro |
| Mandat d'importation (MI) | import | offre finale acceptée | oui | idem |
| Liste de colisage (LC) | import | préparation de l'export | non | idem |
| Export comptable (CSV) | registre | — | — | Pro (`exportComptable`) |

### Règles ajoutées
- **Contrat téléversé.** Le partenaire dépose son PDF (3 Mo et 30 pages au plus, non protégé) dans l'onglet Documents. Il est vérifié avant d'être rangé dans le dossier privé. À l'émission, VIT AUTO génère la page de conditions particulières (parties, véhicule, dates, prix, caution) et y annexe le PDF du partenaire. L'adresse du modèle est figée sur le contrat : un nouveau modèle ne change pas un contrat déjà émis. Si le modèle est injoignable, le PDF n'est pas livré à moitié (503).
- **État des lieux.** Il est construit à partir du relevé photo déjà en place (kilométrage, carburant, observations, photos). Il porte le numéro du contrat, et le document de retour indique la distance parcourue et l'écart de carburant. Le contrat reprend aussi le kilométrage et le carburant du relevé de départ quand le partenaire ne les ressaisit pas.
- **Devis de pièce avant acceptation.** Le téléphone, l'e-mail, l'adresse et la pièce d'identité du client restent retenus, comme partout ailleurs.
- **Acheteur sans compte VIT AUTO** (vente). Le document reste chez le vendeur, qui le télécharge et le remet en main propre. Les documents financiers sont tout de même émis.
- **Avoir.** Il est plafonné au restant de la facture, avoirs déjà émis déduits, et reprend la même TVA et le même client. Une facture qui porte un avoir ne s'annule plus : on la corrige par un nouvel avoir.
- **Import.** Les lignes viennent de l'offre finale, ou à défaut de l'estimation. La commission VIT AUTO n'y figure jamais.
- **Export comptable.** Il couvre les factures, les avoirs (en négatif) et les reçus d'acompte d'une période, au format CSV lisible par Excel. Les documents annulés y restent, marqués : un trou de numérotation doit pouvoir s'expliquer.

### Écrans
- `DocumentsReservation` est générique, avec les props `source` (`booking` | `lead` | `ie`) et `sourceId`.
- Il est branché sur :
  - les commandes (partenaire) ;
  - les réservations (client) ;
  - les opportunités de vente (vendeur) ;
  - la page de suivi `/essai/:reference` (acheteur connecté) ;
  - le suivi d'un dossier d'import (vendeur et acheteur).
- L'onglet Documents gagne le téléversement du contrat et l'export comptable.

### Routes ajoutées
- `GET /source/:kind/:id`
- `POST /emission`
- `POST /:id/avoir`
- `GET /export-comptable`

### Tests
- `server/tests/documentsProLots23.test.js`.

### À faire relire
Les textes standard de chaque type (`TEXTES` dans `catalogue.js`) sont à faire relire par le juriste, en même temps que les clauses du contrat.
