-- Migration 019: Inventory System
-- Description: Create tables for church inventory management

-- Inventory categories enum
DO $$ BEGIN
  CREATE TYPE inventory_category AS ENUM (
    'furniture',         -- Mobilier
    'electronics',       -- Electronică
    'musical_instruments', -- Instrumente muzicale
    'kitchen',           -- Bucătărie
    'office',            -- Birou
    'sound_light',       -- Sonorizare/Lumini
    'decoration',        -- Decorațiuni
    'books',             -- Cărți
    'other'              -- Altele
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Inventory status enum
DO $$ BEGIN
  CREATE TYPE inventory_status AS ENUM (
    'active',            -- În uz / Activ
    'stored',            -- Depozitat
    'defective',         -- Defect / Necesită reparație
    'sold',              -- Vândut
    'donated',           -- Donat
    'lost',              -- Pierdut/Furat
    'written_off'        -- Radiat din inventar
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Inventory condition enum
DO $$ BEGIN
  CREATE TYPE inventory_condition AS ENUM (
    'new',               -- Nou
    'good',              -- Bun
    'fair',              -- Uzat
    'poor',              -- Slab
    'broken'             -- Stricat
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Main inventory table
CREATE TABLE IF NOT EXISTS inventory_items (
  id SERIAL PRIMARY KEY,

  -- Basic info
  inventory_number VARCHAR(50) UNIQUE NOT NULL, -- Auto-generated or manual
  name VARCHAR(255) NOT NULL,
  category inventory_category NOT NULL DEFAULT 'other',

  -- Financial info
  purchase_price DECIMAL(10, 2),
  estimated_value DECIMAL(10, 2),
  purchase_date DATE,

  -- Physical info
  condition inventory_condition DEFAULT 'good',
  status inventory_status NOT NULL DEFAULT 'active',
  location VARCHAR(255), -- e.g., "Sala principală", "Depozit", etc.

  -- Description
  description TEXT,
  notes TEXT,

  -- Documents/Images (file paths)
  image_path VARCHAR(500),
  document_path VARCHAR(500), -- Invoice/receipt

  -- Tracking
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMP,
  deleted_by INTEGER REFERENCES users(id)
);

-- Inventory status history table (for tracking all status changes)
CREATE TABLE IF NOT EXISTS inventory_status_history (
  id SERIAL PRIMARY KEY,
  inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,

  -- Status change
  old_status inventory_status,
  new_status inventory_status NOT NULL,

  -- Who changed it and when
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Reason/notes for the change
  notes TEXT
);

-- Inventory change log table (for tracking all modifications)
CREATE TABLE IF NOT EXISTS inventory_change_log (
  id SERIAL PRIMARY KEY,
  inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,

  -- What changed
  action VARCHAR(50) NOT NULL, -- 'created', 'updated', 'deleted', 'status_changed'
  field_name VARCHAR(100), -- Which field was changed (for updates)
  old_value TEXT,
  new_value TEXT,

  -- Who changed it and when
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for better performance
CREATE INDEX IF NOT EXISTS idx_inventory_items_status ON inventory_items(status) WHERE deleted = false;
CREATE INDEX IF NOT EXISTS idx_inventory_items_category ON inventory_items(category) WHERE deleted = false;
CREATE INDEX IF NOT EXISTS idx_inventory_items_number ON inventory_items(inventory_number);
CREATE INDEX IF NOT EXISTS idx_inventory_status_history_item ON inventory_status_history(inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_change_log_item ON inventory_change_log(inventory_item_id);

-- Function to auto-generate inventory number
CREATE OR REPLACE FUNCTION generate_inventory_number()
RETURNS VARCHAR(50) AS $$
DECLARE
  year_suffix VARCHAR(4);
  next_number INTEGER;
  new_number VARCHAR(50);
BEGIN
  year_suffix := TO_CHAR(CURRENT_DATE, 'YYYY');

  -- Get the highest number for this year
  SELECT COALESCE(MAX(
    CASE
      WHEN inventory_number ~ '^INV-[0-9]{4}-[0-9]+$'
        AND SUBSTRING(inventory_number FROM 5 FOR 4) = year_suffix
      THEN CAST(SUBSTRING(inventory_number FROM 10) AS INTEGER)
      ELSE 0
    END
  ), 0) + 1
  INTO next_number
  FROM inventory_items;

  new_number := 'INV-' || year_suffix || '-' || LPAD(next_number::TEXT, 4, '0');

  RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-generate inventory number if not provided
CREATE OR REPLACE FUNCTION set_inventory_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.inventory_number IS NULL OR NEW.inventory_number = '' THEN
    NEW.inventory_number := generate_inventory_number();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_set_inventory_number ON inventory_items;
CREATE TRIGGER trigger_set_inventory_number
BEFORE INSERT ON inventory_items
FOR EACH ROW
EXECUTE FUNCTION set_inventory_number();

-- Function to update updated_at timestamp (if not exists)
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update updated_at timestamp
DROP TRIGGER IF EXISTS trigger_inventory_items_updated_at ON inventory_items;
CREATE TRIGGER trigger_inventory_items_updated_at
BEFORE UPDATE ON inventory_items
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Trigger to log status changes
CREATE OR REPLACE FUNCTION log_inventory_status_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO inventory_status_history (
      inventory_item_id,
      old_status,
      new_status,
      changed_by,
      notes
    ) VALUES (
      NEW.id,
      OLD.status,
      NEW.status,
      NEW.updated_by,
      'Status changed from ' || OLD.status || ' to ' || NEW.status
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_log_inventory_status_change ON inventory_items;
CREATE TRIGGER trigger_log_inventory_status_change
AFTER UPDATE ON inventory_items
FOR EACH ROW
WHEN (NEW.status IS DISTINCT FROM OLD.status)
EXECUTE FUNCTION log_inventory_status_change();

-- Sample data for testing (optional)
-- INSERT INTO inventory_items (name, category, purchase_price, estimated_value, purchase_date, condition, status, location, description, created_by)
-- VALUES
--   ('Pian Yamaha', 'musical_instruments', 5000.00, 4500.00, '2020-01-15', 'good', 'active', 'Sala principală', 'Pian vertical Yamaha, model U1', 1),
--   ('Proiector Epson', 'electronics', 3000.00, 2500.00, '2021-06-10', 'good', 'active', 'Sala principală', 'Proiector Full HD pentru prezentări', 1),
--   ('Scaune conferință (50 buc)', 'furniture', 2500.00, 2000.00, '2019-03-20', 'fair', 'stored', 'Depozit', 'Set de 50 scaune pliabile', 1);

COMMENT ON TABLE inventory_items IS 'Church inventory items';
COMMENT ON TABLE inventory_status_history IS 'History of status changes for inventory items';
COMMENT ON TABLE inventory_change_log IS 'Complete audit log of all inventory changes';
