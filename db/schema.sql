CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_key TEXT NOT NULL DEFAULT '',
  management_number TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT '',
  storage_location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'unavailable', 'repair', 'lost', 'disposed')),
  long_term_use BOOLEAN NOT NULL DEFAULT FALSE,
  memo TEXT NOT NULL DEFAULT '',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tool_loans (
  id TEXT PRIMARY KEY,
  tool_id TEXT NOT NULL REFERENCES tools(id),
  borrower_user_id TEXT REFERENCES app_users(id),
  borrower_name TEXT NOT NULL,
  checked_out_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  check_out_memo TEXT NOT NULL DEFAULT '',
  long_term_use BOOLEAN NOT NULL DEFAULT FALSE,
  returned_at TIMESTAMPTZ,
  returner_user_id TEXT REFERENCES app_users(id),
  returner_name TEXT,
  return_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'checked_out'
    CHECK (status IN ('checked_out', 'returned', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_loan_per_tool
  ON tool_loans(tool_id)
  WHERE status = 'checked_out' AND returned_at IS NULL;

CREATE INDEX IF NOT EXISTS tools_search_idx
  ON tools(name, management_number, category, status);

ALTER TABLE tools
  ADD COLUMN IF NOT EXISTS long_term_use BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tools
  ADD COLUMN IF NOT EXISTS sort_key TEXT NOT NULL DEFAULT '';

ALTER TABLE tool_loans
  ADD COLUMN IF NOT EXISTS long_term_use BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS tool_loans_tool_idx
  ON tool_loans(tool_id, checked_out_at DESC);

CREATE INDEX IF NOT EXISTS tool_loans_borrower_idx
  ON tool_loans(borrower_user_id, checked_out_at DESC);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_key TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  current_stock NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '',
  minimum_stock NUMERIC NOT NULL DEFAULT 0,
  storage_location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'unavailable', 'discontinued')),
  memo TEXT NOT NULL DEFAULT '',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE materials
  ADD COLUMN IF NOT EXISTS sort_key TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS material_stock_events (
  id TEXT PRIMARY KEY,
  material_id TEXT NOT NULL REFERENCES materials(id),
  actor_user_id TEXT REFERENCES app_users(id),
  actor_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  quantity_delta NUMERIC NOT NULL,
  stock_before NUMERIC NOT NULL,
  stock_after NUMERIC NOT NULL,
  memo TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS materials_search_idx
  ON materials(name, category, status);

CREATE INDEX IF NOT EXISTS material_stock_events_material_idx
  ON material_stock_events(material_id, created_at DESC);

CREATE INDEX IF NOT EXISTS material_stock_events_actor_idx
  ON material_stock_events(actor_user_id, created_at DESC);
