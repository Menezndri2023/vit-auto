# Contrôle VIT AUTO — commissions, preuves de service, anti-contournement

Mis en place le 29/11/2026 sur décision de l'exploitant. VIT AUTO n'encaisse rien pour le compte des
partenaires : la commission naît d'une **trace** du service rendu. Ce document décrit le dispositif et
liste les clauses à faire **valider par un juriste**.

## 1. Le dispositif

| # | Mesure | Où | Effet |
|---|---|---|---|
| 1 | Clôture forcée | `services/controle/controleCommercial.js` (`traiterClotures`, toutes les heures) | 24 h après la fin prévue (location, mission chauffeur, séance), demande de clôture au partenaire et question au client « le service a-t-il eu lieu ? ». Client « oui » + partenaire muet 72 h → clôture sur le montant réservé, commission inscrite au registre, administrateurs alertés. Client « non » → alerte, jamais de clôture automatique. |
| 2 | Validation automatique | même service | Montant déclaré par le partenaire, client muet 72 h et sans contestation → validé d'office. |
| 3 | Messagerie | `services/controle/filtreCoordonnees.js`, `chatController.sendMessage` | Avant confirmation (et après annulation) : téléphones, e-mails, liens WhatsApp/Telegram masqués, compteur par réservation. Libre après confirmation. |
| 4 | Attribution des clients | modèle `AttributionClient`, `createBooking` | Chaque demande rattache le client au partenaire pour 12 mois (prolongés à chaque demande). |
| 5 | Code de remise | `GET/POST /api/bookings/:id/code-remise` | Code à 6 chiffres affiché au client, saisi par le partenaire à la prise en charge (5 essais) : preuve datée. |
| 6 | Impayés | `clauseHorsImpayes` (vitrines), `suspendre` (`POST /api/controle/partenaires/:id/suspension`) | Facture en retard de plus de 15 jours → hors des vitrines. Suspension des nouvelles réservations : décision de l'administration seulement, partenaire notifié, annonces visibles. |
| 7 | Santé commerciale | `GET /api/controle/sante`, Administration › Direction | Par partenaire : non clôturés, en validation, clôtures par défaut, validations automatiques, annulations après échange, coordonnées masquées, clients attribués, factures en retard, remises prouvées ; classé par risque. |

## 2. Clauses à valider par un juriste

Publiées dans les conditions partenaires (article 5 bis, `src/pages/ConditionsPartenaires.jsx`) :

1. Clôture sur le montant réservé quand le client confirme et que le partenaire ne déclare rien sous 72 h.
2. Validation réputée acquise du montant déclaré, sans réponse du client sous 72 h (à reporter aussi dans
   les CGU côté client).
3. Rattachement du client 12 mois et commission due sur une transaction hors plateforme établie.
4. Masquage des coordonnées avant confirmation.
5. Retrait des sélections après 15 jours de retard ; suspension des nouvelles réservations après
   information du partenaire.

Points d'attention pour le juriste : opposabilité aux partenaires inscrits avant le 29/11 (information
préalable), preuve d'une transaction hors plateforme, proportionnalité de la suspension, mention côté
client de la validation automatique (CGU).

## 3. Ce qui reste hors d'atteinte

- Un client et un partenaire qui se rencontrent sans jamais repasser par VIT AUTO : seule la clause
  d'attribution, avec une preuve, permet de réclamer la commission.
- Un montant sous-déclaré que le client valide : la validation du client reste la référence.
- Option non retenue à ce jour : crédit de commission prépayé par le partenaire.
