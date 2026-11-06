-- Secretariat annual reports (snapshot-based)
CREATE TABLE IF NOT EXISTS secretariat_reports (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL,
  report_data JSONB NOT NULL,
  pptx_file_path TEXT,
  generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  generated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_secretariat_reports_year ON secretariat_reports(year);

-- Permissions
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_secretariat_reports', 'View secretariat annual reports', 'secretariat_reports', 'view'),
  ('manage_secretariat_reports', 'Generate and delete secretariat reports', 'secretariat_reports', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Grant to admin, pastor, secretary
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'pastor', 'secretary')
  AND p.name IN ('view_secretariat_reports', 'manage_secretariat_reports')
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMENT ON TABLE secretariat_reports IS 'Annual secretariat report snapshots with membership, demographics, and events data';
