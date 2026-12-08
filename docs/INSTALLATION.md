# Guide d'installation et de configuration – ERP ONTM

## 1. Prérequis
- Node.js 20 ou plus récent (testé avec Node 24)
- PostgreSQL 14 ou plus récent (testé avec PostgreSQL 17)
- Une base de données vide (ex. `ontm`) et un utilisateur ayant le droit de créer des tables

## 2. Installation
```bash
unzip module-ontm-erp.zip -d ontm-erp && cd ontm-erp
cp server/.env.example server/.env      # puis éditez server/.env
npm run install:all
npm run db:migrate
```
`db:migrate` est idempotent (peut être relancé sans risque). Il crée :
- toutes les tables (utilisateurs, mémorandums, BC, DP, validations, pièces jointes, budget, notifications, audit) ;
- les paramètres par défaut, les 11 volets et 113 codes budgétaires ONTM ;
- le compte administrateur défini par `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## 3. Fichier `server/.env`
| Variable | Rôle |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Connexion PostgreSQL (ici : `ontm`, `postgres`, `1234` en local) |
| `PORT` | Port de l'API (4000) |
| `JWT_SECRET` | Clé secrète des sessions — **longue chaîne aléatoire obligatoire en production** |
| `JWT_EXPIRES_IN` | Durée d'une session (8h) |
| `APP_URL` | URL publique, utilisée dans les liens des e-mails |
| `CORS_ORIGIN` | Origine autorisée en développement (`http://localhost:5173`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Administrateur créé à l'installation |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | Serveur d'envoi. Vide = e-mails journalisés sans envoi (statut « SIMULE ») |
| `MAIL_FROM` | Adresse d'expédition |
| `UPLOAD_DIR`, `UPLOAD_MAX_MB` | Dossier privé des pièces jointes et taille maximale |

## 4. Mise en production sur un nom de domaine
```bash
npm run build          # compile l'API (server/dist) et l'interface (client/dist)
npm start              # le serveur Node sert l'API ET l'interface sur PORT
```
Placez un reverse proxy (Nginx, Apache) en HTTPS devant le port 4000, par exemple :
```nginx
server {
  server_name erp.ontm.mg;
  client_max_body_size 12m;
  location / { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $remote_addr; proxy_set_header X-Forwarded-Proto $scheme; }
}
```
Utilisez un gestionnaire de processus (pm2, systemd) pour `npm start`. Mettez `APP_URL=https://erp.ontm.mg` et `NODE_ENV=production`.
Sauvegardez régulièrement la base **et** le dossier `server/uploads`.

## 5. Premier paramétrage (menu Administration)
1. **Utilisateurs et rôles** : créez les comptes Directeurs, RPM, DAF, DE (ou attribuez les rôles aux comptes inscrits).
2. **Paramètres** : nom du DE (« À »), copie DAF, logo et couleurs des PDF, taxes, taux de change, circuits de validation,
   nombre de proformas, annexes obligatoires, inscription publique, rôles autorisés à modifier les dates.
3. **Codes et volets budgétaires** : saisissez les budgets prévisionnels, ajoutez/désactivez des codes.
4. **Fournisseurs et prestataires** : saisissez la liste (raison sociale, contact, adresse, tél., e-mail, NIF, STAT, coordonnées bancaires).

## 6. Données de démonstration (facultatif, désactivé par défaut)
`npm run db:demo` crée un compte par rôle (`demandeur@demo.ontm.mg`, `directeur@…`, `rpm@…`, `daf@…`, `de@…`, mot de passe `Demo@2026`)
et 5 dossiers à différentes étapes. **À ne pas lancer sur la base de production.**

## 7. Tests
`npm test` exécute 121 vérifications de bout en bout dans un schéma temporaire `ontm_test` (supprimé à la fin) : vos données ne sont pas touchées.

## 8. Désinstallation
- `npm run db:uninstall` : **ne supprime rien** (protection des données) et affiche la procédure.
- `npm run db:uninstall -- --confirm-delete-all-data` : supprime les tables de l'ERP.
- Ajouter `--with-files` supprime aussi les pièces jointes du dossier `uploads`.
