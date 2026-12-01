# Sauvegarde et restauration de la base VIT AUTO

Mis en place le 1er décembre 2026. La base de production est sur MongoDB Atlas (cluster `vit-auto`, palier Flex) et s'appelle **`test`**, le nom par défaut, jamais changé. La base `vit-auto` qui existe à côté est vide et ne sert pas.

## Les deux filets

| | Instantanés Atlas | Copie de nuit (ce dépôt) |
|---|---|---|
| Où | Chez Atlas, avec le cluster | Backblaze B2, hors d'Atlas |
| Quand | Tous les jours, automatiquement | Toutes les nuits à 03:30 (heure du Maroc) |
| Contre quoi | Erreur, suppression, mauvaise migration | Les mêmes, plus la perte du compte Atlas ou du cluster |
| Restauration testée | Non, par nous | **Oui, chaque nuit**, collection par collection |
| Conservation | Selon le palier Flex | 30 jours (règle du compartiment B2) |

Après une erreur récente, le premier filet est le plus rapide. Le second sert quand Atlas lui-même est en cause.

La réplication d'Atlas (trois serveurs) protège d'une panne de serveur, pas d'une erreur : une suppression est répliquée aussitôt sur les trois.

## Mise en place (une seule fois)

### 1. Un utilisateur Atlas en lecture seule pour les sauvegardes

Atlas › **Database Access** › **Add New Database User**.

- Méthode : mot de passe. Nom : `sauvegarde`. Générez un mot de passe long.
- Rôle : **Only read any database**.
- Notez l'adresse de connexion : `mongodb+srv://sauvegarde:<mot de passe>@vit-auto.obhin09.mongodb.net/test`. Le `/test` final désigne la base à sauvegarder.

Ainsi, même si ce secret fuyait, il ne permettrait ni de modifier ni d'effacer la base.

Atlas › **Network Access** doit accepter les serveurs de GitHub, dont les adresses changent. Si `0.0.0.0/0` y figure déjà (c'est le cas quand Render s'y connecte sans adresse fixe), il n'y a rien à faire.

### 2. Backblaze B2

1. Créez un compte sur backblaze.com (B2 Cloud Storage). Il est gratuit jusqu'à 10 Go, sans carte bancaire.
2. **Buckets** › **Create a Bucket** : nom unique, par exemple `vit-auto-sauvegardes-<quelque chose>`, en **Private**. Activez le chiffrement côté serveur (SSE-B2).
3. Dans le compartiment, **Lifecycle Settings** › **Use custom lifecycle rules** :
   - *File path* : `vit-auto/`
   - *Days till hide* : `30`
   - *Days till delete* : `1`

   Les copies de plus de 30 jours s'effacent ainsi d'elles-mêmes.
4. Notez l'**Endpoint** affiché sur le compartiment, par exemple `s3.eu-central-003.backblazeb2.com`.
5. **Application Keys** › **Add a New Application Key** :
   - accès limité à ce seul compartiment ;
   - *Type of Access* : **Write Only**.

   Notez le `keyID` et l'`applicationKey`. Cette dernière ne s'affiche qu'une fois. Une clé en écriture seule ne peut ni lire ni effacer les copies : si elle fuyait, les sauvegardes resteraient intactes et illisibles.

### 3. La phrase de chiffrement

Choisissez une phrase d'au moins 20 caractères, par exemple cinq ou six mots sans rapport entre eux. **Sans elle, aucune copie ne peut être relue, par personne.**

### 4. Les secrets dans GitHub

Sur GitHub, dans le dépôt : **Settings** › **Secrets and variables** › **Actions** › **New repository secret**. Créez ces six secrets :

| Nom | Valeur |
|---|---|
| `MONGO_URI_SAUVEGARDE` | l'adresse de l'utilisateur `sauvegarde` (étape 1) |
| `PHRASE_SAUVEGARDE` | la phrase (étape 3) |
| `B2_KEY_ID` | le `keyID` (étape 2) |
| `B2_APPLICATION_KEY` | l'`applicationKey` (étape 2) |
| `B2_BUCKET` | le nom du compartiment |
| `B2_ENDPOINT` | `https://` suivi de l'endpoint, par exemple `https://s3.eu-central-003.backblazeb2.com` |

### 5. Premier passage

GitHub › **Actions** › **Sauvegarde de la base** › **Run workflow**. Le passage dure environ 2 minutes. Les quatre étapes doivent être vertes, puis le fichier doit apparaître dans le compartiment B2, dossier `vit-auto/`.

