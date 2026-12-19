CREATE TRIGGER community_map_member_filters
AFTER UPDATE OF birth_date, gender, is_registered_member ON members
FOR EACH STATEMENT EXECUTE FUNCTION notify_community_map_change();

CREATE TRIGGER community_map_tag_assignments
AFTER INSERT OR UPDATE OR DELETE ON member_tag_assignments
FOR EACH STATEMENT EXECUTE FUNCTION notify_community_map_change();

CREATE TRIGGER community_map_tag_options
AFTER INSERT OR UPDATE OR DELETE ON member_tags
FOR EACH STATEMENT EXECUTE FUNCTION notify_community_map_change();
