# VIT AUTO — Référentiel financier et spécifications fonctionnelles consolidées

- **Version :** 1.0
- **Date :** 28 novembre 2026
- **Entité :** VIT GLOBAL TECHNOLOGIES GROUP (raison sociale relevée sur les pièces officielles : SARLAU — voir `server/constants/company.js`)
- **Produit :** VIT AUTO
- **Statut :** base fonctionnelle validée, mise en œuvre progressive
- **Périmètre :** facturation, revenus de la plateforme, paiements, commissions, règlements partenaires, remboursements et intégrations PSP.

Ce document est le texte de l'exploitant, conservé tel quel comme référence. L'état de mise en
œuvre et la matrice de conformité se trouvent dans `docs/finance-audit-conformite.md`.

---

## 1. Objet et principes directeurs

Le présent document définit les règles fonctionnelles, financières et opérationnelles du pôle financier de VIT AUTO.

Il constitue le référentiel de référence pour :

- l'évolution du système financier existant ;
- la gestion des revenus propres de VIT AUTO ;
- la facturation des partenaires ;
- l'enregistrement des paiements directs ;
- les futurs raccordements aux prestataires de paiement ;
- la gestion des remboursements et des impayés ;
- le contrôle et la traçabilité des opérations financières.

### 1.1 Principe fondamental

VIT AUTO doit distinguer strictement :

- **A. Les revenus propres de VIT AUTO :** les montants dus directement à VIT GLOBAL TECHNOLOGIES GROUP.
- **B. Les paiements dus aux partenaires :** les sommes que les clients règlent directement aux vendeurs, agences, prestataires ou autres partenaires.
- **C. Les services externalisés :** les prestations exécutées par des tiers, dont le prix est réglé directement au prestataire.

VIT AUTO ne doit pas devenir implicitement un collecteur de fonds pour des tiers sans autorisation juridique, contractuelle et technique appropriée.

### 1.2 Principes obligatoires

1. Ne jamais confondre les revenus de VIT AUTO et les fonds appartenant aux partenaires.
2. Ne pas encaisser le prix d'une prestation externalisée pour le compte d'un tiers sans validation préalable.
3. Préserver les règles financières déjà configurées dans le code.
4. Ne pas créer de deuxième registre financier si un registre existant remplit déjà la fonction.
5. Ne pas modifier les règles métier sans décision explicite.
6. Conserver la traçabilité des opérations manuelles et automatiques.
7. Séparer les environnements de test et de production.
8. Ne jamais activer un moyen de paiement sans validation du prestataire et de son cadre contractuel.

---

## 2. Classification des flux financiers

### 2.1 Circuit A — Revenus propres de VIT AUTO

Le bénéficiaire final est VIT GLOBAL TECHNOLOGIES GROUP.

| Catégorie | Règle |
|---|---|
| Abonnements partenaires | Encaissement direct par VIT GLOBAL |
| Boosts et mises en avant | Encaissement direct par VIT GLOBAL |
| Publicités | Encaissement direct après création du parcours commercial |
| Factures de commissions partenaires | Règlement direct à VIT GLOBAL |
| Frais de service client de 0,5 % | Mécanisme conservé, application soumise à validation juridique et fiscale |

Ce circuit est prioritaire pour la mise en œuvre des paiements. Il ne nécessite pas de mécanisme de split, sous réserve que le compte marchand et les contrats du prestataire soient établis au nom de VIT GLOBAL et autorisent les activités concernées.

### 2.2 Circuit B — Paiements directs aux partenaires

Le bénéficiaire du paiement est le partenaire concerné.

| Activité | Bénéficiaire | Traitement VIT AUTO |
|---|---|---|
| Location | Agence partenaire | Suivi de réservation et enregistrement du règlement |
| Chauffeur | Partenaire concerné | Suivi de la prestation et des sommes dues à VIT AUTO |
| Loisirs et activités | Prestataire partenaire | Suivi de la réservation et du règlement |
| Pièces détachées | Vendeur partenaire | Suivi de la commande et du règlement |
| Vente directe de véhicule | Vendeur | Mise en relation et suivi commercial |
| Import/export | Exportateur | Déclaration, confirmation et suivi de règlement |

