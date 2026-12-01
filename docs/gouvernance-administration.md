# Gouvernance de l'administration VIT AUTO

Décidée par l'exploitant le 30 novembre 2026. Ce guide dit qui fait quoi dans l'administration, et selon quelles règles.

## Les 6 postes

Chaque administrateur occupe **un poste**. Le poste fixe les onglets qu'il voit et les actions qu'il peut faire. Le serveur refuse tout le reste, même si quelqu'un tape l'adresse d'un onglet à la main.

| Poste | Ce qu'il gère |
|---|---|
| **Direction** | Tout. C'est le seul poste qui nomme, change, suspend ou retire un administrateur. Il valide les actions sensibles et consulte le journal d'audit. |
| **Opérations & conformité** | Réservations et litiges, annonces (véhicules, chauffeurs, loisirs, pièces), partenaires (inscription, vérification, certification), KYC, comptes, avis et signalements. |
| **Support client** | Conversations, WhatsApp, tickets d'assistance, notifications, avis et signalements. |
| **Finance** | Factures, commissions, reversements, paiements, remboursements, taux de change, configuration métier. |
| **Import / Export** | Exportateurs, annonces export, dossiers d'importation, transitaires, logistique. |
| **Lecture seule** | Consulte la finance, les réservations, le catalogue et l'import/export, sans rien modifier. Ne voit ni les pièces d'identité, ni les conversations, ni les comptes. Pensé pour l'expert-comptable ou un associé. |

Le poste se choisit dans **Administration › Système › Rôles et permissions**. Le « réglage avancé » permet de cocher des domaines un par un ; le compte s'affiche alors « Personnalisé ».

## Règles de délégation

1. **Seule la Direction** nomme, change, suspend ou retire un administrateur.
2. **Deux comptes Direction au minimum**, trois au maximum. Le second est le compte de secours : si le premier est perdu, la plateforme reste pilotable. Aujourd'hui, le compte de secours est celui de VIT GLOBAL.
3. **Un compte par personne**, jamais partagé. Le journal d'audit n'a de valeur que comme ça.
4. **Double authentification** pour tout administrateur (Profil › Sécurité). Elle est **recommandée sans date imposée** tant que les postes ne sont pas pourvus (décision du 1er décembre 2026). Pour la rendre obligatoire, posez sur le serveur (Render) la variable `ADMIN_2FA_DES` avec la date choisie, par exemple `2027-03-01`. À partir de cette date, un compte sans double authentification n'a plus accès à l'administration tant qu'il ne l'a pas activée. Conservez les codes de secours hors du téléphone.
5. **Double validation** : quatre actions ne s'exécutent qu'après l'accord d'un **autre** administrateur Direction.
   - Modifier la grille de commissions (ou celle des partenaires fondateurs).
   - Marquer payé un reversement de plus de 10 000 MAD (équivalent dans la devise du reversement).
   - Supprimer un compte.
   - Nommer un administrateur Direction.

   L'action est mise en attente et les administrateurs sont prévenus. Elle se décide dans l'onglet **Validations**. Personne ne valide sa propre demande, et une demande expire après 72 h. S'il n'existe aucun autre compte Direction actif, l'action s'exécute directement ; le journal d'audit le note.
6. **Inactivité.** Un administrateur délégué (tout poste sauf Direction) qui n'utilise pas son accès pendant 90 jours est **suspendu**, jamais supprimé ; ses sessions sont coupées. Un compte Direction n'est jamais suspendu automatiquement : au-delà de 60 jours sans activité, un rappel est envoyé pour vérifier qu'il reste utilisable.
7. **Départ d'une personne.** Bloquez son compte le jour même (Comptes › Bloquer). Toutes ses sessions sont refusées immédiatement.

## Nommer un administrateur

1. La personne crée un compte ordinaire sur vit-auto.com, avec une adresse e-mail qui reçoit vraiment le courrier, puis confirme son e-mail.
2. Un administrateur Direction ouvre **Comptes**, trouve le compte et change son rôle en « admin ». Un compte promu commence au poste **Direction** (accès complet). Si un autre compte Direction existe, la nomination attend sa validation.
3. Dans **Rôles et permissions**, choisissez son vrai poste (par exemple Support client).
4. La personne active la double authentification avant le premier usage.

## En cas d'urgence

- **Compte Direction perdu** (téléphone perdu, plus de codes de secours) : connectez-vous avec le second compte Direction et bloquez le compte perdu.
- **Coupe-circuit technique** : la variable `ADMIN_2FA=off` sur le serveur (Render) suspend l'obligation de double authentification. Elle est réservée au cas où plus aucun compte Direction ne peut se connecter. Retirez-la dès que l'accès est rétabli.

## Côté technique

- Postes et règles : `server/constants/adminScopes.js` (`ADMIN_POSTES`, `agitEnAdmin`, `LECTURE_SEULE_DOMAINES`, obligation 2FA).
- Contrôle d'accès des routes : `server/middleware/auth.js`. Dans les contrôleurs partagés, `agitEnAdmin(req, domaine)` remplace l'ancien test « est admin ».
- Double validation : `server/services/doubleValidation.js` et `server/routes/validations.js`.
- Inactivité : `server/services/gouvernanceAdmin.js`.
- Tests : `server/tests/gouvernanceAdmin.test.js`.
