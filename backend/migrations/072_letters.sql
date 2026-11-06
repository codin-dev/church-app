-- Letters (Scrisori): official letters the church sends on its own initiative, e.g. to a member who no longer
-- attends. Letter types are defined in Settings → Modele scrisori, each with a text for men, one for women and an
-- optional neutral one (institutions). A letter is a draft until issued; issuing takes an outgoing registry number,
-- and an issued letter never changes. Fields in the text work as in certificate templates (certificateText.ts).

CREATE TABLE letter_types (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  body_male TEXT NOT NULL,
  body_female TEXT NOT NULL,
  body_neutral TEXT,
  sign_pastor BOOLEAN NOT NULL,
  sign_secretary BOOLEAN NOT NULL,
  show_stamp BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT letter_types_signed CHECK (sign_pastor OR sign_secretary)
);

CREATE TABLE letters (
  id SERIAL PRIMARY KEY,
  letter_type_id INTEGER NOT NULL REFERENCES letter_types(id) ON DELETE RESTRICT,
  status VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued')),
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  recipient_name VARCHAR(255) NOT NULL DEFAULT '',
  recipient_address TEXT NOT NULL DEFAULT '',
  recipient_variant CHAR(1) NOT NULL CHECK (recipient_variant IN ('M', 'F', 'N')),
  -- Copied from the type when the draft is made, so later template edits leave it alone
  title VARCHAR(200) NOT NULL,
  body_html TEXT NOT NULL,
  sign_pastor BOOLEAN NOT NULL,
  sign_secretary BOOLEAN NOT NULL,
  show_stamp BOOLEAN NOT NULL,
  -- A re-issue is a new letter pointing at the one whose number was cancelled
  replaces_letter_id INTEGER REFERENCES letters(id),
  registry_entry_id INTEGER REFERENCES registry_entries(id),
  letter_number VARCHAR(50),
  file_path VARCHAR(500),
  issued_at TIMESTAMPTZ,
  issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_letters_member_issued ON letters (member_id) WHERE status = 'issued';
CREATE INDEX idx_letters_type ON letters (letter_type_id);
CREATE INDEX idx_letters_created_at ON letters (created_at DESC);

-- Registry: letters are a new automatic category and source
ALTER TABLE registry_entries DROP CONSTRAINT IF EXISTS registry_entries_category_check;
ALTER TABLE registry_entries ADD CONSTRAINT registry_entries_category_check CHECK (category IN
  ('registration_request', 'baptism_request', 'certificate_request', 'certificate', 'letter', 'manual'));
ALTER TABLE registry_entries DROP CONSTRAINT IF EXISTS registry_entries_source_type_check;
ALTER TABLE registry_entries ADD CONSTRAINT registry_entries_source_type_check CHECK (source_type IN
  ('registration_request', 'baptism_request', 'certificate_request', 'certificate', 'letter'));

-- Permissions
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES
  ('view_letters', 'View the letters the church issued', 'letters', 'view', NOW()),
  ('issue_letters', 'Draft, issue and re-issue letters', 'letters', 'issue', NOW()),
  ('manage_letter_templates', 'Manage letter types and their templates', 'letters', 'manage_templates', NOW())
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'pastor', 'secretary')
AND p.name IN ('view_letters', 'issue_letters', 'manage_letter_templates')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- The first type: a pastoral letter to a member who no longer attends, asking how they wish to continue
INSERT INTO letter_types (name, title, body_male, body_female, body_neutral, sign_pastor, sign_secretary, show_stamp)
VALUES (
  'Scrisoare de informare',
  'SCRISOARE DE INFORMARE',
  $tpl$<p>Dragă frate <strong><span data-field="nume">Numele destinatarului</span></strong>,</p><p>Vă scriem cu dragoste frățească, pentru că de o bună bucată de vreme nu ați mai participat la slujbele și la viața bisericii noastre. Ne-ați lipsit și vă purtăm în rugăciune.</p><p>Potrivit Statutului Cultului Creștin Penticostal, calitatea de membru presupune participarea la viața bisericii. Înainte de a lua orice hotărâre privind evidența membrilor, dorim să aflăm de la dumneavoastră cum doriți să continuați:</p><ul><li>să reveniți în părtășia bisericii;</li><li>să vă transferați la o altă biserică (vă vom elibera adeverința de transfer);</li><li>să vă retrageți din calitatea de membru (retragerea se comunică în scris).</li></ul><p>Vă rugăm să ne răspundeți în termen de 30 de zile de la primirea acestei scrisori, în scris sau într-o discuție cu pastorul bisericii. Dacă nu vom primi niciun răspuns, comitetul bisericii va hotărî cu privire la calitatea dumneavoastră de membru.</p><p>Vă așteptăm cu drag.</p>$tpl$,
  $tpl$<p>Dragă soră <strong><span data-field="nume">Numele destinatarului</span></strong>,</p><p>Vă scriem cu dragoste frățească, pentru că de o bună bucată de vreme nu ați mai participat la slujbele și la viața bisericii noastre. Ne-ați lipsit și vă purtăm în rugăciune.</p><p>Potrivit Statutului Cultului Creștin Penticostal, calitatea de membru presupune participarea la viața bisericii. Înainte de a lua orice hotărâre privind evidența membrilor, dorim să aflăm de la dumneavoastră cum doriți să continuați:</p><ul><li>să reveniți în părtășia bisericii;</li><li>să vă transferați la o altă biserică (vă vom elibera adeverința de transfer);</li><li>să vă retrageți din calitatea de membră (retragerea se comunică în scris).</li></ul><p>Vă rugăm să ne răspundeți în termen de 30 de zile de la primirea acestei scrisori, în scris sau într-o discuție cu pastorul bisericii. Dacă nu vom primi niciun răspuns, comitetul bisericii va hotărî cu privire la calitatea dumneavoastră de membră.</p><p>Vă așteptăm cu drag.</p>$tpl$,
  NULL, TRUE, TRUE, TRUE
)
ON CONFLICT (name) DO NOTHING;
