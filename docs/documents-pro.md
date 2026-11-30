# Documents pro — contrat de location et facture du partenaire (lot 1, 30/11/2026)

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

## Paliers
| Outil | Palier |
|---|---|
| Contrat standard, téléchargé par le partenaire (brouillon, invisible du client) | Gratuit |
| Envoi au client, signature en ligne, logo (`documentsClient`) | Essentiel |
| Facture client (`factureClient`) — location, chauffeur, loisirs | Essentiel |
| Clauses personnalisées (`clausesContrat`) | Business |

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

## Lots suivants
- **Lot 2 :**
  - téléversement du contrat propre au partenaire, avec champs remplis automatiquement ;
  - état des lieux relié au contrat ;
  - documents de vente (bon de commande, reçu d'acompte, facture de vente) ;
  - documents de pièces (devis, facture, bon de livraison).
- **Lot 3 :**
  - ordre de mission du chauffeur ;
  - décharge de responsabilité pour les loisirs ;
  - documents import-export (proforma, mandat, liste de colisage) ;
  - avoirs et export comptable.
