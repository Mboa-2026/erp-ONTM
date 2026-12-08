# Note de livraison – ERP ONTM v1.0

## Adaptation technique
Le cahier des charges initial décrivait un plugin PHP (shortcodes, nonces, installation depuis un CMS). Conformément à la consigne,
le module est réalisé en **React + TypeScript (frontend)**, **Node.js + Express (backend)** et **PostgreSQL**. Équivalences :
| Exigence d'origine | Réalisation |
|---|---|
| Plugin ZIP installable | `module-ontm-erp.zip` (`npm run package`), installation décrite dans `docs/INSTALLATION.md` |
| Création des tables à l'installation | `npm run db:migrate` (idempotent) |
| Rôles et capacités | 6 rôles (Admin, Demandeur, Directeur, RPM, DAF, DE) vérifiés côté serveur à chaque requête |
| Nonces anti-CSRF | Jeton JWT transmis en en-tête `Authorization` (jamais en cookie) : immunisé contre le CSRF |
| Shortcodes | Sans objet : application web autonome (routes `/memos`, `/bcs`, `/dps`, …) |
| Requêtes SQL sécurisées | Requêtes paramétrées exclusivement (`pg`) |
| Désinstallation protégée | `npm run db:uninstall` ne supprime rien sans `--confirm-delete-all-data` |

## Sécurité mise en œuvre
Mots de passe bcrypt (coût 12) · limitation des tentatives de connexion · validation de toutes les entrées (zod) · contrôle des droits
côté serveur (masquer un bouton n'est jamais la protection) · pièces jointes hors du dossier public, servies uniquement après contrôle
d'accès, type MIME + extension + signature binaire vérifiés, taille limitée · coordonnées bancaires visibles uniquement par DAF/Admin ·
une seule décision par étape (index unique + verrou transactionnel) · interdiction de valider sa propre demande · impossibilité de
court-circuiter une étape · dates/décisions non modifiables · journal d'audit · erreurs techniques masquées à l'utilisateur · en-têtes Helmet.

## Tests réalisés (automatisés : `npm test` → 121/121 réussis)
- Création d'une demande par un demandeur ; inscription publique ; rôles et accès refusés (403/401).
- Transfert des données Mémo → BC → DP (objet, directeur, articles, fournisseur, montants convertis, numéros, code budgétaire).
- Scénarios passation **Oui** (articles + 3 proformas) et **Non** (bénéficiaires, circuit sans RPM, DP directe).
- Calculs et arrondis (MGA à l'unité, EUR/USD au centime, remises, taxes, TTC, acompte, solde, pourcentages, montant nul sans division par zéro, acompte > total refusé).
- Les étapes de validation Directeur → RPM → DAF → DE, ordre imposé, directeur désigné uniquement, double décision impossible.
- Retour, refus, correction et nouvelle soumission (nouveau cycle tracé, historique conservé).
- Contrôle budgétaire et dépassement du montant autorisé bloquants, dérogation DAF tracée ; engagement et paiement sans double déduction.
- Notifications (directeur à la soumission, DAF, DE, demandeur avec motif) ; contenu des e-mails (numéro, objet, statut, intervenant, lien).
- Génération des 3 PDF ; refus du PDF à un utilisateur non autorisé.
- Protection des pièces jointes (autre demandeur, sans authentification, fichier falsifié, extension interdite).
- Réouverture réservée à l'admin et bloquée si un document aval est engagé ; journal d'audit ; tableau de bord et filtres.

Vérifications visuelles : écrans de connexion, tableau de bord (bureau et mobile 390 px), formulaire de mémorandum, vue DP avec panneau de
validation DAF, et rendu des PDF (DP, BC) contrôlés par captures.

## Points non testés / limites connues
- **Envoi SMTP réel non testé** : aucun serveur SMTP n'était configuré ; les e-mails ont été journalisés (statut « SIMULE »).
  Renseignez les variables `SMTP_*` puis vérifiez le *Journal des e-mails*.
- Les parcours de saisie dans le navigateur (clics formulaire par formulaire) ont été vérifiés par captures d'écran, pas par une suite
  de tests d'interface automatisée ; la logique métier, elle, est couverte par les tests API.
- Pas de réinitialisation de mot de passe par e-mail (« mot de passe oublié ») : l'administrateur réinitialise le mot de passe.
- Le BC est en une seule devise ; la conversion vers MGA de la DP utilise le taux paramétré au moment de sa génération.
- La DP couvre le solde de la prestation en une fois (pas de paiements fractionnés multiples sur un même BC).
