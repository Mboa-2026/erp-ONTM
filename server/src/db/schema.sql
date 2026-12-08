-- ============================================================
-- ERP ONTM - Schéma PostgreSQL (idempotent)
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(190) NOT NULL,
  job_title     VARCHAR(190),
  phone         VARCHAR(60),
  role          VARCHAR(20)  NOT NULL DEFAULT 'DEMANDEUR'
                CHECK (role IN ('ADMIN','DEMANDEUR','DIRECTEUR','RPM','DAF','DE')),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key        VARCHAR(80) PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Catégories (volets) budgétaires : "Volet 1 : ...", "FONCTIONNEMENT", ...
CREATE TABLE IF NOT EXISTS budget_categories (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) NOT NULL UNIQUE,
  kind       VARCHAR(20) NOT NULL DEFAULT 'DEPENSE' CHECK (kind IN ('RECETTE','DEPENSE')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     BOOLEAN NOT NULL DEFAULT TRUE
);

-- Lignes budgétaires : code + libellé (le "volet" sélectionné par le demandeur)
CREATE TABLE IF NOT EXISTS budget_lines (
  id                   SERIAL PRIMARY KEY,
  category_id          INTEGER NOT NULL REFERENCES budget_categories(id),
  code                 VARCHAR(40) NOT NULL,
  label                TEXT NOT NULL,
  budget_previsionnel  NUMERIC(18,2) NOT NULL DEFAULT 0,
  sort_order           INTEGER NOT NULL DEFAULT 0,
  active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, code, label)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id             SERIAL PRIMARY KEY,
  raison_sociale VARCHAR(255) NOT NULL,
  contact_name   VARCHAR(190),
  address        TEXT,
  phone          VARCHAR(80),
  email          VARCHAR(190),
  nif            VARCHAR(80),
  stat           VARCHAR(80),
  bank_details   TEXT,
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS counters (
  name  VARCHAR(40) PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

-- ---------- I. Mémorandums ----------
CREATE TABLE IF NOT EXISTS memos (
  id               SERIAL PRIMARY KEY,
  number           VARCHAR(40) UNIQUE,
  requester_id     INTEGER NOT NULL REFERENCES users(id),
  directeur_id     INTEGER REFERENCES users(id),
  to_label         VARCHAR(255),
  objet            TEXT NOT NULL DEFAULT '',
  memo_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  budget_line_id   INTEGER REFERENCES budget_lines(id),
  description      TEXT NOT NULL DEFAULT '',
  impacts          TEXT NOT NULL DEFAULT '',
  has_procurement  BOOLEAN,
  items            JSONB NOT NULL DEFAULT '[]',
  beneficiaries    JSONB NOT NULL DEFAULT '[]',
  total_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
  wizard_step      INTEGER NOT NULL DEFAULT 1,
  status           VARCHAR(20) NOT NULL DEFAULT 'BROUILLON',
  circuit          JSONB NOT NULL DEFAULT '[]',
  current_step     INTEGER NOT NULL DEFAULT 0,
  cycle            INTEGER NOT NULL DEFAULT 1,
  submitted_at     TIMESTAMPTZ,
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- II. Bons de commande ----------
CREATE TABLE IF NOT EXISTS purchase_orders (
  id               SERIAL PRIMARY KEY,
  number           VARCHAR(40) UNIQUE,
  memo_id          INTEGER NOT NULL REFERENCES memos(id),
  preparer_id      INTEGER NOT NULL REFERENCES users(id),
  directeur_id     INTEGER REFERENCES users(id),
  po_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  supplier_id      INTEGER REFERENCES suppliers(id),
  currency         VARCHAR(3) NOT NULL DEFAULT 'MGA' CHECK (currency IN ('MGA','EUR','USD')),
  objet            TEXT NOT NULL DEFAULT '',
  proforma_number  VARCHAR(120),
  objectif         VARCHAR(120),
  bailleur         VARCHAR(190),
  tax_label        VARCHAR(120),
  tax_rate         NUMERIC(6,3) NOT NULL DEFAULT 0,
  replaced_po_id   INTEGER REFERENCES purchase_orders(id),
  items            JSONB NOT NULL DEFAULT '[]',
  subtotal         NUMERIC(18,2) NOT NULL DEFAULT 0,
  discount_total   NUMERIC(18,2) NOT NULL DEFAULT 0,
  tax_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
  other_fees       NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_ttc        NUMERIC(18,2) NOT NULL DEFAULT 0,
  acompte          NUMERIC(18,2) NOT NULL DEFAULT 0,
  solde            NUMERIC(18,2) NOT NULL DEFAULT 0,
  observations     TEXT,
  status           VARCHAR(20) NOT NULL DEFAULT 'BROUILLON',
  circuit          JSONB NOT NULL DEFAULT '[]',
  current_step     INTEGER NOT NULL DEFAULT 0,
  cycle            INTEGER NOT NULL DEFAULT 1,
  submitted_at     TIMESTAMPTZ,
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- III. Demandes de paiement ----------
CREATE TABLE IF NOT EXISTS payment_requests (
  id                  SERIAL PRIMARY KEY,
  number              VARCHAR(40) UNIQUE,
  memo_id             INTEGER NOT NULL REFERENCES memos(id),
  po_id               INTEGER REFERENCES purchase_orders(id),
  requester_id        INTEGER NOT NULL REFERENCES users(id),
  to_label            VARCHAR(255),
  copy_label          VARCHAR(255),
  objet               TEXT NOT NULL DEFAULT '',
  dp_date             DATE NOT NULL DEFAULT CURRENT_DATE,
  budget_line_id      INTEGER REFERENCES budget_lines(id),
  supplier_id         INTEGER REFERENCES suppliers(id),
  currency_source     VARCHAR(3) NOT NULL DEFAULT 'MGA',
  exchange_rate       NUMERIC(14,4) NOT NULL DEFAULT 1,
  authorized_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
  montant_total       NUMERIC(18,2) NOT NULL DEFAULT 0,
  acompte_paye        NUMERIC(18,2) NOT NULL DEFAULT 0,
  reste_a_payer       NUMERIC(18,2) NOT NULL DEFAULT 0,
  annexes             JSONB NOT NULL DEFAULT '[]',
  payment_modes       JSONB NOT NULL DEFAULT '[]',
  ordre_de            VARCHAR(255),
  payment_reference   VARCHAR(190),
  observation         TEXT,
  amount_change_reason TEXT,
  derogation_amount   BOOLEAN NOT NULL DEFAULT FALSE,
  derogation_budget   BOOLEAN NOT NULL DEFAULT FALSE,
  derogation_reason   TEXT,
  derogation_by       INTEGER REFERENCES users(id),
  status              VARCHAR(20) NOT NULL DEFAULT 'BROUILLON',
  circuit             JSONB NOT NULL DEFAULT '[]',
  current_step        INTEGER NOT NULL DEFAULT 0,
  cycle               INTEGER NOT NULL DEFAULT 1,
  submitted_at        TIMESTAMPTZ,
  approved_at         TIMESTAMPTZ,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- Pièces jointes (stockées hors du dossier public) ----------
CREATE TABLE IF NOT EXISTS attachments (
  id            SERIAL PRIMARY KEY,
  entity_type   VARCHAR(10) NOT NULL CHECK (entity_type IN ('MEMO','BC','DP')),
  entity_id     INTEGER NOT NULL,
  category      VARCHAR(30) NOT NULL DEFAULT 'AUTRE',
  original_name VARCHAR(255) NOT NULL,
  stored_name   VARCHAR(255) NOT NULL UNIQUE,
  mime_type     VARCHAR(100) NOT NULL,
  size_bytes    INTEGER NOT NULL,
  uploaded_by   INTEGER NOT NULL REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id);

-- ---------- IV. Validations (une décision par étape et par cycle) ----------
CREATE TABLE IF NOT EXISTS validations (
  id           SERIAL PRIMARY KEY,
  entity_type  VARCHAR(10) NOT NULL CHECK (entity_type IN ('MEMO','BC','DP')),
  entity_id    INTEGER NOT NULL,
  cycle        INTEGER NOT NULL,
  step_index   INTEGER NOT NULL,
  role         VARCHAR(20) NOT NULL,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  decision     VARCHAR(10) NOT NULL CHECK (decision IN ('VALIDE','REFUSE','RETOUR','REOUVERT')),
  observation  TEXT,
  derogation   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_validation_step
  ON validations(entity_type, entity_id, cycle, step_index) WHERE decision <> 'REOUVERT';
CREATE INDEX IF NOT EXISTS idx_validations_entity ON validations(entity_type, entity_id);

-- ---------- Mouvements budgétaires ----------
CREATE TABLE IF NOT EXISTS budget_movements (
  id             SERIAL PRIMARY KEY,
  budget_line_id INTEGER NOT NULL REFERENCES budget_lines(id),
  movement_type  VARCHAR(20) NOT NULL CHECK (movement_type IN ('ENGAGEMENT','PAIEMENT','ANNULATION','AJUSTEMENT')),
  amount         NUMERIC(18,2) NOT NULL,
  dp_id          INTEGER REFERENCES payment_requests(id),
  reference      VARCHAR(80),
  note           TEXT,
  created_by     INTEGER REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_movements_line ON budget_movements(budget_line_id);

-- ---------- Notifications (in-app + journal des e-mails) ----------
CREATE TABLE IF NOT EXISTS notifications (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER REFERENCES users(id),
  to_email     VARCHAR(190),
  subject      VARCHAR(255) NOT NULL,
  body         TEXT NOT NULL,
  link         VARCHAR(255),
  entity_type  VARCHAR(10),
  entity_id    INTEGER,
  email_status VARCHAR(12) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (email_status IN ('EN_ATTENTE','ENVOYE','ECHEC','SIMULE')),
  email_error  TEXT,
  sent_at      TIMESTAMPTZ,
  is_read      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

-- ---------- Journal d'audit ----------
CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id),
  action      VARCHAR(60) NOT NULL,
  entity_type VARCHAR(20),
  entity_id   INTEGER,
  details     JSONB,
  ip          VARCHAR(64),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
