# Audit de lancement : prix, annonces, import, chauffeurs et sécurité (30/11/2026)

Mesures relevées le 30/11/2026 sur la base de production, en lecture seule. Les taux du jour proviennent d'open.er-api.com.

## 1. Défauts corrigés dans le code

| # | Défaut | Conséquence | Correction |
|---|---|---|---|
| 1 | La réservation d'un chauffeur ne vérifiait pas le statut du profil. | Un profil en attente, refusé ou archivé restait réservable par son lien direct. Le chauffeur était le seul service dans ce cas. | Code 409 « Chauffeur non disponible » (`bookingController.createBooking`). |
| 2 | Le règlement direct passait en « préparation » sans l'étape qui suit un paiement réglé. | Aucun transitaire n'était assigné et aucun administrateur n'était prévenu. L'exportateur n'apprenait l'obligation du rapport d'inspection qu'au blocage de l'expédition. | Le vendeur confirme la réception → `onEscrowSecured`. Un dossier déjà confié par un administrateur n'est jamais réattribué. |
| 3 | L'assignation automatique comparait le nom du pays de destination (« Maroc ») au code du pays du transitaire (« MA »). | Aucun transitaire ne pouvait jamais être assigné automatiquement, quel que soit le circuit. | Correspondance par nom ou par code (`codeDePays`, `utils/countries.js`). |
| 4 | Le catalogue export montrait des véhicules interdits d'importation dans le pays du visiteur. | Au Maroc (5 ans maximum), 58 annonces sur 208 ; en Côte d'Ivoire, 61 sur 211. La réservation restait possible, et l'achat direct répondait à tort « aucun barème configuré ». | Ces annonces ne sont plus listées pour ces pays. Réservation et achat direct répondent 409 `IMPORT_INTERDIT` avec le vrai motif, sans transaction ni conversation créées. |
| 5 | Le Bénin, le Togo, la Guinée, le Ghana et le Nigeria manquaient à la table des noms de pays. | Leurs visiteurs voyaient tout le catalogue export, sans filtre par pays. | Les cinq pays ont été ajoutés. |
| 6 | Les taux de change sont saisis à la main et n'avaient pas bougé depuis le 23/07. Rien ne le signalait. | Voir § 2.1. | Nouvelle alerte de la veille de maintenance (Santé système et digest quotidien) : attention au-delà de 30 jours, critique au-delà de 90. |

Tests : `server/tests/auditPrixParcours.test.js`, 9 tests. Sans les correctifs, 7 d'entre eux échouent. Quatre tests de `booking.create.test.js` réservaient des chauffeurs « en attente » : ils masquaient le défaut n° 1 et sont désormais approuvés.

## 2. Données de production à corriger par l'exploitant

### 2.1 Taux de change (Configuration métier › Devises)

| Devise | Taux en base (23/07) | Taux du 30/11 | Écart |
|---|---|---|---|
| MAD | 9,9174 | 10,0409 | −1,2 % |
| EUR | 0,9147 | 0,9143 | 0 % |
| XOF / XAF | 600 | 599,75 | 0 % |
| **CNY** | 7,1006 | 6,6639 | **+6,6 %** |
| **NGN** | 1500 | 1359,9 | **+10,3 %** |
| **GHS** | 15 | 11,818 | **+26,9 %** |
| CAD | 1,3333 | 1,4251 | −6,4 % |
| CHF | 0,8824 | 0,8365 | +5,5 % |
| GNF | 9230,77 | 8836,2 | +4,5 % |
| GBP | 0,7843 | 0,7634 | +2,7 % |

Le Maroc, la zone euro et la zone CFA sont justes. Le yuan est la devise de saisie des exportateurs chinois. Le naira et le cedi concernent deux pays de livraison du catalogue export.

**Recommandation** : mise à jour automatique hebdomadaire depuis une source publique, avec un garde-fou qui refuse un saut de plus de 10 % sans validation et inscrit la source dans le journal. C'est une décision de l'exploitant (décision Q4 du 28/11 : taux et source tracés).

### 2.2 Annonces export (219, un seul exportateur)

