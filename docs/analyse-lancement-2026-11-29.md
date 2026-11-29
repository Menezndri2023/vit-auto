# VIT AUTO — analyse complète avant lancement (29/11/2026)

Pour l'exploitant. État lu dans le code en production (`31c11a1`), les tests, et des captures de
vit-auto.com prises le 29/11 (ordinateur et mobile, vue Maroc et vue Sénégal).

## 1. Verdict

**Commercialisable : oui, au Maroc, sous la forme actuelle — une plateforme de mise en relation où le
client paie directement le partenaire.** Les parcours clés fonctionnent de bout en bout et sont vérifiés
automatiquement avant chaque mise en production : location, chauffeur, loisirs, pièces, demande d'essai,
import/export en règlement direct, logistique, espace partenaire, compte client, règlement des sommes
dues à VIT GLOBAL par virement. Aucune faille connue dans les dépendances.

**Lancement officiel (campagne, presse, communication large) : pas encore.** Il manque des éléments qui ne
sont pas du code, et deux points qui exposent la marque :

| Bloquant | Pourquoi | Qui |
|---|---|---|
| Contenu de démonstration visible | La « Sélection du moment » de l'accueil montre « VIT AUTO Côte d'Ivoire — Toyota Land Cruiser V8 2024 » avec la photo d'une Mercedes AMG : une annonce de test ou mal renseignée, vue par tous | Vous (retirer ou corriger depuis l'administration) |
| Application iPhone et abonnements | L'app iOS propose d'acheter un abonnement partenaire payé par virement. Apple exige son achat intégré pour un abonnement numérique vendu dans l'app (règle 3.1.1) : risque de rejet à la prochaine mise à jour, voire de retrait | Décision à prendre (voir §6), puis moi |
| Avis à 0 | Aucun avis publié : la confiance repose sur le seul discours | Vous : faire laisser des avis aux premiers clients réels |
| Juriste | CGU, CGV, conditions partenaires et politique de confidentialité n'ont pas été relues par un juriste depuis les changements de paiement | Vous |
| Facture fiscale (TVA) | Réponses de l'expert-comptable attendues (`finance-audit-conformite.md` §4 bis) | Vous, puis moi |
| Sauvegardes et équipe | Aucune sauvegarde de base visible depuis le code ; un seul compte administrateur ; adresse d'alerte administrateur vide (audit du 27/11) | Vous (MongoDB Atlas, 2ᵉ administrateur) |

Non bloquants mais à suivre : Google Play (compte et test fermé de 14 jours), paiement en ligne des
revenus propres (prestataire), parcours d'achat des publicités.

## 2. Affichage des contenus : le Maroc d'abord (fait le 29/11)

Règle demandée : « National (Maroc) avant tout, et affichage international pour les autres pays qui
consultent et qui n'ont pas encore de contenu ». Ce qui change :

