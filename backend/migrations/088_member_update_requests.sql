-- Data update requests: from a member's record the secretary asks the member to update their data, by SMS,
-- email or WhatsApp. See docs/superpowers/specs/2026-11-16-member-update-request-design.md.

-- The four texts, edited in Settings → Modele cerere actualizare date. "Short" texts serve SMS and WhatsApp
-- (plain text, fields written {prenume}); email texts are editor HTML with <span data-field> fields, as in the
-- certificate templates. The default_* columns keep the text shipped here, so it can be restored.
CREATE TABLE IF NOT EXISTS member_update_request_templates (
    key VARCHAR(30) PRIMARY KEY
      CHECK (key IN ('short_no_account', 'short_with_account', 'email_no_account', 'email_with_account')),
    subject TEXT NULL,
    default_subject TEXT NULL,
    body TEXT NOT NULL,
    default_body TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

INSERT INTO member_update_request_templates (key, subject, default_subject, body, default_body)
SELECT v.key, v.subject, v.subject, v.body, v.body
FROM (VALUES
  ('short_no_account', NULL::TEXT, $tpl$Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul dumneavoastră să le actualizăm.
Le puteți completa direct pe site: activați-vă contul aici {link_activare}, apoi completați datele la Profil.
Dacă preferați o fișă pe hârtie, sunați-mă la {secretar_telefon} și v-o dau personal.
Mulțumesc! {secretar_nume}, secretar {biserica}$tpl$),
  ('short_with_account', NULL::TEXT, $tpl$Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul dumneavoastră să le actualizăm.
Le puteți completa direct pe site: intrați în cont pe {link_site} și completați datele la Profil.
Dacă preferați o fișă pe hârtie, sunați-mă la {secretar_telefon} și v-o dau personal.
Mulțumesc! {secretar_nume}, secretar {biserica}$tpl$),
  ('email_no_account', 'Actualizarea datelor din registrul bisericii', $tpl$<p>Pace, <span data-field="prenume">Prenumele membrului</span>!</p><p>Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul dumneavoastră să le actualizăm.</p><p>Le puteți completa direct pe site: activați-vă contul, apoi completați datele la Profil.</p><p><span data-field="link_activare">Linkul de activare a contului</span></p><p>Dacă preferați o fișă pe hârtie, sunați-mă la <span data-field="secretar_telefon">Telefonul secretarului</span> și v-o dau personal.</p><p>Mulțumesc!<br><span data-field="secretar_nume">Numele secretarului</span>, secretar <span data-field="biserica">Numele bisericii</span></p>$tpl$),
  ('email_with_account', 'Actualizarea datelor din registrul bisericii', $tpl$<p>Pace, <span data-field="prenume">Prenumele membrului</span>!</p><p>Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul dumneavoastră să le actualizăm.</p><p>Le puteți completa direct pe site: intrați în cont și completați datele la Profil.</p><p><span data-field="link_site">Adresa site-ului</span></p><p>Dacă preferați o fișă pe hârtie, sunați-mă la <span data-field="secretar_telefon">Telefonul secretarului</span> și v-o dau personal.</p><p>Mulțumesc!<br><span data-field="secretar_nume">Numele secretarului</span>, secretar <span data-field="biserica">Numele bisericii</span></p>$tpl$)
) AS v(key, subject, body)
ON CONFLICT (key) DO NOTHING;

-- One row per channel a request went out on. WhatsApp means the chat was opened on the sender's device:
-- the app cannot know whether the message was then sent.
CREATE TABLE IF NOT EXISTS member_update_requests (
    id SERIAL PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    channel VARCHAR(10) NOT NULL CHECK (channel IN ('sms', 'email', 'whatsapp')),
    sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    sent_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_update_requests_member ON member_update_requests(member_id, sent_at DESC);

-- Each request goes into the member's history; the channels of one sending share a transaction, so they
-- read as one entry together with the tag the sending puts on.
CREATE OR REPLACE FUNCTION audit_member_update_request() RETURNS trigger AS $$
BEGIN
  PERFORM audit_record(
    'member', NEW.member_id, NEW.member_id, 'update_request_sent',
    jsonb_build_object('channel', jsonb_build_object('from', 'null'::jsonb, 'to', to_jsonb(NEW.channel)))
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_member_update_requests ON member_update_requests;
CREATE TRIGGER audit_member_update_requests
  AFTER INSERT ON member_update_requests
  FOR EACH ROW EXECUTE FUNCTION audit_member_update_request();
