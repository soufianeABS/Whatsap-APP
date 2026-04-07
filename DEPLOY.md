# Déployer le backend (Railway — exemple)

## Prérequis

- Repo GitHub : [Whatsap-Backend](https://github.com/soufianeABS/Whatsap-Backend)
- Compte [Railway](https://railway.app) (ou Render / Fly.io avec Docker)

## Étapes Railway

1. **New project** → **Deploy from GitHub** → sélectionner `Whatsap-Backend`.
2. Railway détecte le **Dockerfile** à la racine.
3. **Variables** (Settings → Variables), au minimum :

   | Variable | Exemple |
   |----------|---------|
   | `GOOGLE_GENERATIVE_AI_API_KEY` | Ta clé [Google AI Studio](https://aistudio.google.com/apikey) |
   | `CORS_ORIGIN` | `https://ton-frontend.vercel.app` (URL exacte du site Vercel, sans `/` à la fin). Tu peux mettre plusieurs URLs séparées par des virgules. |
   | `PORT` | Souvent injecté par Railway ; sinon `3001` |
   | `HOST` | `0.0.0.0` |
   | `WA_DATA_PATH` | `/data/wwebjs_auth` |

4. **Volume persistant** (important pour ne pas rescanner le QR à chaque redéploiement) :

   - Add volume → monter sur **`/data`**
   - Variable : `WA_DATA_PATH=/data/wwebjs_auth`

5. **Générer l’URL publique** : Settings → Networking → **Generate domain** (HTTPS).

6. **Frontend Vercel** : variable `VITE_SOCKET_URL` = cette URL HTTPS (sans slash final), puis **redéployer** le frontend.

## Vérification

- Ouvrir `https://ton-backend.up.railway.app/health` → doit répondre `{"ok":true}`.
- Ouvrir le site Vercel : la connexion Socket.io doit fonctionner (pas d’erreur mixed content : front en HTTPS → back en HTTPS).

## Ressources

Prévoir **≥ 1 Go RAM** pour Chromium ; sinon augmenter le plan ou la taille du service.