Le paiement du client au partenaire ne constitue pas un encaissement de VIT AUTO. Les sommes dues à VIT AUTO par les partenaires sont néanmoins enregistrées, facturées et recouvrées séparément.

### 2.3 Circuit C — Services externalisés

| Service | Règle de paiement |
|---|---|
| Inspection automobile | Paiement direct au prestataire |
| Transport | Circuit Logistique existant, paiement direct au transporteur |
| Transit | Paiement direct au transitaire |
| Douanes | Paiement selon le circuit légal et le destinataire concerné |
| Immatriculation | Paiement direct au prestataire ou organisme concerné |
| Garantie | Paiement direct au fournisseur ou partenaire concerné |

VIT AUTO peut faciliter la demande, la transmission d'un devis, l'acceptation et le suivi, sans encaisser le prix de la prestation externalisée. Une prestation réellement exécutée et vendue par VIT GLOBAL pourra faire l'objet d'une étude distincte avant toute activation d'encaissement.

---

## 3. Gestion des revenus propres de VIT AUTO

### 3.1 Abonnements partenaires

Formules existantes : Individuel Plus, Business, Exportateur. Le système actuel de demande et de validation administrative doit être conservé et complété.

**Parcours cible**

1. Le partenaire choisit une formule.
2. Le système vérifie son éligibilité, son éventuelle période d'essai et ses codes promotionnels.
3. Le système calcule le montant réellement dû.
4. Une commande et une référence de paiement sont générées.
5. Le partenaire choisit un moyen de paiement disponible.
6. Le paiement est confirmé ou placé en attente de vérification.
7. L'abonnement est activé selon les règles existantes.
8. Une facture ou pièce comptable appropriée est générée.
9. L'opération apparaît dans l'historique financier.

**Règles à préserver :** essai gratuit de 30 jours lorsqu'il est applicable ; codes promotionnels existants ; validation administrative des demandes lorsque nécessaire ; règles d'éligibilité et de durée des abonnements ; pas de double facturation ou de double activation.

Un paiement déclaré mais non confirmé ne doit pas activer automatiquement l'abonnement.

### 3.2 Boosts et mises en avant

Offres existantes : 24 heures, 7 jours, 30 jours, internationale.

**Parcours cible**

1. Le partenaire sélectionne une offre.
2. Il sélectionne le véhicule, l'annonce ou le contenu concerné.
3. Le système affiche le prix et les conditions.
4. Une commande de paiement est créée.
5. Le paiement est effectué.
6. La commande est confirmée.
7. Le boost est activé pour la durée prévue.
8. La date de début et la date d'expiration sont enregistrées.

La durée ne doit commencer qu'au moment défini par la règle métier existante, et non simplement à la création de la commande.

### 3.3 Publicités

Les tarifs configurables dans l'administration sont conservés. Formats : bannière, page d'accueil, catégorie, référencement et visibilité SEO.

**Décision :** aucun parcours d'achat publicitaire en ligne ne doit être activé avant la mise en place de ses fonctionnalités.

**Parcours futur :** choix du format, de l'emplacement et de la durée ; saisie des informations de campagne ; transmission des éléments créatifs ; validation administrative ; devis ou commande ; facturation ; paiement à VIT GLOBAL ; activation et suivi de campagne.

En attendant, les tarifs restent utilisables en interne. Ils ne doivent pas être présentés comme des offres immédiatement achetables si le parcours n'existe pas.

### 3.4 Facturation des commissions partenaires

Le registre existant des commissions constitue la source de référence. Le système doit conserver : le calcul existant ; les règles par activité ; les événements générateurs de commission ; les règles de validation ; les factures mensuelles par partenaire et par entité.

**Parcours cible**

