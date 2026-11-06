-- Documents table (for file uploads)
CREATE TABLE documents (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  document_type VARCHAR(100) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  mime_type VARCHAR(100),
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  uploaded_by INTEGER REFERENCES users(id)
);

CREATE INDEX idx_documents_member ON documents(member_id);
CREATE INDEX idx_documents_type ON documents(document_type);

-- Church settings table
CREATE TABLE church_settings (
  id SERIAL PRIMARY KEY,
  setting_key VARCHAR(100) UNIQUE NOT NULL,
  setting_value TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_by INTEGER REFERENCES users(id)
);

-- Notifications table
CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(50) NOT NULL,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  related_entity_type VARCHAR(50),
  related_entity_id INTEGER
);

CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_read ON notifications(is_read);
CREATE INDEX idx_notifications_created ON notifications(created_at);

-- Communication logs table (for bulk emails/SMS)
CREATE TABLE communication_logs (
  id SERIAL PRIMARY KEY,
  sent_by INTEGER REFERENCES users(id),
  recipient_count INTEGER NOT NULL,
  message_type VARCHAR(20) NOT NULL CHECK (message_type IN ('email', 'sms')),
  subject VARCHAR(255),
  message TEXT NOT NULL,
  sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  filter_criteria JSONB
);

CREATE INDEX idx_communication_sent_at ON communication_logs(sent_at);
