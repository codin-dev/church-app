// Canonical records are projected at read time so edits to the source records
// take effect without importing historical data into a second store.
export const TIMELINE_ENTRIES = `
WITH registered AS (
  SELECT id, full_name, member_since, member_status, left_date
  FROM members
  WHERE $2::boolean AND is_registered_member AND NOT deleted
), history_with_previous AS (
  SELECT h.*, lag(h.status) OVER (PARTITION BY h.member_id ORDER BY h.id) AS preceding_status
  FROM member_status_history h
  JOIN registered r ON r.id = h.member_id
), history_runs AS (
  SELECT h.*, count(*) FILTER (WHERE status IS DISTINCT FROM preceding_status)
    OVER (PARTITION BY member_id ORDER BY id) AS status_run
  FROM history_with_previous h
), latest_in_run AS (
  -- A same-status correction replaces the effective date of that status.
  SELECT DISTINCT ON (member_id, status_run)
    member_id, status_run, id, status, effective_date, effective_date_verified
  FROM history_runs
  ORDER BY member_id, status_run, id DESC
), changes AS (
  SELECT h.*, lag(h.status) OVER (PARTITION BY h.member_id ORDER BY h.status_run) AS previous_status
  FROM latest_in_run h
), transitions AS (
  SELECT * FROM changes
  WHERE (status = 'active' AND previous_status <> 'active')
     OR (status <> 'active' AND (previous_status = 'active' OR previous_status IS NULL))
), membership AS (
  SELECT 'arrival:' || r.id AS key, 'arrival' AS kind, r.member_since AS date,
    CASE WHEN r.member_since IS NULL THEN 'missing' END AS date_issue,
    r.id AS member_id, r.full_name, NULL::text AS departure_status
  FROM registered r
  WHERE NOT EXISTS (
    SELECT 1 FROM transitions h
    WHERE h.member_id = r.id AND h.status = 'active' AND h.effective_date_verified
      AND h.effective_date = r.member_since
  )
  UNION ALL
  SELECT 'status:' || h.id, CASE WHEN h.status = 'active' THEN 'return' ELSE 'departure' END,
    CASE WHEN h.effective_date_verified THEN h.effective_date END,
    CASE WHEN NOT h.effective_date_verified THEN 'unverified' END,
    r.id, r.full_name, CASE WHEN h.status <> 'active' THEN h.status END
  FROM transitions h
  JOIN registered r ON r.id = h.member_id
  UNION ALL
  SELECT 'departure:' || r.id, 'departure', r.left_date::date,
    CASE WHEN r.left_date IS NULL THEN 'missing' END,
    r.id, r.full_name, r.member_status
  FROM registered r
  WHERE r.member_status <> 'active'
    AND NOT EXISTS (
      SELECT 1 FROM changes h
      WHERE h.member_id = r.id AND h.status <> 'active'
        AND h.status_run > coalesce((
          SELECT max(a.status_run) FROM changes a WHERE a.member_id = r.id AND a.status = 'active'
        ), 0)
    )
), combined AS (
  SELECT key, 'membership' AS source, kind, date, date_issue, member_id, NULL::int AS event_id,
    jsonb_build_array(jsonb_build_object('role', 'member', 'name', full_name)) AS participants,
    departure_status, NULL::int AS baptism_count, NULL::text AS ordination_role
  FROM membership
  UNION ALL
  SELECT 'event:' || e.id, 'event_register', e.event_type, e.event_date,
    NULL, NULL, e.id, p.participants, NULL,
    CASE WHEN e.event_type = 'baptism' THEN e.baptism_count END,
    CASE WHEN e.event_type = 'ordination' THEN e.ordination_role END
  FROM events e
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_object('role', role, 'name', name) ORDER BY ordering), '[]'::jsonb) AS participants
    FROM (VALUES
      (1, 'baptism', 'baptism_names', e.baptism_names),
      (1, 'blessing', 'child', e.blessing_child_name),
      (2, 'blessing', 'parents', e.blessing_parents_names),
      (1, 'wedding', 'bride', e.wedding_bride_name),
      (2, 'wedding', 'groom', e.wedding_groom_name),
      (1, 'ordination', 'ordained', e.ordination_person_name),
      (1, 'funeral', 'deceased', e.funeral_deceased_name)
    ) AS fields(ordering, kind, role, name)
    WHERE fields.kind = e.event_type AND nullif(btrim(name), '') IS NOT NULL
  ) p
  WHERE $3::boolean
), timeline AS (
  SELECT * FROM combined WHERE date IS NULL OR date BETWEEN DATE '0001-01-01' AND $1::date
)
`;

export const TIMELINE_COLUMNS = `
  key, source, kind, to_char(date, 'YYYY-MM-DD') AS date, date_issue AS "dateIssue",
  member_id AS "memberId", event_id AS "eventId", participants,
  departure_status AS "departureStatus", baptism_count AS "baptismCount", ordination_role AS "ordinationRole"
`;

export const TIMELINE_BUCKETS = `
  SELECT coalesce(jsonb_agg(to_jsonb(b)), '[]'::jsonb)
  FROM (
    SELECT extract(year FROM date)::int AS year, source, count(*)::int AS count
    FROM timeline
    GROUP BY 1, 2
  ) b
`;
