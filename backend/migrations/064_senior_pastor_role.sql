-- Senior pastor access role. It follows the "Pastor principal" pick on the church servants page
-- (church_settings.senior_pastor_member_id): only that member's account holds it, so it is never
-- assigned by hand. Starts without permissions; the senior pastor still holds the Pastor role,
-- and anything extra is added from the role editor.
INSERT INTO roles (name, description, display_name, is_system)
VALUES ('senior_pastor', 'Permisiuni în plus pentru pastorul principal', 'Pastor principal', true)
ON CONFLICT (name) DO NOTHING;

-- The senior pastor already picked gets the role on their account, if they have one.
INSERT INTO user_roles (user_id, role_id, assigned_by)
SELECT u.id, r.id, NULL
FROM church_settings s
JOIN users u ON u.member_id::text = s.setting_value
JOIN roles r ON r.name = 'senior_pastor'
WHERE s.setting_key = 'senior_pastor_member_id'
ON CONFLICT (user_id, role_id) DO NOTHING;
