-- Test-only accounts in a new loopback H2 database. Password: SubscriptionTest2026!
INSERT INTO users (created_at, updated_at, email, password_hash, full_name, status, email_verified, phone_verified, platform_role)
VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'fe-cancel-old@example.test', '$2a$10$d34q4dYOP4pd4pcYQULU9.glFt68JliD29DtbHdvAdhxrXlZtJIXi', 'Chủ trước thử nghiệm', 'ACTIVE', true, false, 'USER'),
       (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'fe-cancel-new@example.test', '$2a$10$d34q4dYOP4pd4pcYQULU9.glFt68JliD29DtbHdvAdhxrXlZtJIXi', 'Chủ mới thử nghiệm', 'ACTIVE', true, false, 'USER');
INSERT INTO subscriptions (created_at, updated_at, code, name, description, price, currency, duration_days, version, sale_enabled)
VALUES (CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'CANCEL_TEST', 'Gói kiểm thử hủy cuối kỳ', 'H2 local test only', 12000, 'VND', 30, 0, true);
INSERT INTO subscription_properties (created_at, updated_at, subscription_id, property_key, property_value)
SELECT CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, id, 'MAX_TREES', '200' FROM subscriptions WHERE code = 'CANCEL_TEST';
INSERT INTO subscription_properties (created_at, updated_at, subscription_id, property_key, property_value)
SELECT CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, id, 'MAX_MEMBERS', '200000' FROM subscriptions WHERE code = 'CANCEL_TEST';
INSERT INTO subscription_properties (created_at, updated_at, subscription_id, property_key, property_value)
SELECT CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, id, 'MAX_RETRO_RESTORATIONS', '3' FROM subscriptions WHERE code = 'CANCEL_TEST';
