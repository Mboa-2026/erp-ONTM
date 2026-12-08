# Guide d'utilisation par rôle – ERP ONTM

## Principes communs
- Chaque intervenant se connecte avec **son propre compte** (menu « Se connecter » / « S'inscrire »). Les nouveaux inscrits ont le rôle Demandeur.
- Le dossier suit 5 étapes visibles en haut de chaque écran : **Mémo (1-2-3) → Bon de commande → Demande de paiement**.
- Les informations saisies sont **reprises automatiquement** dans les étapes suivantes (aucune ressaisie).
- Chaque document dispose des boutons **Imprimer** (PDF A4 sans menus) et **PDF** (téléchargement).
- La cloche en haut à droite affiche vos notifications ; un e-mail est aussi envoyé à chaque changement de statut.
- Statuts : Brouillon · En attente de validation · En cours de validation · Retourné pour correction · Refusé · Validé · Approuvée par le DE · Payée.

## Demandeur
1. **Mémorandums → Nouveau mémorandum.**
   - *Étape 1* : choisissez le directeur de rattachement, l'objet, le volet puis la ligne budgétaire (le code s'affiche automatiquement).
   - *Étape 2* : description de l'activité, pertinence et impacts attendus.
   - *Étape 3* : « Avez-vous une passation de marchés ? »
     - **Oui** : tableau des articles (totaux automatiques) + **3 proformas obligatoires** (PDF, JPG, JPEG, PNG).
     - **Non** : liste des bénéficiaires (total automatique).
   - Boutons : Précédent · Enregistrer comme brouillon · Suivant (bloqué si champs obligatoires manquants) · Soumettre.
2. Après validation complète du mémorandum, le **bon de commande** (si passation) est **généré automatiquement** : ouvrez-le, cliquez « Modifier »,
   choisissez le fournisseur, la devise, la taxe, les remises, l'acompte, puis Soumettre.
3. Après validation du BC (ou du mémo sans passation), la **demande de paiement** est générée : cochez les annexes, joignez la facture
   (et autres pièces), choisissez le mode de paiement et « À l'ordre de », puis Soumettre. Si vous modifiez le montant, une justification est exigée.
4. En cas de **retour ou de refus**, le motif s'affiche en haut du document : corrigez via « Modifier » puis « Soumettre à nouveau ». L'historique est conservé.

## Directeur de rattachement
- Menu **Validations en attente** : documents dont vous êtes le directeur désigné.
- Ouvrez le document, consultez mémo / BC / DP et pièces jointes, puis dans le panneau de droite :
  **Valider**, **Refuser** ou **Retourner au demandeur** (motif obligatoire pour refus/retour) → « Soumettre la décision ».
  La date et l'heure sont enregistrées automatiquement.

## Responsable Passation de Marché (RPM)
- Intervient sur les mémorandums **avec passation de marchés** et sur les bons de commande.
- Vérifie les articles, les 3 proformas, le fournisseur ; valide, refuse ou retourne. Peut gérer la liste des fournisseurs.

## DAF
- Panneau **Contrôle financier et budgétaire** : code budgétaire, montant en MGA, budget prévisionnel / engagé / payé / disponible.
- Si le budget est insuffisant (contrôle activé) ou si la DP dépasse le montant autorisé, la validation est **bloquée** :
  cochez « Accorder une dérogation » et motivez-la (tracé dans l'audit et sur le PDF), ou refusez / retournez.
- Après approbation du DE : bouton **Marquer payée** (référence du paiement) → mouvement « Paiement » dans le budget.
- Gère fournisseurs (y compris coordonnées bancaires), codes budgétaires, budgets, taxes et taux de change.

## Directeur Exécutif (DE)
- N'a accès à la décision **qu'après toutes les validations préalables**.
- « Approuver » → statut **Approuvée par le DE**, engagement budgétaire automatique, notification au demandeur et à la DAF.
- « Refuser » → statut **Refusé**, le demandeur reçoit le motif.

## Administrateur
- **Utilisateurs et rôles** : créer, modifier, désactiver, réinitialiser un mot de passe.
- **Paramètres** : organisation, nom du DE et de la DAF, logo/couleur/en-tête/pied de page des PDF, taxes, devises,
  circuits de validation (ordre des rôles), proformas et annexes obligatoires, inscriptions.
- **Historique et journal d'audit** ; **Journal des e-mails** (statut, erreurs, renvoi).
- **Rouvrir** un document validé (procédure de correction tracée ; annule l'engagement budgétaire d'une DP). Une DP payée ne peut pas être rouverte.

## Tableau de bord
Indicateurs (mémos, en attente, en cours, validés, refusés, DP approuvées, montants demandés, acomptes, restes à payer),
graphiques (évolution mensuelle, exécution budgétaire par volet, montants par volet, dossiers par statut — chaque graphique a une vue tableau),
liste des dernières demandes, filtres par période, demandeur, directeur, statut, volet et code budgétaire.
Chaque utilisateur ne voit que les dossiers qu'il est autorisé à consulter.
