-- PostgreSQL delivers notifications only after commit and coalesces identical events.
CREATE FUNCTION notify_community_map_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('community_map_changed', '');
  RETURN NULL;
END;
$$;

CREATE TRIGGER community_map_members
AFTER INSERT OR DELETE OR UPDATE OF deleted, member_status, full_name, address_city, address_street,
  address_street_no, address_block_no, address_stairway, address_floor, address_appartment_no ON members
FOR EACH STATEMENT EXECUTE FUNCTION notify_community_map_change();

CREATE TRIGGER community_map_locations
AFTER INSERT OR UPDATE OR DELETE ON member_locations
FOR EACH STATEMENT EXECUTE FUNCTION notify_community_map_change();
