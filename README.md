# AutoCM — Studio YouTube autonome, 100 % cloud et gratuit

**AutoCM** est un SaaS qui crée et publie automatiquement des vidéos YouTube de bout en bout, sans aucune machine locale :

1. **Gemini 3.5 Flash-Lite** (repli 3.1 Flash-Lite) rédige le titre, la description, les tags, le script de voix off et les requêtes de clips.
2. **GitHub Actions** télécharge des clips libres de droits sur **Pixabay**, génère la voix off (**edge-tts**, repli **gTTS**), incruste les sous-titres et monte une vidéo **MP4 H.264 + AAC** avec **FFmpeg**.
3. Le workflow obtient un **access token YouTube frais** auprès d'AutoCM puis publie la vidéo via **YouTube Data API v3**.
4. **Turso** (libSQL) stocke comptes, agents, tâches, journaux d'activité et **tokens YouTube chiffrés en AES-256-GCM**.
5. **cron Vercel intégré** (quotidien à 09:00 heure du Bénin) ou un cron externe comme **cron-job.org** appelle `GET`/`POST /api/cron` pour lancer les générations.

L'interface est en français, responsive, thème clair/sombre, avec quatre espaces : **Tableau de bord**, **Calendrier & file d'attente**, **Mes comptes** et **Réglages de l'agent**.

---

## Sommaire