1. Une prestation ou opération génératrice de commission est enregistrée.
2. Le registre calcule la somme due selon les règles existantes.
3. La créance est rattachée au partenaire et à l'entité concernée.
4. Une facture périodique est générée.
5. Le partenaire reçoit sa facture.
6. Le partenaire règle VIT GLOBAL.
7. Le règlement est rapproché de la facture.
8. La facture passe au statut payé après confirmation effective.

Le système ne doit pas recalculer arbitrairement les commissions ou créer de nouvelles règles de taux.

**Paiement des factures :** virement bancaire ; carte ; Mobile Money lorsque disponible ; autre moyen expressément validé par VIT GLOBAL et son prestataire. Le paiement par virement est le premier moyen transitoire à mettre en place.

---

## 4. Virement bancaire transitoire

### 4.1 Décision

Le règlement par virement bancaire est autorisé dès maintenant pour les sommes dues directement à VIT GLOBAL : abonnements partenaires, boosts, factures de commissions, futures commandes publicitaires après ouverture du parcours. Il ne concerne pas les sommes dues aux partenaires pour leurs prestations.

### 4.2 Informations à afficher

L'administration configure : nom du bénéficiaire ; nom de la banque ; RIB ; IBAN lorsque pertinent ; BIC/SWIFT lorsque nécessaire ; devise acceptée ; instructions de paiement ; coordonnées de contact en cas de difficulté.

Les informations bancaires ne doivent pas être codées en dur dans les composants. Elles doivent être administrables et protégées contre les modifications non autorisées.

### 4.3 Référence de paiement

Chaque facture ou commande dispose d'une référence unique, que le partenaire utilise dans le libellé de son virement. Le système permet : la déclaration d'un virement ; le dépôt facultatif d'un justificatif ; l'affichage du montant déclaré et de la date de déclaration ; le rapprochement administratif ; la confirmation ou le rejet motivé.

Un justificatif envoyé par le partenaire ne constitue pas une preuve définitive de réception des fonds.

### 4.4 Rapprochement bancaire

Le statut payé ne peut être attribué qu'après vérification du crédit effectif sur le compte bancaire ou rapprochement avec une information bancaire fiable. Le système conserve : l'administrateur ayant effectué la vérification ; la date et l'heure ; le montant confirmé ; la référence bancaire disponible ; la preuve ou la source de rapprochement ; les éventuels écarts.

---

## 5. Facturation, relances et impayés

### 5.1 Cycle de vie d'une facture

Statuts fonctionnels : brouillon ; émise ; envoyée ; paiement déclaré ; en vérification ; partiellement payée ; payée ; en retard ; contestée ; annulée. Ils doivent être adaptés aux modèles existants et ne pas provoquer la duplication des états déjà implémentés.

### 5.2 Relances automatiques

Le système prévoit : une notification à l'émission ; une notification avant échéance lorsque configurée ; une première relance après échéance ; des relances ultérieures selon une fréquence administrable ; une notification de paiement confirmé. Chaque relance est historisée. Le calendrier des relances et les conséquences d'un retard doivent respecter les contrats et les conditions applicables. Aucune pénalité ou résiliation automatique ne doit être inventée.

### 5.3 Factures partielles

Une facture n'est payée que lorsque le total des règlements confirmés atteint le montant exigible, en tenant compte des éventuels ajustements autorisés. Les montants déclarés mais non confirmés ne sont pas inclus dans le total payé.

---

## 6. Frais de service client de 0,5 %

Le mécanisme est conservé. Il est distinct des sommes dues aux partenaires, des abonnements, des boosts, des factures de commissions et des frais du prestataire de paiement.

Avant activation en production, valider : la base exacte de calcul ; le traitement fiscal ; la présentation HT/TTC ; les règles en cas d'annulation ; les règles de remboursement ; la cohérence avec les conditions générales et les contrats partenaires ; l'information préalable et explicite du client.

