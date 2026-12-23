-- =====================================================================================
-- V15: provider error detail on failed refunds (Phase 9 verification). Additive only.
--
-- When the payment provider refuses a refund, the sanitised parts of its error are kept for diagnosis:
-- HTTP status, code, description, source, step, reason and field (Razorpay error body). The application
-- redacts anything that looks like personal or payment data before storing; credentials are never stored.
-- =====================================================================================

ALTER TABLE refunds
    ADD COLUMN provider_error jsonb,
    ADD CONSTRAINT ck_refunds_provider_error CHECK (
        provider_error IS NULL OR (jsonb_typeof(provider_error) = 'object' AND status = 'FAILED'));
