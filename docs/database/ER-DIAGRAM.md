# Caffino Grand: entity relationship diagram

Schema version **v10** (Flyway). There are 39 tables. Audit columns (`created_at`, `updated_at`, `version`) are left out of the diagrams for readability. See [DATABASE-SCHEMA.md](DATABASE-SCHEMA.md) for every column.

The diagram is split by domain. Entities that appear in more than one diagram are the same table.

## 1. Identity and access

```mermaid
erDiagram
    users ||--o| customers : "has profile"
    users ||--o| staff : "has profile"
    users ||--o{ user_roles : "is granted"
    roles ||--o{ user_roles : "granted to"
    roles ||--o{ role_permissions : "includes"
    permissions ||--o{ role_permissions : "part of"
    customers ||--o{ customer_addresses : "saves"
    customers ||--o{ customer_notification_preferences : "chooses"

    users {
        uuid id PK
        varchar user_type "CUSTOMER | STAFF"
        varchar status "ACTIVE | DISABLED | LOCKED"
        varchar phone_e164 UK "customers"
        citext email UK "staff"
        varchar password_hash "{bcrypt}... never plaintext"
    }
    roles {
        uuid id PK
        varchar code UK "OWNER | MANAGER | KITCHEN_STAFF | CUSTOMER"
    }
    permissions {
        uuid id PK
        varchar code UK "e.g. orders.accept"
    }
    user_roles {
        uuid user_id FK
        uuid role_id FK
    }
    role_permissions {
        uuid role_id FK
        uuid permission_id FK
    }
    customers {
        uuid id PK
        uuid user_id FK,UK
        varchar vehicle_number "drive-in"
    }
    staff {
        uuid id PK
        uuid user_id FK,UK
        varchar display_name
    }
    customer_addresses {
        uuid id PK
        uuid customer_id FK
        boolean is_default "one per customer"
    }
    customer_notification_preferences {
        uuid customer_id FK
        varchar channel
        varchar category
        boolean enabled
    }
    verification_codes {
        uuid id PK
        varchar phone_e164
        varchar code_hash "HMAC-SHA256 hex"
        timestamptz expires_at
        int attempt_count "<= max_attempts"
    }
```

`verification_codes` is keyed by phone number rather than by user, because a code is issued before the user exists (first login is also sign-up).

## 2. Configuration and menu

```mermaid
erDiagram
    food_categories ||--o{ menu_items : "contains"
    menu_items ||--o{ menu_customizations : "offers"
    menu_items ||--o{ menu_item_availability : "available during"
    party_halls ||--o{ party_hall_packages : "offers"

    restaurant_settings {
        uuid id PK
        boolean singleton UK "exactly one row"
        numeric tax_rate_percent "NULL until supplied"
        boolean accepting_orders
        int table_booking_duration_minutes
        varchar hall_advance_type
    }
    business_hours {
        uuid id PK
        varchar service
        int day_of_week "ISO 1-7"
        time opens_at
        time closes_at
    }
    restaurant_tables {
        uuid id PK
        varchar code UK
        int max_capacity
        boolean combinable
    }
    party_halls {
        uuid id PK
        varchar name UK
        int max_guests "NULL until supplied"
    }
    party_hall_packages {
        uuid id PK
        uuid party_hall_id FK
        numeric price_per_person
    }
    food_categories {
        uuid id PK
        varchar slug UK
    }
    menu_items {
        uuid id PK
        uuid category_id FK
        varchar diet_type "VEG | NON_VEG | EGG"
        numeric base_price
        varchar currency "INR"
        timestamptz archived_at "soft delete"
    }
    menu_customizations {
        uuid id PK
        uuid menu_item_id FK
        varchar kind "PORTION | ADD_ON"
        numeric price_amount
    }
    menu_item_availability {
        uuid id PK
        uuid menu_item_id FK
        int day_of_week
        time start_time
        time end_time
    }
```

## 3. Orders, coupons and payments