Le mécanisme existant doit être audité et réutilisé. Ne pas créer un second frais de 0,5 % ni modifier sa base de calcul sans décision formelle.

---

## 7. Dépôts, soldes et cautions

### 7.1 Acomptes et dépôts de réservation

Les conditions de dépôt sont configurées par le partenaire, dans les limites et règles définies par VIT AUTO : montant fixe ou pourcentage ; montant restant ; échéance du solde ; conditions de règlement ; conditions en cas d'annulation. Le client voit les conditions avant de confirmer. Aucun taux universel ne doit être imposé sans décision métier.

### 7.2 Caution de location

La caution est distincte du montant de réservation. Elle est gérée directement par le partenaire, n'est pas incluse dans le total encaissé par VIT AUTO, n'est pas un revenu de VIT AUTO et doit être clairement présentée au client. La restitution ou la retenue relève du partenaire.

---

## 8. Annulations et remboursements

Le système distingue : annulation ; calcul de l'éligibilité ; décision ; exécution ; confirmation du remboursement. Pas de remboursement intégral systématique. Les règles tiennent compte du type de service, de l'auteur, du délai, de l'état de la prestation, des conditions acceptées, du montant déjà payé et des soldes impayés.

Les remboursements par un PSP ne sont possibles que si le paiement initial a été traité par ce prestataire et que ses capacités le permettent. Les remboursements de règlements bancaires manuels suivent une procédure administrative et comptable distincte. Aucune règle de remboursement ne doit être inventée par le développeur.

---

## 9. Périmètres exclus de l'encaissement VIT AUTO

| Activité | Traitement |
|---|---|
| Import/export | Paiement direct à l'exportateur |
| Achat direct de véhicule | Paiement direct au vendeur |
| Leasing/crédit | Demande au partenaire financeur |
| Assurance | Demande à l'assureur ou partenaire autorisé |
| Séquestre | Désactivé |
| Change de devises | Désactivé |
| Caution de location | Gérée par le partenaire |
| Services externalisés | Paiement direct au prestataire |

- **Import/export :** l'acheteur règle directement l'exportateur ; le paiement est déclaré puis confirmé par l'exportateur selon le circuit existant ; la commission due par l'exportateur est suivie et facturée séparément ; le prix ne doit pas être réintroduit dans l'encaissement de VIT AUTO.
- **Achat direct de véhicule :** parcours commercial et demande d'essai conservés ; règlement directement entre acheteur et vendeur.
- **Leasing et assurance :** offres présentées dans l'écosystème ; VIT AUTO agit comme plateforme de présentation, demande ou mise en relation ; elle ne se présente pas comme assureur, prêteur ou établissement financier ; aucune prime ou échéance encaissée tant que le cadre n'a pas été validé.

---

## 10. Prestataires de paiement

Prestataires envisagés : Attijariwafa Payment / Attijari Payment, ChariPay, GeniusPay, tout autre prestataire répondant aux besoins de VIT GLOBAL.

**10.1 Priorité :** encaisser d'abord les revenus propres de VIT AUTO. Split marketplace, sous-marchands et paiements pour compte de tiers ne sont pas des prérequis à cette première ouverture.

**10.2 Avant intégration en production, obtenir confirmation sur :** compte marchand au nom de VIT GLOBAL ; activités autorisées ; pays et devises ; cartes et moyens ; frais ; délais de règlement ; remboursements ; webhooks et leur sécurisation ; KYC/KYB ; résiliation ; restrictions. Pour le split, confirmation écrite distincte (bénéficiaires, distribution, remboursements, commissions, réserves, reversements). Aucune fonctionnalité de split ne doit être considérée disponible sur la base d'une simple mention commerciale.

**10.3 Architecture :** connecteurs PSP séparés de la logique métier ; changer de prestataire sans reconstruire factures, commandes, registre, règles de calcul, historiques, écrans. Le prestataire n'est pas la source de vérité de la comptabilité.

---

## 11. Architecture fonctionnelle et données

