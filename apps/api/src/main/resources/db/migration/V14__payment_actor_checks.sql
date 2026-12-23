-- =====================================================================================
-- V14: correction to V13 (additive; V13 is unchanged).
--
-- V13 required refunds.initiated_by_user_id (staff refunds) and
-- payment_reconciliation_reports.run_by_user_id (manual runs) to be set. Both columns use
-- ON DELETE SET NULL, so removing a staff user who had refunded or run a check would fail on these
-- checks. The application still always records who did it, and the audit log keeps the actor
-- permanently, so the checks are dropped rather than blocking account removal.
-- =====================================================================================

ALTER TABLE refunds DROP CONSTRAINT ck_refunds_staff_actor;
ALTER TABLE payment_reconciliation_reports DROP CONSTRAINT ck_prr_manual_actor;
