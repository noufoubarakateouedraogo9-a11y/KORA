# Kora — MVP de rencontre

Application full-stack de rencontre, responsive et multilingue, construite avec Next.js 16 (App Router), React 19, PostgreSQL et Drizzle ORM.

## Stack recommandée

- **Next.js 16 / React 19 / TypeScript** : rendu serveur, routes API et interface client.
- **PostgreSQL + Drizzle ORM** : données relationnelles, contraintes et transactions.
- **Tailwind CSS 4 + CSS design system** : interface noir/blanc/gris, mobile-first.
- **Firebase Authentication** : instance `kora-ec976`, connexion **Google** (popup) et **e-mail / mot de passe** ; le jeton est vérifié côté serveur puis relié au compte local Kora.
- **Sessions HTTP-only** : cookie sécurisé, token aléatoire haché en base, expiration 30 jours.
- **OTP e-mail** : code à 6 chiffres haché (repli si Firebase est indisponible).
- **Cloudinary** : photos et vocaux ; stockage local `.data/uploads` en repli sandbox. **Aucune vidéo** acceptée à la publication.
- **Wave / Orange Money** : abonnement mensuel sur le **65 88 28 44**, activation par webhook.
- **WebRTC + SSE** : appels audio pair-à-pair et messagerie temps réel.
- **i18n** : français par défaut, dictionnaires intégrés et traduction automatique pour les codes ISO 639-1.

## Architecture

```text
src/
├── app/
│   ├── (pages)                    # Découvrir, likes, messages, profil, premium, admin
│   └── api/
│       ├── auth/                  # register, login, verify, resend-otp, social (Firebase), logout, me
│       ├── profiles/              # feed paginé, likes reçus, mise à jour du profil
│       ├── likes/                 # likes et création de match
│       ├── messages/              # messages + flux SSE temps réel
│       ├── calls/                 # signalisation WebRTC
│       ├── uploads/               # validation et stockage Cloudinary/local
│       ├── media/[name]/          # lecture des médias locaux
│       ├── subscriptions/         # checkout + confirmation sandbox
│       ├── webhooks/              # CinetPay et Stripe
│       ├── admin/ambassadors/     # génération et suivi des ambassadeurs
│       ├── translate/             # traduction automatique de secours
│       └── health/                # healthcheck
├── components/                    # coque, feed, chat, appels, premium, admin
├── db/
│   ├── index.ts                   # pool PostgreSQL + client Drizzle
│   └── schema.ts                  # modèles relationnels
└── lib/
    ├── security.ts                # mots de passe, sessions, OTP
    ├── pricing.ts                 # 18+, âge exact, devises et tarifs
    ├── data.ts                    # requêtes métier et cloisonnement pays
    ├── seed.ts                    # données de démonstration
    ├── i18n.tsx                   # langues et traductions
    └── payments-server.ts         # activation atomique des abonnements
```

## Modèles de données

`users`, `otp_codes`, `sessions`, `photos`, `likes`, `matches`, `messages`, `subscriptions`, `ambassadors`, `payment_events`, `calls`.

Le genre et la date de naissance sont enregistrés à l’inscription et ne sont jamais modifiés par l’API de profil. Le pays est verrouillé après la première validation du profil. Toutes les requêtes de discovery utilisent le pays de la session, jamais un pays envoyé par le navigateur.

## Tarifs (abonnement obligatoire)

La **consultation des profils et des photos est libre**. Ces actions exigent l'abonnement :
liker, commenter, publier une story ou publier ses photos.

| Profil | Montant |
| --- | --- |
| Femme | **1 150 FCFA / mois** |
| Homme | **2 150 FCFA / mois** |

- **Paiement** : Wave ou Orange Money sur le **65 88 28 44** (écran de paiement affiché après connexion, ou dès la première action réservée aux membres).
- Hors zone FCFA : conversion serveur puis Stripe (architecture conservée).
- Relance automatique 3 jours avant l'échéance.

## Parrainage (lien d'inscription)

- Champ **« Lien ou code de parrainage »** visible à l'inscription : accepte un lien complet (`https://…/?ref=…`), un paramètre (`?ref=…`) ou un simple code.
- Chaque inscription issue du lien est rattachée à l'ambassadeur et **comptabilisée en temps réel** dans l'espace administrateur (logo Kora à côté de la localisation, codes `014978` ou `777785`).

## Firebase

Configuration dans `.env` (`NEXT_PUBLIC_FIREBASE_*`, valeurs du projet `kora-ec976` en repli).

- `src/lib/firebase.ts` : instance `initializeApp`, Analytics et méthodes d'authentification (Google popup, e-mail/mot de passe).
- `src/lib/firebase-verify.ts` : vérification serveur du jeton via `accounts:lookup`.
- `POST /api/auth/social` : lie le compte Firebase au compte Kora (18+, Burkina Faso verrouillé, genre figé, parrainage) puis ouvre la session.

## Démarrage local

```bash
npm install
npx drizzle-kit push
npm run dev
```

Au premier chargement, `/api/bootstrap` crée les données de démonstration et une session de démonstration administrateur :

- E-mail : `aminata@kora.app`
- Mot de passe : `KoraDemo2026!`

Le bouton « Se déconnecter » désactive la reconnexion automatique en démo. L’inscription reste disponible et crée un vrai compte.