```mermaid
erDiagram
    customers ||--o{ orders : "places"
    orders ||--|{ order_items : "contains"
    order_items ||--o{ order_item_customizations : "with"
    menu_items |o--o{ order_items : "snapshot of"
    menu_customizations |o--o{ order_item_customizations : "snapshot of"
    orders ||--o{ order_status_history : "changes"
    orders ||--|| pickup_details : "collected via"
    coupons |o--o{ orders : "applied to"
    coupons ||--o{ coupon_redemptions : "used in"
    orders ||--o| coupon_redemptions : "redeems"
    orders ||--o{ payments : "paid by (attempts)"
    payments ||--o{ payment_transactions : "events"
    payments ||--o{ refunds : "refunded by"
    payments |o--o{ payment_webhook_events : "notified by"
    customers ||--o{ reviews : "writes"
    orders |o--o| reviews : "reviewed in"

    orders {
        uuid id PK
        bigint order_number UK "sequence"
        varchar status "kitchen flow"
        varchar payment_status "separate from status"
        varchar payment_method "ONLINE | PAY_AT_PICKUP | COD"
        numeric subtotal_amount
        numeric tax_amount
        numeric packaging_amount
        numeric discount_amount
        numeric total_amount "= sub + tax + pack - disc"
        varchar idempotency_key UK
    }
    order_items {
        uuid id PK
        uuid order_id FK
        uuid menu_item_id FK "nullable"
        varchar item_name "snapshot"
        numeric unit_price "snapshot"
        int quantity
        numeric line_total "= unit x qty"
    }
    order_item_customizations {
        uuid id PK
        uuid order_item_id FK
        varchar name "snapshot"
        numeric price_amount "snapshot"
    }
    order_status_history {
        uuid id PK
        uuid order_id FK
        varchar from_status
        varchar to_status
    }
    pickup_details {
        uuid id PK
        uuid order_id FK,UK
        varchar method "SELF_PICKUP | DRIVE_IN"
        varchar vehicle_number "required for DRIVE_IN"
        timestamptz customer_arrived_at
    }
    payments {
        uuid id PK
        uuid order_id FK
        uuid party_hall_booking_id FK
        varchar method "RAZORPAY | CASH | UPI_AT_COUNTER"
        varchar status
        numeric amount
        varchar razorpay_order_id UK
        varchar idempotency_key UK
    }
    payment_transactions {
        uuid id PK
        uuid payment_id FK
        varchar razorpay_payment_id "UK with type"
        boolean signature_verified
    }
    refunds {
        uuid id PK
        uuid payment_id FK
        numeric amount "sum <= payment"
        varchar razorpay_refund_id UK
    }
    payment_webhook_events {
        uuid id PK
        varchar event_id "UK with provider"
        jsonb payload
        varchar status
    }
    coupons {
        uuid id PK
        citext code UK
    }
    coupon_redemptions {
        uuid id PK
        uuid order_id FK,UK
        uuid coupon_id FK
    }
    reviews {
        uuid id PK
        uuid customer_id FK
        uuid order_id FK "UK when set"
        int rating "1-5"
    }
```

## 4. Reservations

```mermaid
erDiagram
    customers |o--o{ table_bookings : "makes"
    table_bookings ||--o{ table_booking_tables : "allocated"
    restaurant_tables ||--o{ table_booking_tables : "used by"
    table_bookings ||--o{ table_booking_history : "changes"
    party_halls ||--o{ party_hall_bookings : "requested for"
    party_hall_packages |o--o{ party_hall_bookings : "chosen"
    customers |o--o{ party_hall_bookings : "requests"
    party_hall_bookings ||--o{ party_hall_booking_history : "changes"
    party_hall_bookings ||--o{ booking_payments : "advance"
    payments |o--o| booking_payments : "online (Phase 9)"

    table_bookings {
        uuid id PK
        bigint booking_number UK
        varchar status
        timestamptz starts_at
        timestamptz ends_at
        varchar guest_phone_e164
    }
    table_booking_tables {
        uuid id PK
        uuid booking_id FK "composite FK with status and window"
        uuid table_id FK
        varchar booking_status "synced copy"
        timestamptz starts_at "synced copy"
        timestamptz ends_at "synced copy"
    }
    table_booking_history {
        uuid id PK
        uuid booking_id FK
        varchar to_status
    }
    party_hall_bookings {
        uuid id PK
        bigint enquiry_number UK
        uuid party_hall_id FK
        varchar status
        date event_date
        timestamptz starts_at "required when blocking"
        timestamptz ends_at
        numeric advance_paid_amount "trigger-maintained"
    }
    party_hall_booking_history {
        uuid id PK
        uuid booking_id FK
        varchar to_status
    }
    booking_payments {
        uuid id PK
        uuid party_hall_booking_id FK
        uuid payment_id FK,UK "RAZORPAY only"
        varchar method
        varchar status
        numeric amount
    }
```

## 5. Operations

```mermaid
erDiagram
    users |o--o{ notifications : "receives"
    users |o--o{ audit_logs : "performed"

    notifications {
        uuid id PK
        varchar channel "SMS | WHATSAPP | EMAIL | IN_APP"
        varchar template_code
        jsonb payload
        varchar status "outbox"
    }
    audit_logs {
        uuid id PK
        varchar action
        varchar entity_type
        uuid entity_id
        jsonb before_state
        jsonb after_state "append-only"
    }
```

Several tables also have staff foreign keys that are left out above to keep the diagrams readable. Each of these references `users(id)` with `ON DELETE SET NULL`:
`approved_by_user_id`, `created_by_user_id`, `changed_by_user_id`, `collected_by_user_id`, `recorded_by_user_id`, `handed_over_by_user_id`, `initiated_by_user_id`, `moderated_by_user_id`, `assigned_by_user_id`.
