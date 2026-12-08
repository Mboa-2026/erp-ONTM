import { Role } from './types';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrateur',
  DEMANDEUR: 'Demandeur',
  DIRECTEUR: 'Directeur de rattachement',
  RPM: 'Responsable Passation de Marché',
  DAF: 'DAF',
  DE: 'Directeur Exécutif (DE)',
};

export const STATUS: Record<string, { label: string; tone: string }> = {
  BROUILLON: { label: 'Brouillon', tone: 'gray' },
  SOUMIS: { label: 'En attente de validation', tone: 'blue' },
  EN_COURS: { label: 'En cours de validation', tone: 'amber' },
  RETOURNE: { label: 'Retourné pour correction', tone: 'orange' },
  REFUSE: { label: 'Refusé', tone: 'red' },
  APPROUVE: { label: 'Validé', tone: 'green' },
  PAYE: { label: 'Payée', tone: 'teal' },
};

export const ANNEX_LABELS: Record<string, string> = {
  MEMORANDUM: 'Mémorandum',
  BON_COMMANDE: 'Bon de commande',
  FACTURE: 'Facture',
  PROFORMA: 'Proforma',
  CONTRAT: 'Contrat',
  BL: 'Bon de livraison (BL) ou rapport',
};
export const ANNEX_FILE_CATEGORY: Record<string, string> = { FACTURE: 'FACTURE', PROFORMA: 'PROFORMA', CONTRAT: 'CONTRAT', BL: 'BL' };

export const PAYMENT_MODES: Record<string, string> = {
  ESPECES: 'Espèces',
  CARTE: 'Carte bancaire',
  CHEQUE: 'Chèque',
  MVOLA: 'MVola',
  VIREMENT: 'Virement bancaire',
  ECHANGE: 'Échange de services',
};

export const ATTACHMENT_CATEGORIES: Record<string, string> = {
  PROFORMA: 'Proforma',
  FACTURE: 'Facture',
  CONTRAT: 'Contrat',
  BL: 'Bon de livraison / rapport',
  JUSTIFICATIF: 'Justificatif',
  AUTRE: 'Autre',
};

export const DECISION_LABELS: Record<string, string> = { VALIDE: 'Validé', REFUSE: 'Refusé', RETOUR: 'Retourné au demandeur', REOUVERT: 'Rouvert' };

export const DOC_PATH: Record<string, string> = { MEMO: '/memos', BC: '/bcs', DP: '/dps' };
export const DOC_LABEL: Record<string, string> = { MEMO: 'Mémorandum', BC: 'Bon de commande', DP: 'Demande de paiement' };

/** Palette catégorielle validée (ordre fixe) pour les graphiques */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