## Variables d’environnement

Voir `.env.example`.

- `DATABASE_URL` : connexion PostgreSQL.
- `NEXT_PUBLIC_APP_URL` : origine publique utilisée pour les webhooks et redirections.
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` : envoi réel des OTP. Sans clé, le code est affiché dans la modale de démonstration.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` : stockage cloud. Sans clé, les médias sont écrits dans `.data/uploads`.
- `CINETPAY_API_KEY`, `CINETPAY_SITE_ID`, `CINETPAY_SECRET_KEY` : paiements mobiles. Webhook : `/api/webhooks/cinetpay`.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` : paiements carte. Webhook : `/api/webhooks/stripe`.

Sans clé de paiement, l’interface propose une simulation explicite qui déclenche la même activation transactionnelle qu’un webhook confirmé.

## Parcours et API

1. `POST /api/auth/register` : e-mail, mot de passe, genre, date de naissance, pays, `ref`.
2. `POST /api/auth/verify` : OTP puis session HTTP-only.
3. `PATCH /api/profiles` : nom, profession, ville, bio et photos.
4. `GET /api/profiles?search=&age=&gender=&offset=` : feed du pays, recherche partielle et âge exact.
5. `POST /api/likes` : like/unlike et match si réciproque.
6. `GET/POST /api/messages` : historique et envoi texte/photo/vocal (1 à 120 secondes).
7. `GET /api/messages/stream?peerId=` : flux SSE.
8. `POST/PATCH /api/calls` : offre, réponse et fin d’appel WebRTC.
9. `POST /api/subscriptions/checkout` : prix serveur et redirection prestataire.
10. `POST /api/webhooks/cinetpay` ou `/api/webhooks/stripe` : activation idempotente.
11. `GET/POST/PATCH /api/admin/ambassadors` : liens, statistiques et activation.

## Notes de production

- Configurer un service SMTP/transactionnel et un stockage objet durable.
- Ajouter un serveur TURN pour les appels sur réseaux mobiles restrictifs.
- Remplacer la traduction publique de secours par un fournisseur de traduction contractuel si nécessaire.
- Ajouter rate-limiting distribué, modération, signalement et journalisation d’audit.
- Les données de démonstration ne contiennent aucune information personnelle réelle.

## Espace administrateur

- Ouverture directe en cliquant sur le logo Kora à côté de la localisation, **sans mot de passe ni code**.
- **Lien d'invitation** (`/?ref=…&signup=1`) affiché en tête : à copier ou envoyer ; il ouvre directement la création de compte.
- **Compteur en temps réel** des comptes créés via ce lien (flux `GET /api/admin/invite/stream`, repli `GET /api/admin/invite`), avec visites du lien et comptes en attente de confirmation e-mail.
- Liens ambassadeurs et modération conservés.

> ⚠️ Sans code, toute personne qui clique sur le logo peut ouvrir l'espace administrateur (liens, modération, bannissements). Avant une mise en ligne publique, il faudra remettre une protection.

## Sessions dans l'aperçu intégré

Les cookies de session utilisent `SameSite=None; Secure; Partitioned` afin que la connexion fonctionne aussi dans l'aperçu intégré (iframe). La protection CSRF est assurée par `src/proxy.ts`, qui refuse les requêtes de modification provenant d'un autre site (en-tête `Sec-Fetch-Site`). Les webhooks de paiement ne sont pas concernés.

## Installation PWA (Android / iPhone, sans store)

KORA s'installe directement depuis le navigateur, sans Play Store ni App Store.

**Fichiers**
- `public/manifest.json` : `name`, `short_name`, `start_url: "/"`, `display: "standalone"`, `background_color`, `theme_color`, icônes PNG **192×192** et **512×512** (+ variantes *maskable*), raccourcis Découvrir / Messages / Profil.
- `public/sw.js` : Service Worker servi à la racine (en-tête `Service-Worker-Allowed: /`). Navigations : réseau d'abord, `offline.html` en secours ; statiques en *stale-while-revalidate* ; **aucun cache** pour `/api/*`, `/admin` et les webhooks.
- `public/offline.html` : page hors ligne.
- `public/icons/` : `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180×180), variantes maskable, favicon.

**Balises `<head>`** (générées dans `src/app/layout.tsx`)
- `<link rel="manifest" href="/manifest.json">`, `<meta name="theme-color" content="#111111">`
- `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" sizes="180x180">`
- `apple-mobile-web-app-capable`, `apple-mobile-web-app-title`, `apple-mobile-web-app-status-bar-style`, `mobile-web-app-capable`.

**Bouton « Télécharger l'application »**
- Visible dans la barre du haut et sur l'accueil (`src/components/pwa/PwaInstall.tsx`).
- **Android / Chrome / Edge** : `beforeinstallprompt` est intercepté, le clic déclenche l'invitation native d'installation.
- **iPhone / Safari** : guide pas à pas « Partager → Sur l'écran d'accueil → Ajouter ».
- **Ordinateur** : guide manuel du menu du navigateur.
- Le bouton est **automatiquement masqué** en mode installé (`display-mode: standalone` ou `navigator.standalone` sur iOS).
- Une fois installée, l'application s'ouvre en plein écran (`display: standalone`).

**Rappel** : le Service Worker et l'installation nécessitent **HTTPS** (ou `localhost`).
