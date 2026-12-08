# ERP ONTM – Workflow administratif et financier

Module ERP de l'Office National du Tourisme de Madagascar :
**Mémorandum → Bon de commande (BC) → Demande de paiement (DP) → Validation hiérarchique → Approbation du DE.**

| Couche | Technologie |
|---|---|
| Frontend | React 19 + TypeScript (Vite), Recharts, lucide-react |
| Backend | Node.js + Express 5 + TypeScript |
| Base de données | PostgreSQL (base `ontm`) |
| PDF | PDFKit (génération serveur, A4, personnalisable) |
| E-mails | Nodemailer (SMTP configurable, journalisation des envois/erreurs) |

```
Code/
├── server/          API Node.js (Express) – .env, schéma SQL, workflow, PDF, e-mails, tests
├── client/          Application React (TypeScript)
├── docs/            Guides d'installation, d'utilisation par rôle, note de livraison
└── scripts/         Création du ZIP livrable
```

## Démarrage rapide (développement)

```bash
npm run install:all     # installe racine + server + client
npm run db:migrate      # crée les tables, le référentiel budgétaire et l'admin dans la base "ontm"
npm run dev             # API sur :4000 + interface sur http://localhost:5173
```

Connexion initiale : voir `ADMIN_EMAIL` / `ADMIN_PASSWORD` dans `server/.env` (à changer après la 1re connexion).

Autres commandes : `npm test` (121 tests de bout en bout, schéma isolé), `npm run db:demo` (données de démonstration, facultatif),
`npm run build && npm start` (production : un seul serveur sur le port 4000), `npm run package` (crée `module-ontm-erp.zip`).

Documentation : [Installation](docs/INSTALLATION.md) · [Guide par rôle](docs/GUIDE_UTILISATEUR.md) · [Note de livraison](docs/LIVRAISON.md)
