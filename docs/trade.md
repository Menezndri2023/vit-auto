# VIT AUTO Trade : fiche de référence du pôle import-export

Établie le 2026-12-09, étape 6 du programme de consolidation. Le pôle Trade est **conservé
sans refonte** : cette fiche décrit ce qui existe, comment les briques s'enchaînent, les
règles à ne pas enfreindre et les limites connues. Elle ne contient aucun chiffre d'activité
(le dépôt est public).

Documents détaillés auxquels elle renvoie :

- [import-export-paiement-securise.md](import-export-paiement-securise.md) : paiements, litiges,
  modèle cible de paiement sécurisé (préparé, inactif) ;
- [sequestre.md](sequestre.md) : règlement direct déclaratif ;
- [logistique.md](logistique.md) : mise en relation logistique gratuite, Incoterms® sur la commande ;
- [commissions.md](commissions.md) : grille officielle.

## 1. Les quatre parcours

| Parcours | Pour qui | Objet en base | Écrans | API |
|---|---|---|---|---|
| **Achat d'un véhicule à l'export** | Client qui achète une annonce d'un exportateur | `IETransaction` | `/import-export/listings`, `/import-export/listings/:id`, `/import-export/transaction/:id`, `/import-export/dashboard` | `/api/import-export` |
| **Accompagnement à l'import** (service VIT AUTO suivi par un conseiller) | Client qui veut importer, avec ou sans annonce | `DossierImport` | `/mes-importations`, `/import-voiture/:pays` | `/api/dossiers-import`, `/api/import-cost` |
| **Logistique** (mise en relation gratuite) | Client, vendeur ou exportateur qui cherche un transporteur ou un transitaire | `DemandeLogistique` | `/logistique`, `/logistique/vendeur`, `/transit/logistique` | `/api/logistique`, `/api/incoterms` |
| **Zone Transit** (prestataires sur invitation) | Transitaires, transporteurs | `Prestataire` | `/transit`, `/transit/inscription`, `/import-export/assigned` | `/api/transit` |

Côté exportateur : publication et suivi dans `/importer-dashboard`. Le profil de vérification
est `ImporterPartnerProfile`, les annonces sont des `ImportExportListing`. L'ancienne page
`/importer-apply` redirige vers `/importer-dashboard` : les partenaires de la niche sont des
exportateurs.

## 2. Objets et statuts

### Annonce export : `ImportExportListing`
`draft` → `pending` (modération) → `approved` / `rejected` → `sold` / `archived`.

Champs propres à l'export :
- pays d'origine (`sourceCountry`) ;
- pays de livraison possibles ;
- mode d'expédition ;
- Incoterm par défaut (`incoterm`) et prix par Incoterm (`incotermPrices`) ;
- moyens de règlement acceptés.

Le prix reste dans la devise saisie par l'exportateur.

Ports (2026-12-09) : `portDepart` et `portsArrivee` (liste facultative). Ce sont les lieux que
nomme l'Incoterm. Les règles E et F (EXW, FCA, FAS, FOB) nomment le port de départ, d'où
« FOB Shanghai ». Les règles C et D (CPT, CIP, CFR, CIF, DAP, DPU, DDP) nomment le lieu
d'arrivée, jusqu'où le vendeur paie le fret, d'où « CIF Casablanca ». Le formulaire met en avant
le port correspondant à l'Incoterm choisi (`lieuNommeIncoterm`, `constants/incoterms.js`).

### Transaction export : `IETransaction`
Cycle de 14 étapes, dans un seul champ `status` :

`reserved` → `confirmed` → `in_discussion` → (`inspection_requested` → `inspection_done`) →
`offer_sent` → `offer_accepted` → `payment_pending` → `payment_submitted` → `in_escrow` →
`preparing` → `shipped` → `in_transit` → `delivered` → `funds_released` → `completed` ;
à tout moment `disputed` ou `cancelled`.

Les codes `in_escrow` et `funds_released` sont **historiques** : aucun fonds n'est détenu par
VIT AUTO (voir §4). L'Incoterm est figé à la réservation. Les conditions Incoterms® convenues
(règle, lieu nommé, accord des deux parties) sont tracées à part (`/api/incoterms`).