- **2 annonces chinoises libellées en dirhams**, presque certainement des dollars :
  - Trumpchi GS4 2018 à 19 440 MAD, soit 1 960 $ ;
  - Nissan Sylphy 2016 à 13 500 MAD, soit 1 361 $.

  Les 204 annonces en dollars valent entre 4 124 et 60 000 $. Une annonce est en CNY (51 000 ¥, plausible). Quatre sont en EUR : des modèles 2024-2025 neufs entre 6 400 et 10 600 €. La devise est à faire confirmer par l'exportateur.
- **Aucune des 219 annonces n'a d'Incoterm.** Le prix n'est pas qualifié (départ usine, chargé à bord, rendu…). Le devis compte donc par prudence tous les frais à la charge de l'acheteur. Il faut demander à l'exportateur sa règle : FOB Shanghai le plus souvent.
- **Fret à 0 sur toutes les annonces et aucune ligne de transport configurée.** Le devis applique le fret par défaut du pays de destination (1 200 $). Il faudra configurer au moins la ligne Chine → Maroc (Casablanca, Tanger Med).
- **8 annonces export et 28 véhicules attendent la modération depuis 80 à 128 jours** (un seul propriétaire par file). Il faut décider : publier ou refuser avec un motif.
- **Concentration** : un seul exportateur détient les 219 annonces. Son départ viderait le service.

### 2.3 Véhicules (486 approuvés ou en attente)

- Devises cohérentes avec le pays : 338 au Maroc en MAD et 64 en France en EUR.
- Écarts :
  - 1 véhicule en Côte d'Ivoire saisi en **XAF** au lieu de XOF (même valeur, mauvais libellé) ;
  - 1 véhicule en France saisi en USD ;
  - 2 véhicules en France à **2 077 et 2 623 $/jour**, à vérifier (gamme de luxe ou erreur de saisie).
- 7 véhicules en attente au Maroc sans aucun prix.
- Les 27 véhicules à 0 (un par pays) sont des **démonstrations** (badge, jamais réservables) : c'est normal.

### 2.4 Chauffeurs

- **Seulement 2 chauffeurs réels approuvés**. Les autres sont des démonstrations.
  - Le premier n'a **aucun tarif** (devise USD) : personne ne peut le réserver.
  - L'autre, au Maroc, a 60 $/jour sans devise de saisie : il est affiché par conversion.
- La publication accepte un profil sans aucun tarif, ce qui crée un profil impossible à réserver.

### 2.5 Dossiers restés ouverts

- 4 réservations (1 location et 3 chauffeurs, de juin et septembre) : le contrôle a demandé leur clôture le 29/11 et elles attendent la réponse du partenaire et du client. Le dispositif fonctionne.
- 1 essai de vente (`VIT-VENTE-2026-000001`) reste « client arrivé » depuis juin. Le contrôle ne couvre pas les essais : il faut le clore à la main.
- 2 transactions d'import de juillet (`payment_pending` et ancien circuit) : probablement des tests, à annuler.

## 3. Parcours d'importation, jusqu'à la livraison

Le parcours actif est le suivant :
1. réservation, puis confirmation par l'exportateur ;
2. discussion, avec une inspection éventuelle ;
3. offre finale, puis acceptation par l'acheteur ;
4. conditions acceptées par les deux parties ;
5. l'acheteur déclare son règlement et le vendeur en confirme la réception ;
6. préparation de l'export (transitaire assigné, rapport d'inspection exigé) ;
7. expédition, puis suivi du transport ;
8. l'acheteur confirme la livraison, ce qui clôt la transaction et enregistre la commission due par l'exportateur.

Ce qui manque encore pour un parcours sans trou :
1. **Aucun transitaire en production.** Tant qu'il n'y en a pas, chaque dossier revient à l'administrateur, qui doit désigner un agent. Recruter au moins un transitaire agréé au Maroc (Casablanca ou Tanger Med) et un en Côte d'Ivoire est un **prérequis** pour vendre de l'import.
2. **Il n'y a pas d'étape entre « en transit » et « livré ».** Un véhicule arrive au port, est dédouané (DUM au Maroc, quittance des droits), immatriculé (carte grise W18 puis définitive), puis remis. Il faudrait les étapes suivantes, tenues par le transitaire, avec leurs pièces :
   - arrivée au port ;
   - en douane ;
   - dédouané ;
   - prêt à être retiré ou livré.
