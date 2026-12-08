export type Role = 'ADMIN' | 'DEMANDEUR' | 'DIRECTEUR' | 'RPM' | 'DAF' | 'DE';
export type EntityType = 'MEMO' | 'BC' | 'DP';

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  job_title?: string | null;
}

export interface BudgetLine { id: number; code: string; label: string; category_id: number; budget_previsionnel: number; active: boolean; sort_order: number }
export interface BudgetCategory { id: number; name: string; kind: 'RECETTE' | 'DEPENSE'; active: boolean; sort_order: number; lines: BudgetLine[] }
export interface Supplier { id: number; raison_sociale: string; contact_name?: string; address?: string; phone?: string; email?: string; nif?: string; stat?: string; bank_details?: string; active: boolean }

export interface Actions { canEdit: boolean; canSubmit: boolean; canDecide: boolean; stepRole: Role | null; canReopen: boolean; canMarkPaid: boolean; canDelete: boolean }
export interface CircuitStep { step: number; role: Role; role_label: string; state: string; user: string | null; observation: string | null; date: string | null; derogation: boolean }
export interface Attachment { id: number; category: string; original_name: string; mime_type: string; size_bytes: number; created_at: string; uploaded_by_name?: string }

export interface Detail {
  type: EntityType;
  doc: any;
  status_label: string;
  requester: { id: number; full_name: string; email: string } | null;
  directeur: { id: number; full_name: string } | null;
  budget: { id: number; code: string; label: string; category: string } | null;
  supplier: Supplier | null;
  memo: { id: number; number: string | null; status: string; objet: string; has_procurement: boolean | null; total_amount: number; memo_date: string };
  purchase_orders: any[];
  payment_requests: any[];
  attachments: Attachment[];
  memo_attachments: Attachment[];
  validations: any[];
  circuit: CircuitStep[];
  audit: any[];
  actions: Actions;
  financial: { amount_mga: number; budget: any; issues: string[]; budget_insufficient: boolean; amount_exceeded: boolean; control: boolean } | null;
  settings: { de_name: string; daf_name: string };
  preparer?: any;
  replaced?: any;
  po?: any;
  payment?: any;
  derogation_user?: any;
}