| Visiteur | Avant | Maintenant |
|---|---|---|
| Au Maroc | Offres du Maroc | Inchangé |
| En France (partenaires présents) | Offres de France | Inchangé |
| Pays sans partenaire (Sénégal, Côte d'Ivoire…) | Catalogue vide : « Aucune annonce dans votre pays… VIT AUTO couvre 28 pays » | **Vue internationale automatique, le Maroc en tête**, avec le bandeau « Pas encore de partenaire en Sénégal : voici les offres de tous les pays, le Maroc en tête » et le lien « Devenir partenaire » |
| Position introuvable | International | **Maroc** (ou le pays du profil) |
| Vue internationale | Les plus récentes d'abord | **Les offres du Maroc d'abord**, puis les autres |

Le visiteur garde le sélecteur de pays pour changer. Les pays « couverts » sont calculés par le serveur
(au moins une offre locale publiée : véhicule, chauffeur, activité ou pièce) : dès qu'un partenaire publie
au Sénégal, les Sénégalais voient leurs offres locales, sans intervention.

Corrigé au passage : le texte « VIT AUTO couvre 28 pays » (interdit, chiffre faux) et une phrase dupliquée
de la page Tarifs (« Accès anticipé Outils pro offerts… Outils pro offerts »).

## 3. Parcours

Décrits en détail dans `docs/parcours-reservation-paiement.md`. Les anomalies trouvées le 29/11 (paiement
affiché sur l'essai et le leasing, « Acheter à l'import » sans issue, bouton « Payer cette prime »,
PDF refusés, « net à percevoir ») sont corrigées et en production.

## 4. Revue des écrans (captures du 29/11)

Ce qui est bien : identité forte (bleu nuit, orange), accueil clair « La plateforme automobile du
Maroc », barre de navigation mobile en bas, catalogue lisible avec badges Location/Disponible, prix et
ville sur chaque carte, états vides expliqués.

À améliorer, par ordre d'effet sur l'utilisateur :

1. **Icône sans libellé dans le menu principal (⛵).** Sur ordinateur, le 4ᵉ lien n'avait qu'une icône de
   bateau : on ne devinait pas « Loisirs ». **Fait le 29/11** : le mot s'affiche dès 1 200 px de large.
2. **Prix en dollars pour un visiteur dont le pays n'est pas encore détecté.** La devise par défaut est
   l'USD (décision du 24/07). Pour une plateforme « Maroc d'abord », le dirham serait plus cohérent par
   défaut — à décider, car cela touche un choix antérieur.
3. **Émojis mêlés aux icônes** (🔑 💰 🧑‍✈️ 🎈 dans les onglets du catalogue, 🚗 dans les filtres, 📍 ⚙️ sur
   mobile) : rendu différent selon le téléphone, aspect moins professionnel. Un seul jeu d'icônes
   (celui déjà utilisé : Lucide) partout.
4. **Catalogue mobile : quatre commandes avant la première annonce** (pays, « Détecter », « Près de moi »,
   « Filtres », tri). Regrouper « Détecter » et « Près de moi » en un seul bouton, et pays + tri dans le
   panneau Filtres : les annonces remontent d'un écran.
5. **Accueil mobile : la photo et le titre se disputent le premier écran**, et les onglets de recherche
   (Louer, Acheter, Chauffeur, Import/Export, Loisirs) sont coupés à droite. Titre d'abord, photo
   ensuite, onglets défilants signalés.
6. **Promesses visibles à garder alignées** : « Paiement sécurisé » reste affiché (votre choix
   explicite) alors que le client paie le partenaire directement ; « Livraison GPS » et « contrat digital »
   sont à confirmer pour tous les partenaires, sinon à formuler « selon le partenaire ».
7. **Contenu des annonces** : photos ne correspondant pas au modèle, annonces de démonstration
   (voir §1). C'est le premier facteur de confiance, avant le design.

## 5. Design : améliorer sans tout casser

Oui, le design peut encore progresser, et je recommande une **évolution**, pas une refonte : la base
(couleurs, typographie Poppins, cartes, navigation mobile) est saine, et une refonte complète ferait
reprendre l'ensemble des écrans, des tests et des captures des stores.

Proposition en trois étapes, chacune livrable seule :

1. **Socle visuel unique** : couleurs, rayons, ombres et espacements en variables communes (beaucoup de
   styles sont aujourd'hui écrits dans les composants) ; un seul jeu d'icônes ; boutons et badges
   identiques partout.
2. **Écrans les plus vus** : accueil, catalogue, fiche véhicule, réservation — hiérarchie plus nette,
   moins de commandes visibles à la fois, prix en dirham bien lisible, photos homogènes (même cadrage).
3. **Espace partenaire et administration** : tableaux de bord allégés (l'espace partenaire compte de
   nombreux onglets), actions principales en tête.

Avant de toucher au code, je peux produire une **maquette de la nouvelle direction** (accueil et
catalogue, mobile et ordinateur) pour que vous la validiez.

## 6. Décisions qui vous reviennent

1. **App iPhone** : retirer de l'application iOS l'achat d'abonnement et de mise en avant (affichage
   « à gérer sur vit-auto.com », sans lien d'achat), ou passer par l'achat intégré d'Apple (commission
   Apple de 15 à 30 %). Recommandé : retirer de l'app, garder sur le site.
2. **Devise par défaut** avant détection : dirham (Maroc d'abord) ou dollar (décision du 24/07).
3. **Maquette de design** : la faire maintenant ou après le lancement.

## 7. Ce qu'il vous reste à faire

- Retirer ou corriger les annonces de démonstration et les photos qui ne correspondent pas.
- Faire relire CGU, CGV, conditions partenaires et confidentialité par un juriste.
- Obtenir les réponses de l'expert-comptable sur la TVA et la facturation.
- Activer les sauvegardes de la base (MongoDB Atlas), créer un 2ᵉ compte administrateur, renseigner
  l'adresse d'alerte administrateur.
- Décider des relances de factures (désactivées) et vérifier les coordonnées bancaires saisies.
- Google Play : compte Play Console et test fermé (12 testeurs, 14 jours).
- Recruter les premiers avis clients réels.
- Choisir un prestataire de paiement (pour les revenus propres seulement) quand vous voudrez le paiement
  par carte des abonnements.

## 8. Fait le 29/11, après votre accord (« d'accord pour tout »)

- **Apps iOS et Android** : plus aucun achat d'abonnement ni de mise en avant payante dans l'application
  (`src/utils/achatsNumeriques.js`) ; la page Tarifs l'indique, le tableau de bord ne propose plus que la
  mise en avant **incluse** dans le plan (gratuite). Le site, lui, est inchangé.
- **Devise par défaut : dirham** tant que le pays du visiteur n'est pas détecté (remplace l'USD du 24/07).
- **Accueil mobile** : titre, boutons et recherche avant la photo.
- **Catalogue** : onglets avec les icônes du site (plus d'émojis), filtres de type en texte seul, bouton
  « Détecter » retiré (le pays est réglé automatiquement ; restent le sélecteur et « Près de moi »).
- **Promesse de l'accueil** : « Livraison à votre adresse selon le partenaire, reçu numérique, paiement
  sécurisé » au lieu de « Livraison GPS, contrat digital ».
- **Maquette de la nouvelle direction visuelle** : publiée à part pour validation, avant tout changement
  de code (étapes 1 à 3 du §5).

Restent pour une prochaine passe de design : les émojis des filtres latéraux (💰 ✨ ⛽ ⚙️) et des
pages Services/Import, à traiter avec le socle visuel commun.

## 9. Fait le 29/11 (3ᵉ passe : démonstrations, livraison, disponibilité, maquette)

- **Annonces de démonstration** (`server/services/demo/`) : une par service (location, vente, chauffeur,
  activité, pièce) et par pays actif sans annonce réelle, publiées par « VIT AUTO — Démonstration »
  avec une illustration neutre (`public/demo/`). Badge « Démonstration », jamais réservables (409
  `ANNONCE_DEMONSTRATION`), jamais comptées ni en vitrine ni dans le plan du site ; masquées dès
  qu'une annonce réelle répond à la même recherche, supprimées chaque jour pour un pays/service qui a
  désormais des annonces réelles. Les annonces du compte de vérification Apple sont marquées
  démonstration. Les trois fausses diapositives écrites en dur sur l'accueil (« Toyota Land Cruiser
  — VIT AUTO Côte d'Ivoire ») sont supprimées.
- **Disponibilité des véhicules** : recalculée toutes les heures selon les dates de location (avant :
  seulement quand une réservation changeait d'état). Règle unique, pause manuelle respectée, véhicule
  vendu jamais remis en ligne.
- **Livraison** (location livrée, pièce) : suivi en direct — étapes identiques client/partenaire,
  partage de la position du livreur pendant le trajet, carte, distance, arrivée estimée, itinéraire
  Google Maps/Waze ; position effacée à la remise. Le statut de livraison suit désormais toujours la
  réservation (« En route » depuis le tableau de bord le laissait « confirmée »).
- **Importation** : suivi résumé en 5 phases, avancement de la traversée, liens de suivi du navire et
  du conteneur.
- **Maquette appliquée** : titre et texte de l'accueil, sélection du moment en carte blanche lisible,
  catalogue mobile en cartes horizontales, nombre d'annonces avec le pays.