Objets à identifier et réutiliser : facture ; commande de paiement ; transaction PSP ; règlement bancaire ; créance partenaire ; déclaration de paiement ; remboursement ; journal financier ; configuration financière ; rapprochement.

Exigences : identifiants uniques ; idempotence des paiements et webhooks ; authentification des webhooks ; journalisation des statuts ; historique des actions administratives ; protection contre les doubles paiements ; règlements partiels ; séparation des devises ; contrôle d'accès par rôle ; séparation sandbox/production ; gestion des erreurs et opérations en attente ; compatibilité avec l'existant.

---

## 12. Administration financière

En réutilisant les écrans existants : revenus propres ; factures ; impayés ; déclarations de virement ; vérification et rapprochement ; confirmation ou rejet motivé ; paramètres bancaires ; transactions PSP ; remboursements ; relances ; registre des commissions ; exports selon les droits. Actions sensibles protégées par des permissions spécifiques et historisées.

---

## 13. Sécurité et conformité

Aucun paiement en production sans validation du prestataire, des activités, des contrats, des obligations réglementaires, des procédures comptables et fiscales, de la sécurité technique. Ne pas stocker de données de carte ; interfaces sécurisées du PSP ; signatures des webhooks vérifiées ; montants non modifiables sans autorisation ; preuves conservées ; aucune confirmation par une action administrative non autorisée. Le mode sandbox reste disponible.

---

## 14. Plan de mise en œuvre

1. **Audit et cartographie** — rapport d'audit et matrice de conformité.
2. **Formalisation et correction métier** — spécification détaillée et liste des écarts.
3. **Virement bancaire** — circuit de règlement bancaire opérationnel pour les revenus propres.
4. **Facturation et recouvrement** — factures d'abonnements, de boosts, de commissions ; relances ; espace partenaire ; historiques et reçus.
5. **Intégration PSP** — après autorisation.
6. **Publicités** — parcours de commande, devis, validation, facturation, paiement, activation et expiration des campagnes.

---

## 15. Critères d'acceptation

1. Un partenaire peut connaître les sommes dues à VIT AUTO.
2. Une facture peut être émise et consultée.
3. Les coordonnées bancaires et la référence de règlement sont affichées.
4. Un virement déclaré reste en attente jusqu'à vérification.
5. Un administrateur autorisé peut rapprocher et confirmer le paiement.
6. Les paiements partiels sont correctement suivis.
7. Les relances sont historisées.
8. Les abonnements et boosts ne sont pas activés avant confirmation du paiement, sauf règle d'essai ou de promotion applicable.
9. Les commissions continuent d'être calculées selon les règles existantes.
10. Les paiements directs aux partenaires ne sont pas comptabilisés comme des revenus de VIT AUTO.
11. Les services externalisés ne peuvent pas déclencher un encaissement VIT AUTO non autorisé.
12. Les restrictions sur l'achat direct, l'import/export, l'assurance, le leasing, le séquestre et le change sont respectées.
13. Les transactions PSP sont traçables et idempotentes.
14. Les environnements de test et de production sont séparés.
15. Aucune règle financière existante n'a été modifiée sans décision formelle.

---

## 16. Décisions restant conditionnelles

Non autorisés pour la production à ce jour : paiements par carte et Mobile Money ; choix final du PSP ; split marketplace ; paiement pour compte de tiers ; encaissement des primes d'assurance ; encaissement des financements et loyers de leasing ; application effective du frais client de 0,5 % ; politique fiscale et comptable définitive de certaines factures et frais.

---

## 17. Gouvernance

Toute modification doit être motivée, documentée, identifier les modules concernés, préserver les données existantes, être testée et validée avant mise en production. Aucune décision technique ne doit modifier implicitement le modèle financier de VIT AUTO.

**Principe final :** VIT AUTO encaisse d'abord ses propres revenus, suit séparément les sommes dues par les partenaires et ne collecte pas les fonds de tiers sans autorisation explicite.