3. **L'offre finale est en EUR par défaut** (`finalOffer.currency`), alors que les annonces sont en USD. Il vaudrait mieux reprendre la devise de l'annonce par défaut.

## 4. Parcours chauffeur : proposition

Le parcours actuel :
- **Demande** : le client choisit l'unité (heure, demi-journée, journée, mois), la zone, la date, le départ et la destination.
- **Prise en charge** : le partenaire accepte, et les coordonnées sont alors dévoilées. Le jour de la course, un code de remise réservé au chauffeur sert à la prise en charge.
- **Clôture** : elle est contrôlée.

Le cadre est solide. Ce qui manque, c'est le produit que les clients achètent vraiment au Maroc :
1. **Transfert aéroport à prix fixe** (Mohammed V, Marrakech-Ménara, Agadir, Tanger) : prix par zone, déjà possible avec les zones tarifaires. Le client saisit son numéro de vol, son nombre de passagers et ses bagages. C'est l'offre la plus demandée et la plus simple à vendre.
2. **Au moins un tarif obligatoire à la publication**, et l'affichage « à partir de X DH/heure » sur la carte.
3. **Délai de réponse** : sans réponse du chauffeur sous 2 h (ou 30 min pour une course du jour même), le client se voit proposer automatiquement d'autres chauffeurs de la zone.
4. **Badge de vérification** :
   - permis professionnel ;
   - carte professionnelle ou agrément de transport touristique ;
   - assurance du véhicule.

   Ces pièces existent déjà dans la validation par métier, mais rien ne les affiche au client.
5. **« Chauffeur en route »** : réutiliser le suivi GPS des livraisons (déjà en production) pour la prise en charge.
6. **Avis après la mission** : la production n'en compte aucun. Une demande d'avis automatique à la clôture lancerait la preuve sociale.

## 5. Sécurité

| Contrôle | État |
|---|---|
| Dépendances (front et serveur, production) | 0 vulnérabilité |
| En-têtes | CSP stricte, HSTS 180 jours, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy |
| Secrets suivis par git | Aucun |
| Double authentification de l'administrateur | **Activée** |
| Nombre d'administrateurs | **1 seul**, un point de défaillance unique |
| Sauvegardes de la base | À confirmer côté Atlas (palier et rétention) |

À faire avant le lancement :
- un **second administrateur**, avec une portée limitée et la double authentification ;
- des **sauvegardes Atlas vérifiées** : faire un essai de restauration, pas seulement activer l'option ;
- HSTS : passer à 1 an et à `preload` une fois le domaine stabilisé.

## 6. Préparation commerciale

État réel de la production au 30/11, comptes de test exclus :
- 7 clients, 19 partenaires (8 au Maroc, 6 en Côte d'Ivoire, 2 en Chine, 2 en France), 1 administrateur ;
- 1 inscription et 0 réservation sur les 30 derniers jours, 8 réservations au total, 0 avis ;
- 16 abonnements, tous gratuits.

Le produit est techniquement prêt. Il n'a pas encore de **liquidité** : l'offre existe à Casablanca et Marrakech en location (HO RENT, BOYZONE, HADRANE…), mais la demande ne vient pas encore. Ordre recommandé :
1. **Un seul marché, une seule promesse, à commencer par la location de voitures au Maroc.** C'est là que se trouvent 338 véhicules réels.
2. **Corriger les données qui se voient** : prix export, Incoterms, files de modération, chauffeurs sans tarif.
3. **Acquisition** :
   - SEO local (« location voiture Casablanca aéroport ») ;
   - Google Business Profile ;
   - partenariats avec des hôtels et des riads pour le transfert aéroport ;
   - campagnes vers la diaspora (MRE) avant l'été et les fêtes.
4. **Preuve sociale** : les 10 premières locations accompagnées à la main, avec un avis obtenu pour chacune.
5. **Monétisation** : les paliers payants n'ont de valeur qu'avec des réservations. Les tarifs ne seront activés qu'une fois le premier flux établi, comme aujourd'hui.
6. **Juridique** :
   - faire relire par un juriste les CGU, l'article 5 bis et les textes standard des Documents pro ;
   - faire valider factures et avoirs par l'expert-comptable ;
   - vérifier la déclaration CNDP (loi 09-08), indispensable au Maroc pour traiter des pièces d'identité.