## À conserver hors ligne, ensemble

Sur papier ou dans un gestionnaire de mots de passe, **pas sur le serveur** :

- la phrase de chiffrement ;
- la valeur de `FIELD_ENCRYPTION_KEY` (variables Render). Les pièces d'identité et les coordonnées bancaires sont chiffrées dans la base avec cette clé. Une base restaurée sans elle a ces champs illisibles ;
- les identifiants Atlas et Backblaze du compte propriétaire.

## Restaurer

**Règle : on restaure toujours dans une base NEUVE, jamais par-dessus `test`.** On vérifie, puis on bascule. Les scripts refusent d'écrire sur une base qui existe déjà.

### A. Depuis un instantané Atlas (le plus rapide)

Atlas › cluster `vit-auto` › **Backup** › choisir l'instantané › **Restore** ou **Download**.

Atlas restaure un cluster entier. S'il propose de restaurer **sur le cluster actuel**, la base actuelle est remplacée. Préférez le téléchargement, ou un cluster temporaire, et récupérez ensuite seulement ce qui manque.

### B. Depuis la copie de nuit (B2)

Sur un ordinateur avec Node.js, ce dépôt et les MongoDB Database Tools (`mongorestore`) :

1. Connecté à Backblaze, ouvrez le compartiment, dossier `vit-auto/`. Téléchargez **les deux fichiers** du jour voulu : `vit-auto-<date>.archive.gz.enc` et `vit-auto-<date>.manifeste.json`. Placez-les dans le même dossier.
2. Lancez la restauration dans une base neuve :

   ```bash
   cd server && npm ci && cd ..
   PHRASE_SAUVEGARDE='la phrase' scripts/sauvegarde/restaurer.sh \
     ~/Téléchargements/vit-auto-<date>.archive.gz.enc \
     'mongodb+srv://<utilisateur admin>:<mot de passe>@vit-auto.obhin09.mongodb.net' \
     vit_auto_restauree_<AAAAMMJJ>
   ```

   Le script vérifie l'empreinte du fichier, le déchiffre, le restaure, puis compare chaque collection au manifeste. Il n'annonce le succès que si tout concorde.

   Il faut ici un utilisateur Atlas **qui peut écrire**, pas l'utilisateur `sauvegarde`.

### Basculer la production sur la base restaurée

1. Render › service de l'API › **Environment** › `MONGO_URI` : remplacez seulement le nom de base en fin d'adresse (`/test`) par `/vit_auto_restauree_<AAAAMMJJ>`. Enregistrez. Render redémarre l'API.
2. Vérifiez le site : connexion, catalogue, une réservation récente.
3. Gardez l'ancienne base `test` intacte quelques semaines. C'est la trace de ce qui s'est passé.

Pour la sauvegarde de nuit, mettez à jour le nom de base à la fin de `MONGO_URI_SAUVEGARDE` dans GitHub.

## Surveillance

- Un passage en échec envoie un e-mail de GitHub au propriétaire du dépôt.
- GitHub met en pause les tâches planifiées d'un dépôt **sans aucun commit depuis 60 jours**. Il prévient par e-mail. Si cela arrive, rouvrez Actions › Sauvegarde de la base › **Enable workflow**.
- Une fois par trimestre, faites une restauration B réelle dans une base neuve, puis supprimez cette base de test. C'est la seule façon de vérifier aussi la procédure humaine : accès, phrase, outils.

## Côté technique

- `scripts/sauvegarde/sauvegarder.sh` : export, manifeste, chiffrement (AES-256-CBC, clé PBKDF2-SHA256 à 600 000 itérations), garde contre l'export vide.
- `scripts/sauvegarde/verifierRestauration.sh` : restauration d'essai sur un serveur jetable (refuse Atlas).
- `scripts/sauvegarde/restaurer.sh` : restauration réelle dans une base neuve et vide (refuse `test` et toute base existante).
- `scripts/sauvegarde/comparerRestauration.mjs` : comparaison au manifeste. Sur GitHub, seuls des totaux sont affichés, parce que les journaux d'un dépôt public sont publics.
- `.github/workflows/sauvegarde-base.yml` : la tâche de nuit.
- Essayé le 1er décembre 2026 sur des données fictives. Parcours complet réussi, et les huit garde-fous bloquent : base `test`, base existante, mauvaise phrase, fichier altéré, document manquant, export vide, essai pointé sur Atlas, phrase trop courte.
