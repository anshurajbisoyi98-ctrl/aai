-- MASTER_PROMPT 6.2: the audit log is append-only and enforced by the database.
-- Any UPDATE, DELETE or TRUNCATE on AuditLog or VisitEvent is rejected, whatever the role.
-- Resetting synthetic data uses `prisma migrate reset`, which drops the schema instead.

CREATE OR REPLACE FUNCTION reject_append_only_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'append-only table "%": % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_change();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_change();

CREATE TRIGGER visit_event_append_only
  BEFORE UPDATE OR DELETE ON "VisitEvent"
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_change();

CREATE TRIGGER visit_event_no_truncate
  BEFORE TRUNCATE ON "VisitEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_change();