- [Fonctionnement](#fonctionnement)
- [Prérequis](#prérequis)
- [Démarrage local](#démarrage-local)
- [Mise en production pas à pas](#mise-en-production-pas-à-pas)
  - [1. Base de données Turso](#1-base-de-données-turso)
  - [2. Secrets AUTH_SECRET et CRON_SECRET](#2-secrets-auth_secret-et-cron_secret)
  - [3. Clé Gemini (gratuite)](#3-clé-gemini-gratuite)
  - [4. Clé Pixabay (gratuite)](#4-clé-pixabay-gratuite)
  - [5. Google Cloud : OAuth et YouTube Data API v3](#5-google-cloud--oauth-et-youtube-data-api-v3)
  - [6. Dépôt GitHub, workflow et secrets Actions](#6-dépôt-github-workflow-et-secrets-actions)
  - [7. Déploiement Vercel](#7-déploiement-vercel)
  - [8. Planification](#8-planification)
- [Variables d'environnement](#variables-denvironnement)
- [Fonctionnement détaillé](#fonctionnement-détaillé)
- [Routes API](#routes-api)
- [Sécurité](#sécurité)
- [Limites gratuites et contraintes YouTube](#limites-gratuites-et-contraintes-youtube)
- [Dépannage](#dépannage)
- [Structure du projet](#structure-du-projet)
- [Scripts npm](#scripts-npm)

---

## Fonctionnement

```
┌──────────────────────────── Vercel (Next.js App Router) ────────────────────────────┐
│  UI (dashboard, file, comptes, réglages)                                             │
│  POST /api/generate ──► vérifie agent actif + YouTube connecté + quota du jour      │
│                          ──► Gemini 3.5 Flash-Lite (JSON strict)                     │
│                          ──► tâche Turso « awaiting_approval » (mode validation)     │
│                              ou « queued » + workflow_dispatch GitHub (mode auto)    │
│  GET/POST /api/cron ──► traite tous les agents actifs (1 génération max / compte)    │
│  GET  /api/automation/youtube?jobId=…        (Bearer CRON_SECRET) → contenu de tâche │
│  GET  /api/automation/youtube/token?jobId=…  (Bearer CRON_SECRET) → access token frais│
│  POST /api/automation/youtube/callback       (Bearer CRON_SECRET) → generating/published/failed│
└──────────────────────────────────────────────────────────────────────────────────────┘
                 │ workflow_dispatch (jobId uniquement)
                 ▼
┌──────────────────────── GitHub Actions (ubuntu-latest) ────────────────────────────┐
│ scripts/youtube_pipeline.py                                                           │
│  1. GET tâche AutoCM → callback « generating »                                        │
│  2. Pixabay (requêtes anglaises, clips film, fallback) → clips MP4                    │
│  3. edge-tts (voix neuronale) → repli gTTS → MP3 → ffprobe (durée)                    │
│  4. FFmpeg : segments 5 s normalisés (1080×1920 ou 1920×1080), concat, sous-titres    │
│     SRT incrustés (repli sans sous-titres), audio AAC, H.264, faststart               │
│  5. GET token YouTube frais → upload résumable YouTube Data API v3 (partie par 8 Mio)│
│  6. callback « published » (youtubeVideoId) ou « failed » (message d'erreur)          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### Modes de publication

| Mode | Comportement |
| --- | --- |
| **Validation avant publication** (`approval`, par défaut) | La génération crée une tâche au statut `awaiting_approval`. Aucun workflow n'est déclenché. Dans **Calendrier & file d'attente**, vous lisez le script puis **Validez et publier** (statut `queued` → workflow GitHub) ou **Refusez** (statut `rejected`, le quota est libéré). |
| **Publication automatique** (`auto`) | La tâche passe directement en `queued` et le workflow GitHub est déclenché immédiatement (génération manuelle ou cron). |

### Statuts d'une tâche

`awaiting_approval` → `queued` → `generating` → `published`
Chemins alternatifs : `failed` (relançable avec **Relancer le rendu**) ou `rejected` (script refusé, quota remboursé).

### Quota du jour

- Compté en tâches créées dans la journée locale **Africa/Porto-Novo (UTC+1, sans changement d'heure)**, hors statuts `failed` et `rejected` (les échecs et refus sont donc remboursés).
- Plafonné par **vidéos / jour** (1 à 10) dans les réglages de l'agent.
- Réinitialisation à **minuit UTC+1**.
- Un garde-fou après insertion annule la tâche en cas de dépassement concurrent.

### File d'attente et créneaux

- Les « créneaux planifiés » affichés sont calculés à partir des **heures préférées** de l'agent (de 1 à 6, au format `HH:MM`, heure du Bénin). Il n'existe pas de statut `scheduled` en base : c'est le cron Vercel (ou cron-job.org) qui appelle `/api/cron`.
- **Un appel `/api/cron` traite tous les agents actifs** et crée au maximum **une vidéo par compte**. Les comptes en pause, sans YouTube, nécessitant une reconnexion ou ayant atteint leur quota sont retournés en `skipped`. Si tous les essais échouent réellement, la route répond **502** (pratique pour recevoir une alerte cron-job.org) ; sinon **200** avec le résumé JSON (`totalTargets`, `generated`, `awaitingApproval`, `skipped`, `failed`, `results`).
- Paramètre optionnel : `?userId=<id>` (ou `{"userId":"<id>"}` en POST JSON) pour cibler un seul compte.

---

## Prérequis

- **Node.js ≥ 20.9** (testé avec Node 26 et npm 11).
- **Python ≥ 3.10** uniquement pour tester localement le script de rendu (le workflow GitHub utilise Python 3.12 + FFmpeg installés automatiquement).
- Comptes gratuits : [Turso](https://turso.tech), [Vercel](https://vercel.com), [GitHub](https://github.com), [Google AI Studio](https://aistudio.google.com), [Pixabay](https://pixabay.com), [Google Cloud Console](https://console.cloud.google.com), [cron-job.org](https://cron-job.org).

---

## Démarrage local

```bash
npm install
cp .env.example .env.local
```

Renseignez au minimum dans `.env.local` :

```env
NEXT_PUBLIC_APP_URL="http://localhost:3000"
AUTH_SECRET="<openssl rand -base64 48>"
TURSO_DATABASE_URL="file:local.db"
GEMINI_API_KEY="..."
```

Puis lancez :

```bash
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000), créez un compte : la base locale `local.db` et les tables sont créées automatiquement au premier accès (le fichier est ignoré par git). Sans `TURSO_AUTH_TOKEN`, `file:local.db` fonctionne directement.

> En local, la connexion YouTube exige que l'URI `http://localhost:3000/api/auth/social/youtube/callback` soit ajoutée dans Google Cloud Console, et que `NEXT_PUBLIC_APP_URL=http://localhost:3000` soit défini. Sans identifiants Google, vous pouvez tout de même tester l'inscription, la connexion, les réglages, la file et les erreurs de génération.

Pour tester le pipeline Python seul (nécessite `ffmpeg`/`ffprobe` dans le `PATH`) :

```bash
python -m pip install -r scripts/requirements.txt
python -m py_compile scripts/youtube_pipeline.py
```

---

## Mise en production pas à pas

### 1. Base de données Turso

```bash
# Installation de la CLI (une seule fois) : https://docs.turso.tech/cli
turso auth signup
turso db create autocm
turso db show autocm --url        # → libsql://autocm-<compte>.turso.io
turso db tokens create autocm     # → jeton d'authentification (à conserver)
```

- `TURSO_DATABASE_URL` = l'URL `libsql://…`
- `TURSO_AUTH_TOKEN` = le jeton

Aucune migration manuelle n'est nécessaire : AutoCM crée les tables (`users`, `agents`, `youtube_accounts`, `jobs`, `activity_logs`, `schema_migrations`) et les index automatiquement au premier démarrage.

### 2. Secrets AUTH_SECRET et CRON_SECRET

```bash
openssl rand -base64 48   # → AUTH_SECRET (signature des sessions + chiffrement AES-256-GCM des tokens)
openssl rand -hex 32      # → CRON_SECRET (protège /api/cron et /api/automation/*)
```

- `AUTH_SECRET` doit contenir **au moins 32 caractères**. Le changer invalide les sessions et rend les tokens YouTube existants indéchiffrables : il faut alors reconnecter la chaîne.
- `CRON_SECRET` doit contenir **au moins 16 caractères** et être rigoureusement identique dans Vercel, cron-job.org et les secrets GitHub Actions.

### 3. Clé Gemini (gratuite)

1. Ouvrez [Google AI Studio → API keys](https://aistudio.google.com/apikey).
2. Créez une clé API et copiez-la dans `GEMINI_API_KEY`.
3. Le modèle principal est `gemini-3.5-flash-lite` (recommandé par Google depuis le retrait de `gemini-2.5-flash` pour les nouvelles clés), avec repli automatique sur `gemini-3.1-flash-lite` en cas de surcharge (429/5xx) ou d'indisponibilité. Sortie JSON structurée (`responseSchema`), 2 tentatives par modèle, budget total 80 s.

### 4. Clé Pixabay (gratuite)

1. Créez un compte sur [pixabay.com](https://pixabay.com) puis ouvrez la [documentation API](https://pixabay.com/api/docs/).
2. Votre clé API apparaît dans la section « Parameters » de la documentation.
3. Renseignez-la **à deux endroits** :
   - `PIXABAY_API_KEY` dans Vercel (vérification dans l'état du système du tableau de bord) ;
   - le secret GitHub Actions `PIXABAY_API_KEY` (utilisé par le workflow).

### 5. Google Cloud : OAuth et YouTube Data API v3

1. Dans [Google Cloud Console](https://console.cloud.google.com), créez un projet (ou sélectionnez-en un).
2. **API et services → Bibliothèque** : activez **YouTube Data API v3**.
3. **API et services → Écran de consentement OAuth** :
   - Type d'utilisateur : **Externe**.
   - Renseignez le nom de l'application, l'e-mail de support et l'e-mail du développeur.
   - **Scopes** : ajoutez `https://www.googleapis.com/auth/youtube.upload` et `https://www.googleapis.com/auth/youtube.readonly` (AutoCM les demande automatiquement).
   - En mode **Test**, ajoutez votre adresse Google dans **Utilisateurs test**. Attention : en mode Test, Google expire les refresh tokens au bout de 7 jours (il faut reconnecter la chaîne chaque semaine) ; publiez l'application en mode **Production** pour des tokens durables.
4. **API et services → Identifiants → Créer des identifiants → ID client OAuth** :
   - Type d'application : **Application Web**.
   - **URI de redirection autorisés** : ajoutez l'URI **exacte** affichée dans **Mes comptes → Configuration OAuth Google** :
     ```
     https://<votre-domaine-vercel>/api/auth/social/youtube/callback
     ```
     (https, sans slash final, identique caractère pour caractère à `NEXT_PUBLIC_APP_URL + /api/auth/social/youtube/callback`).
5. Copiez l'**ID client** dans `GOOGLE_CLIENT_ID` et le **code secret du client** dans `GOOGLE_CLIENT_SECRET`.

> La chaîne doit déjà exister sur le compte Google choisi (sinon AutoCM affiche « Aucune chaîne YouTube n'est associée à ce compte Google »).

### 6. Dépôt GitHub, workflow et secrets Actions

Le rendu s'exécute dans **votre** dépôt GitHub, qui doit contenir le code et le workflow `.github/workflows/youtube-pipeline.yml`.

1. Créez un dépôt (public ou privé) et poussez le projet sur la branche **`main`** :

   ```bash
   git init
   git add .
   git commit -m "AutoCM — version initiale"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/autocm.git
   git push -u origin main
   ```

   > `workflow_dispatch` exige que le workflow soit présent sur la branche par défaut du dépôt (ou sur la branche référencée par `GITHUB_ACTIONS_REF`, `main` par défaut).

2. **Settings → Secrets and variables → Actions → New repository secret** : créez les trois secrets suivants :

   | Secret | Valeur |
   | --- | --- |
   | `APP_URL` | URL publique Vercel **sans slash final** (ex. `https://autocm.vercel.app`) |
   | `CRON_SECRET` | Le même secret que dans Vercel |
   | `PIXABAY_API_KEY` | Votre clé Pixabay |

3. **Créez un Personal Access Token (fine-grained)** : GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access : **Only select repositories** → votre dépôt AutoCM.
   - Permissions : **Actions : Read and write** (déclencher le workflow) et **Contents : Read**.
   - Copiez le token dans `GITHUB_ACTIONS_TOKEN`.

4. Renseignez `GITHUB_OWNER` (votre pseudo ou organisation) et `GITHUB_REPO` (nom du dépôt) côté Vercel.

Le workflow peut être testé à la main : onglet **Actions** → *AutoCM — YouTube Pipeline* → **Run workflow** → renseignez un `jobId` existant au statut `queued` (visible dans la file d'attente).

### 7. Déploiement Vercel

1. Importez le dépôt GitHub dans [Vercel](https://vercel.com/new) (framework détecté : Next.js).
2. Dans **Settings → Environment Variables**, ajoutez les 12 variables suivantes (Production et Preview si besoin) :

   `NEXT_PUBLIC_APP_URL`, `AUTH_SECRET`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`, `PIXABAY_API_KEY`, `CRON_SECRET`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_ACTIONS_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

   Optionnel : `GITHUB_ACTIONS_REF` (branche de déclenchement, `main` par défaut).

3. Déployez (`git push` ou bouton **Deploy**).
4. Mettez à jour `NEXT_PUBLIC_APP_URL` avec le domaine Vercel final (ex. `https://autocm.vercel.app`, sans slash final) puis **redéployez** pour que l'URI OAuth soit exacte. Ajoutez cette URI dans Google Cloud Console (étape 5).
5. Ouvrez le site, créez votre compte, allez dans **Mes comptes → Connecter ma chaîne YouTube** et autorisez l'accès.
6. Vérifiez le tableau de bord : l'encart **État du système** doit afficher **Tout est prêt** (12/12 variables obligatoires valides, aucune valeur n'est exposée).

> Les routes `/api/generate` et `/api/cron` déclarent `maxDuration = 120` secondes. Sur Vercel Hobby, activez **Fluid Compute** (par défaut sur les nouveaux projets) pour disposer de cette durée.

### 8. Planification

AutoCM est livré avec un **cron Vercel intégré** (`vercel.json`) qui appelle `GET /api/cron` **une fois par jour à 08:00 UTC**, soit **09:00 heure du Bénin**. Vercel ajoute automatiquement l'en-tête `Authorization: Bearer <CRON_SECRET>` dès que la variable `CRON_SECRET` existe dans le projet.

Pour des horaires personnalisés ou plusieurs passages par jour (plan Vercel Pro), vous pouvez ajouter des jobs sur [cron-job.org](https://cron-job.org) :

1. Créez un compte gratuit sur [cron-job.org](https://cron-job.org) → **Create cronjob**.
2. **URL** : `https://<votre-domaine-vercel>/api/cron`
3. **Méthode** : `GET` ou `POST` (les deux sont acceptées ; en POST, aucun corps n'est requis).
4. **En-tête personnalisé** :
   ```
   Authorization: Bearer <CRON_SECRET>
   ```
5. **Planning** : chaque jour aux heures souhaitées, dans le fuseau **Africa/Porto-Novo (UTC+1)** (cron-job.org gère les fuseaux horaires ; à défaut, UTC+1 correspond à UTC+1 toute l'année).
6. Répétez pour chaque créneau (ex. 09:00 et 18:00).

Rappels :

- Un seul job cron suffit pour **tous** vos comptes AutoCM : chaque appel traite tous les agents actifs, avec au plus une vidéo par compte.
- Si l'agent est en pause, sans chaîne YouTube, en reconnexion requise ou à quota atteint, l'appel renvoie `skipped` sans erreur.
- Pour tester manuellement :

  ```bash
  curl -i -H "Authorization: Bearer <CRON_SECRET>" https://<votre-domaine-vercel>/api/cron
  ```

---

## Variables d'environnement

| Variable | Obligatoire | Où | Rôle |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Oui | Vercel (et `.env.local`) | URL publique sans slash final ; base de l'URI OAuth `/api/auth/social/youtube/callback`. |
| `AUTH_SECRET` | Oui | Vercel | Signature HMAC des sessions + clé HKDF pour chiffrer les tokens YouTube (AES-256-GCM). ≥ 32 caractères. |
| `TURSO_DATABASE_URL` | Oui | Vercel | `libsql://…` en production ; `file:local.db` en local. |
| `TURSO_AUTH_TOKEN` | Oui (prod) | Vercel | Jeton Turso ; inutile avec `file:`. |
| `GEMINI_API_KEY` | Oui | Vercel | Génération du contenu via `gemini-3.5-flash-lite` (repli `gemini-3.1-flash-lite`). |
| `PIXABAY_API_KEY` | Oui | Vercel + secret GitHub Actions | Recherche des clips vidéo. |
| `CRON_SECRET` | Oui | Vercel + secret GitHub Actions + en-tête cron-job.org | Protège `/api/cron`, `/api/automation/youtube*`. |
| `GITHUB_OWNER` | Oui | Vercel | Propriétaire du dépôt hébergeant le workflow. |
| `GITHUB_REPO` | Oui | Vercel | Nom du dépôt. |
| `GITHUB_ACTIONS_TOKEN` | Oui | Vercel | PAT fine-grained : Actions Read/Write + Contents Read. |
| `GOOGLE_CLIENT_ID` | Oui | Vercel | Client OAuth 2.0 Web. |
| `GOOGLE_CLIENT_SECRET` | Oui | Vercel | Secret du client OAuth 2.0. |
| `GITHUB_ACTIONS_REF` | Non | Vercel | Branche de déclenchement du workflow (`main` par défaut). |

Secrets GitHub Actions à créer séparément dans le dépôt : `APP_URL`, `CRON_SECRET`, `PIXABAY_API_KEY`.

Le workflow n'a besoin d'aucun secret Google, Turso, Gemini ni GitHub : il ne reçoit que `jobId` et demande à AutoCM le contenu de la tâche puis un **access token temporaire**.

---

## Fonctionnement détaillé

### Génération (`POST /api/generate` ou cron)

1. Vérifications : agent existant et **actif**, chaîne YouTube connectée et non marquée « reconnexion requise », quota du jour disponible.
2. Appel Gemini avec la niche, la langue (`fr`/`en`), le format (`vertical`/`horizontal`) et les 6 derniers titres pour éviter les répétitions. Réponse JSON stricte : `title`, `description`, `tags`, `voiceover_script`, `pixabay_search_queries` (requêtes anglaises uniquement, 4 à 6, complétées par des replis si besoin).
3. Insertion de la tâche dans Turso (`awaiting_approval` en mode validation, `queued` en mode auto) + contrôle anti-dépassement du quota.
4. En mode auto : `workflow_dispatch` GitHub avec **uniquement** `{ "jobId": "<uuid>" }` sur `.github/workflows/youtube-pipeline.yml`.
5. En cas d'échec du déclenchement GitHub, la tâche passe en `failed` avec le message d'erreur complet (visible et relançable dans la file).

### Pipeline de rendu (`scripts/youtube_pipeline.py`)

- **Récupération** : `GET /api/automation/youtube?jobId=…` (Bearer `CRON_SECRET`) → callback `generating`.
- **Clips Pixabay** : recherche `video_type=film`, `safesearch=true`, `per_page=8`, rendu préféré `large` → `medium` → `small` → `tiny`, déduplication par `id`, jusqu'à 5 clips (14 candidats max, 9 requêtes max dont replis anglaises), limite de 160 Mio par clip, validation par `ffprobe`.
- **Voix off** : `edge-tts` avec la voix de la tâche (validée par `^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$`, sinon voix par défaut `fr-FR-DeniseNeural` / `en-US-AriaNeural`), 2 tentatives, puis repli automatique `gTTS` (`fr`/`en`).
- **Montage FFmpeg** :
  - dimensions 1080×1920 (vertical) ou 1920×1080 (horizontal) ;
  - segments de 5 s normalisés : `scale=…:force_original_aspect_ratio=increase,crop=…,setsar=1,fps=30,format=yuv420p`, `libx264 -preset veryfast -crf 23`, clip bouclé (`-stream_loop -1`) si trop court ;
  - nombre de segments suffisant pour couvrir la durée audio + 1,3 s ;
  - concaténation + incrustation des sous-titres SRT (police DejaVu Sans, générée à partir du script, minutée proportionnellement à la durée audio) ;
  - **repli automatique sans sous-titres** si le filtre `subtitles` (libass/police) échoue ;
  - audio : `apad` pour compléter la fin, AAC 192 kb/s stéréo 44,1 kHz, `-movflags +faststart`, `-t` calé sur la durée audio + 1,3 s.
- **Upload YouTube** : `GET /api/automation/youtube/token?jobId=…` → token rafraîchi côté serveur si nécessaire → `POST https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status` (titre ≤ 100 caractères, description ≤ 5000, tags dédupliqués ≤ 15 et ≤ 480 caractères, `categoryId: "22"`, `privacyStatus: "public"`, `selfDeclaredMadeForKids: false`) → `PUT` par blocs de 8 Mio avec gestion des `308 Resume Incomplete` (`Range`), nouvelles tentatives sur erreurs réseau/5xx.
- **Callback final** : `published` avec `youtubeVideoId` (réessayé si besoin ; si la vidéo est déjà en ligne, la tâche n'est jamais marquée en échec) ou `failed` avec un message tronqué (~1500 caractères) et expurgé des secrets. Le workflow sort avec le code 1 en cas d'échec.

### Tokens YouTube

- À la connexion OAuth, l'`access_token` et le `refresh_token` sont chiffrés séparément en **AES-256-GCM** (clé 32 octets dérivée de `AUTH_SECRET` par HKDF-SHA256, IV aléatoire de 12 octets, tag 16 octets, AAD fixe).
- Le refresh token n'est **jamais** exposé à l'interface ni au workflow.
- `getValidYouTubeAccessToken` renvoie l'access token s'il reste plus de 5 minutes de validité ; sinon il appelle `https://oauth2.googleapis.com/token` avec `grant_type=refresh_token` et met à jour la ligne Turso.
- En cas de `invalid_grant` ou de déchiffrement impossible, la chaîne est marquée `needs_reconnect = 1` avec un message clair ; le tableau de bord et **Mes comptes** affichent un bouton **Reconnecter**, et `/api/cron` retourne `skipped` avec le code `YOUTUBE_RECONNECT_REQUIRED`.
- La déconnexion révoque le token chez Google (best effort) puis supprime la ligne chiffrée.

### Interface

| Page | Contenu |
| --- | --- |
| `/` — Tableau de bord | Statut Actif/En pause avec interrupteur, état de la chaîne YouTube, bouton **Générer maintenant**, quota du jour, moteur de rendu, publications du jour, activité récente, état du système (vérification serveur des 12 variables sans exposer les valeurs), prochains créneaux. Rafraîchissement automatique tant qu'une tâche est en file ou en cours. |
| `/queue` — Calendrier & file d'attente | Créneaux planifiés, filtres par statut + recherche, détail du script, description, tags, requêtes Pixabay, voix, erreurs complètes, liens YouTube et GitHub Actions, actions **Valider et publier**, **Refuser** (avec confirmation), **Relancer le rendu**. |
| `/accounts` — Mes comptes | Connexion / reconnexion / déconnexion YouTube, informations de la chaîne, URI de redirection OAuth exacte à copier, état des variables OAuth, rappels de configuration. |
| `/settings` — Réglages de l'agent | Niche + suggestions, langue (français/anglais), voix edge-tts, format vertical/horizontal, vidéos par jour (1–10), heures préférées (1–6), mode validation/automatique, activation/pause. |

---

## Routes API

| Méthode | Route | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | — | Crée le compte, l'agent par défaut et ouvre la session. |
| `POST` | `/api/auth/login` | — | Connexion e-mail / mot de passe. |
| `POST` | `/api/auth/logout` | Session | Supprime le cookie de session. |
| `GET` | `/api/auth/me` | Session | Utilisateur courant. |
| `GET` | `/api/auth/social/youtube` | Session | Démarre le flux OAuth Google (state signé + cookie anti-CSRF). |
| `GET` | `/api/auth/social/youtube/callback` | Session + state | Échange le code, récupère la chaîne, chiffre et enregistre les tokens. |
| `DELETE` | `/api/auth/social/youtube` | Session | Déconnecte la chaîne (révocation best effort + suppression). |
| `GET` | `/api/agent` | Session | Agent + quota du jour. |
| `PATCH` | `/api/agent` | Session | Met à jour les réglages (validation Zod stricte). |
| `POST` | `/api/generate` | Session | Lance une génération (Gemini → Turso → GitHub en mode auto). |
| `GET` | `/api/jobs` | Session | Liste des tâches de l'utilisateur. |
| `POST` | `/api/jobs/[id]/approve` | Session | `awaiting_approval` → `queued` + déclenchement GitHub. |
| `POST` | `/api/jobs/[id]/reject` | Session | `awaiting_approval` → `rejected` (quota libéré). |
| `POST` | `/api/jobs/[id]/retry` | Session | `failed` → `queued` + nouveau déclenchement. |
| `GET`/`POST` | `/api/cron` | `Bearer CRON_SECRET` | Traite tous les agents actifs (ou `userId`). |
| `GET` | `/api/automation/youtube?jobId=…` | `Bearer CRON_SECRET` | Contenu de la tâche pour le workflow (409 si non libérée). |
| `GET` | `/api/automation/youtube/token?jobId=…` | `Bearer CRON_SECRET` | `accessToken` YouTube frais (jamais le refresh token). |
| `POST` | `/api/automation/youtube/callback` | `Bearer CRON_SECRET` | Met à jour la tâche (`generating`, `published`, `failed`). |

Les routes de mutation appelées depuis le navigateur vérifient en plus l'en-tête `Origin` (`assertSameOrigin`). Toutes les réponses API sont en `Cache-Control: no-store`.

---

## Sécurité

- **Mots de passe** : hachés avec `scrypt` (N=16384, r=8, p=1, sel aléatoire de 16 octets, clé de 64 octets) et comparaison à temps constant.
- **Sessions** : cookie `autocm_session` `HttpOnly`, `SameSite=Lax`, `Secure` en production, valable 30 jours, signé HMAC-SHA256 avec `AUTH_SECRET` (payload `sub`, `email`, `iat`, `exp`).
- **État OAuth** : signé HMAC + nonce lié à un cookie `HttpOnly` et à l'utilisateur, expiration 10 minutes, vérifié à temps constant.
- **Tokens OAuth** : AES-256-GCM avec clé dérivée de `AUTH_SECRET`, jamais renvoyés au client, jamais journalisés.
- **Secrets** : `CRON_SECRET` comparé à temps constant (via empreintes SHA-256). Les messages d'erreur du pipeline sont expurgés du `CRON_SECRET`, de la clé Pixabay et de l'access token.
- **Clés d'environnement** : l'état du système ne renvoie que des booléens et des indications, jamais les valeurs.
- **Gemini** : la clé est envoyée dans l'en-tête `x-goog-api-key`, jamais dans l'URL.
- **IA / contenus** : le prompt système impose des contenus crédibles, sans promesse de gains faciles ni chiffres inventés ; les requêtes Pixabay sont assainies (ASCII, sans marque).

---

## Limites gratuites et contraintes YouTube

- **Quota YouTube Data API v3** : un upload coûte environ **1 600 unités** sur les **10 000 unités gratuites par jour** du projet Google Cloud, soit environ **6 uploads par jour** tous comptes AutoCM confondus (une lecture `channels.list` coûte 1 unité). Pour augmenter ce plafond, demandez une extension de quota via le formulaire *YouTube API Services - Audit and Quota Extension*. Le réglage « vidéos / jour » d'AutoCM reste un plafond applicatif (1 à 10).
- **Projet API non audité** : Google peut restreindre les vidéos envoyées par un projet API non audité (visibilité forcée en privé) ; faites auditer votre projet si nécessaire.
- **Mode Test de l'écran de consentement** : les refresh tokens expirent au bout de 7 jours ; passez en production pour un fonctionnement durable. En mode production non vérifié, Google affiche un avertissement « Application non vérifiée » (cliquez sur *Paramètres avancés → Accéder à…*).
- **Chaîne vérifiée** : les vidéos de plus de 15 minutes nécessitent une chaîne vérifiée ; AutoCM produit des vidéos d'environ 60 à 75 secondes, donc non concernées.
- **GitHub Actions** : gratuit et illimité sur les dépôts publics ; sur dépôt privé, le plan gratuit offre 2 000 minutes/mois (un rendu prend quelques minutes sur `ubuntu-latest`). Le workflow est limité à 45 minutes (`timeout-minutes`) et une seule exécution simultanée par tâche (`concurrency`).
- **Vercel** : le plan Hobby suffit pour l'interface et les routes API (génération et cron plafonnés à 120 s).
- **Turso** : le plan gratuit offre plusieurs centaines de bases et des milliards de lectures mensuelles, largement suffisant.
- **Pixabay** : clips `film` libres de droits ; respectez la licence Pixabay (pas de revente des clips isolés).
- **edge-tts** : synthèse neuronale gratuite via le service en ligne Microsoft Edge ; si le service change, le repli automatique `gTTS` prend le relais (voix plus robotique).
- **FFmpeg / polices** : installés à chaque exécution dans le workflow ; si l'incrustation des sous-titres échoue, la vidéo est produite sans sous-titres plutôt que d'échouer.

---

## Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| Écran « Configuration requise » | `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` / `AUTH_SECRET` manquant ou invalide | Renseignez les variables dans Vercel puis redéployez. |
| `401` sur `/api/cron` ou `/api/automation/*` | `CRON_SECRET` absent ou différent | Vérifiez l'en-tête `Authorization: Bearer …` et l'égalité du secret entre Vercel, GitHub Actions et cron-job.org. |
| Génération : « L'agent est en pause » | Agent désactivé | Activez-le depuis le tableau de bord ou les réglages. |
| Génération : « Aucune chaîne YouTube connectée » / « Reconnexion requise » | Pas de compte lié ou refresh token expiré/révoqué | **Mes comptes → Connecter / Reconnecter**. |
| `redirect_uri_mismatch` chez Google | URI absente ou différente dans Google Cloud Console | Copiez l'URI exacte affichée dans **Mes comptes** (https, sans slash final). |
| Google affiche `access_denied` | Compte non ajouté en mode Test | Ajoutez l'adresse dans **Utilisateurs test** ou publiez l'application. |
| Google ne renvoie pas de `refresh_token` | Autorisation déjà accordée sans `prompt=consent` | Révoquez l'accès AutoCM sur `myaccount.google.com/permissions` puis reconnectez. |
| GitHub `404` au déclenchement | Mauvais `GITHUB_OWNER`/`GITHUB_REPO`, workflow absent de `main`, ou token sans accès | Vérifiez le dépôt, la branche `main` et les permissions du PAT (Actions Read/Write, Contents Read). |
| GitHub `403` au déclenchement | PAT expiré ou permissions insuffisantes | Régénérez un PAT fine-grained avec **Actions : Read and write**. |
| GitHub `422` | Workflow absent de la branche référencée ou entrée `jobId` non reconnue | Poussez `.github/workflows/youtube-pipeline.yml` sur `main` (`GITHUB_ACTIONS_REF` si autre branche). |
| File : tâche `failed`, « API Pixabay en erreur » | Clé Pixabay invalide ou absente des secrets GitHub | Mettez à jour le secret `PIXABAY_API_KEY` dans GitHub Actions. |
| File : « Synthèse vocale impossible » | edge-tts et gTTS injoignables ou voix invalide | Relancez le rendu ; vérifiez la disponibilité réseau de GitHub Actions. |
| File : « YouTube a rejeté l'upload … quotaExceeded » | Quota API quotidien épuisé | Attendez la réinitialisation (minuit heure du Pacifique) ou demandez une extension de quota. |
| Vidéo publiée mais forcée en privé | Projet Google Cloud non audité | Soumettez le projet à l'audit YouTube API Services. |
| Le rendu reste en `queued` | Workflow non démarré (PAT, branche) ou file GitHub Actions saturée | Ouvrez l'onglet Actions du dépôt et consultez le run. |
| Une tâche `generating` ne bouge plus | Workflow annulé ou échoué sans callback | Ouvrez le run GitHub (bouton **Workflow** dans la file) ; si échec, l'erreur apparaît dans la file ; sinon laissez le workflow se terminer (timeout 45 min) puis relancez. |

---

## Structure du projet

```
autocm/
├─ .env.example                         # Modèle commenté des variables d'environnement
├─ .github/workflows/youtube-pipeline.yml # Workflow GitHub Actions (workflow_dispatch)
├─ scripts/
│  ├─ requirements.txt                  # requests, edge-tts, gTTS
│  └─ youtube_pipeline.py               # Pixabay → voix → FFmpeg → YouTube
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx, globals.css, icon.svg, error.tsx, not-found.tsx
│  │  ├─ login/page.tsx, register/page.tsx
│  │  ├─ (app)/layout.tsx               # Coque protégée (session obligatoire)
│  │  ├─ (app)/page.tsx                 # Tableau de bord
│  │  ├─ (app)/queue/page.tsx           # Calendrier & file d'attente
│  │  ├─ (app)/accounts/page.tsx        # Mes comptes
│  │  ├─ (app)/settings/page.tsx        # Réglages de l'agent
│  │  └─ api/…                          # Routes API (auth, agent, generate, jobs, cron, automation)
│  ├─ components/                       # UI (coque, tableau de bord, file, comptes, réglages, notices…)
│  └─ lib/
│     ├─ automation.ts                  # Cœur du flux (génération, approbation, cron, callbacks)
│     ├─ gemini.ts                      # Appel Gemini 3.5 Flash-Lite (repli 3.1) + validation du JSON
│     ├─ github.ts                      # workflow_dispatch
│     ├─ youtube.ts                     # OAuth, chiffrement, rafraîchissement, révocation
│     ├─ agents.ts, jobs.ts, activity.ts, schema.ts, db.ts, crypto.ts, auth.ts
│     ├─ env.ts, env-check.ts, errors.ts, http.ts, validation.ts, format.ts
│     └─ constants.ts, types.ts
├─ next.config.ts, postcss.config.mjs, tsconfig.json, package.json
└─ README.md
```

---

## Scripts npm

| Commande | Description |
| --- | --- |
| `npm run dev` | Serveur de développement Next.js. |
| `npm run build` | Compilation de production. |
| `npm run start` | Démarre le serveur de production compilé. |
| `npm run typecheck` | Vérification TypeScript (`tsc --noEmit`). |