### Dossier d'import : `DossierImport`
Étapes définies dans `server/constants/dossierImport.js` (affichées au client et à l'admin) :

demande reçue → devis envoyé → frais d'accompagnement réglés → recherche du véhicule →
véhicule réservé → inspection avant départ → règlement du véhicule → préparation à l'export →
embarqué → en mer → arrivé au port → en dédouanement → mainlevée → sorti du port → livré →
immatriculé → clôturé.

Chaque dossier porte la liste des documents attendus (facture commerciale, carte grise
d'origine, certificat d'export…), avec un statut par document : à fournir, fourni, validé,
refusé, non requis.

### Demande logistique : `DemandeLogistique`
`brouillon` → `recue` → `infos_requises` → `validee` → `recherche_prestataires` →
`devis_recus` → `devis_accepte` → `commande_confirmee` → `en_preparation` → `en_transport` →
`livraison_declaree` → `cloturee` ; ou `annulee` / `litige`. Les devis des prestataires ont
leur propre cycle (`propose`, `accepte`, `refuse`, `expire`…).

### Coût d'import : `ImportCostConfig`
Un barème par **pays de destination**, dans la devise de ce pays : droits, taxes, assurance,
surcoût selon l'âge du véhicule, âge maximal… Chaque barème porte sa source, sa date de
dernière vérification (`lastVerifiedAt`) et sa périodicité de revue (`reviewEveryMonths`,
12 mois par défaut). Le simulateur de `/import-voiture/:pays` s'en sert.

## 3. Règles intouchables

1. **Aucun encaissement pour compte de tiers.** Le prix du véhicule est réglé directement entre
   le client et l'exportateur (règlement direct déclaratif). Le paiement sécurisé maison est
   fermé côté serveur (`IE_ESCROW_ENABLED`, réponse 503 `SEQUESTRE_SUSPENDU`). Le futur circuit
   via un prestataire habilité (`PaiementSecurise`) est préparé mais **inactif**.
2. **Le mot « séquestre » ne figure dans aucune promesse publique.**
3. **Commissions** (grille officielle du 2026-10-30) : 2 % sur la vente d'un véhicule importé ou
   exporté (clé `vente`) ; 3 % configuré pour les transactions générales `import_export`, sans
   transaction à ce jour ; **logistique gratuite**. Une seule clé par transaction, jamais de cumul.
4. **Aucune conversion** : chaque montant reste dans la devise où il a été saisi (annonce,
   barème, dossier). Remboursement dans la devise de la transaction.
5. **Aucun remboursement automatique** : toute décision d'argent revient à un admin et est tracée.
6. **VIT AUTO n'est ni transporteur ni transitaire** : elle qualifie, met en relation et trace.

## 4. Ce que fait l'admin

- **Modération** des annonces export et des profils exportateurs.
- **Barèmes d'import** par pays, à revoir à la date prévue.
- **Dossiers d'import** : faire avancer les étapes et valider les documents.
- **Logistique** : qualifier les demandes, solliciter les prestataires, suivre les indicateurs
  (export CSV).
- **Litiges** : décision humaine, avec un remboursement possible seulement s'il est décidé et tracé.

Ces droits sont rattachés aux portées admin de `server/constants/adminScopes.js`.

## 5. Tests qui protègent le pôle

Serveur (`server/tests/`) :

| Domaine | Fichiers |
|---|---|
| Annonces | `ieListingValidation`, `ieListingBusiness`, `ieListingIncotermPricing`, `migrateIEListingData` |
| Transactions | `ieTransaction.escrow`, `ieVentilation`, `ieDocumentUpload`, `ieLogisticsAssignment`, `ieAnalytics` |
| Dossiers et devises | `dossierImport`, `dossierImportEtape3`, `importDevise`, `accompagnementImportDevise`, `importCostMorocco`, `seedImportCostConfigs` |
| Incoterms et logistique | `incoterms`, `logistique`, `logistiqueMonetisation`, `litigesReservationsLogistique`, `zoneTransit` |
| Règles d'argent | `encaissementTiers`, `assietteCommission`, `partnerExport` |

Le hook `pre-push` et `scripts/verifierLocalement.mjs` rendent en plus les pages
`/importer-dashboard` et `/mes-importations` sous la CSP de production.

## 6. Limites connues (à traiter seulement sur décision de l'exploitant)

1. **Un seul champ `status`** mêle le commercial, le paiement et la logistique. Un litige écrase
   le statut commercial. Il faut le refondre avant tout paiement sécurisé réel (voir
   import-export-paiement-securise.md, §7-8).
2. **Les codes de statut `in_escrow` et `funds_released`** évoquent une détention de fonds qui
   n'existe pas. Leurs libellés affichés sont neutres (« Paiement confirmé », « Exportateur
   réglé ») et `src/i18n/i18n.promessesPaiement.test.js` bloque toute promesse de séquestre dans
   les textes publics. Seul l'onglet admin s'intitule encore « Escrow / Séquestre ». Renommer
   les codes eux-mêmes demanderait une migration de données : ce n'est pas prévu.
3. **Incoterm des annonces** : une annonce peut être publiée sans Incoterm ni prix par Incoterm.
   L'acheteur ne sait alors pas ce que couvre le prix (transport, assurance, dédouanement).
   Depuis le 2026-12-09, l'exportateur peut renseigner en une fois l'Incoterm, le transport, le
   fret estimé et le délai de toutes ses annonces : bouton « Incoterm en lot » dans
   `/importer-dashboard`, route `POST /api/import-export/listings/bulk-logistics`. Cette saisie ne
   remet pas les annonces en modération, puisque seules les conditions changent, et l'admin en est
   prévenu. Une règle maritime n'est jamais posée sur une annonce en transport aérien ou terrestre.
4. **Barèmes d'import** : leur fiabilité dépend de la revue périodique. Rien ne bloque un
   barème dont la date de revue est dépassée.
5. **Devises des annonces** : certaines annonces export sont en dollars ou dans la devise du
   pays d'origine. C'est conforme au principe « devise de saisie », mais le visiteur marocain ne
   voit pas de prix en dirhams. Toute évolution relève de la règle « zéro conversion » et doit
   donc être décidée par l'exploitant.
6. **Double commission possible** entre une demande d'essai et une transaction IE portant sur la
   même vente (risque faible, à couvrir dans le futur modèle).
