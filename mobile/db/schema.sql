-- База данных для работы без интернета (оффлайн-режим)
-- Каждая таблица хранит метку времени изменения и статус отправки на сервер

-- 1. Профиль бизнеса и налоговые настройки
CREATE TABLE IF NOT EXISTS business_profile (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('universal', 'retail_stock', 'services', 'delivery')),
    tax_regime TEXT NOT NULL CHECK (tax_regime IN ('npd', 'usn_6', 'usn_15', 'patent', 'ooo_usn')),
    tax_rate REAL DEFAULT 0.06,
    region_code TEXT,
    currency TEXT DEFAULT 'RUB',
    updated_at INTEGER NOT NULL,
    sync_status TEXT DEFAULT 'pending'
);

-- 2. Клиенты и поставщики
CREATE TABLE IF NOT EXISTS counterparties (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('customer', 'supplier', 'both')),
    name TEXT NOT NULL,
    phone TEXT,
    channel TEXT,
    balance REAL DEFAULT 0.0,
    last_contact_at INTEGER,
    notes TEXT,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    sync_status TEXT DEFAULT 'pending'
);

-- 3. Каталог товаров, материалов и услуг
CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    sku TEXT,
    name TEXT NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('product', 'service', 'material')),
    unit TEXT DEFAULT 'шт',
    cost_price REAL DEFAULT 0.0,
    sale_price REAL NOT NULL,
    stock_qty REAL DEFAULT 0.0,
    min_stock_qty REAL DEFAULT 0.0,
    expiry_date INTEGER,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    sync_status TEXT DEFAULT 'pending'
);

-- 4. Заказы, продажи, записи на услуги и доставки
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    counterparty_id TEXT REFERENCES counterparties(id),
    order_type TEXT NOT NULL CHECK (order_type IN ('sale', 'purchase', 'service_booking', 'delivery')),
    status TEXT NOT NULL CHECK (status IN ('draft', 'confirmed', 'in_progress', 'in_delivery', 'completed', 'cancelled')),
    total_amount REAL NOT NULL,
    paid_amount REAL DEFAULT 0.0,
    scheduled_at INTEGER,
    delivery_address TEXT,
    delivery_zone TEXT,
    route_order INTEGER,
    has_doc_proof INTEGER DEFAULT 0,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    sync_status TEXT DEFAULT 'pending'
);

-- 5. Состав заказа (позиции)
CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    item_id TEXT REFERENCES items(id),
    title_snapshot TEXT NOT NULL,
    qty REAL NOT NULL,
    unit_price REAL NOT NULL,
    unit_cost REAL DEFAULT 0.0
);

-- 6. Деньги, операции и налоговая разметка
CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    order_id TEXT REFERENCES orders(id),
    counterparty_id TEXT REFERENCES counterparties(id),
    direction TEXT NOT NULL CHECK (direction IN ('income', 'expense')),
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_method TEXT DEFAULT 'cash',
    is_taxable INTEGER DEFAULT 1,
    has_proof_doc INTEGER DEFAULT 0,
    occurred_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    sync_status TEXT DEFAULT 'pending'
);

-- 7. Задачи, смены и поручения
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    assignee_name TEXT,
    related_order_id TEXT REFERENCES orders(id),
    due_at INTEGER,
    status TEXT NOT NULL CHECK (status IN ('open', 'done', 'overdue')),
    source TEXT DEFAULT 'manual',
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    sync_status TEXT DEFAULT 'pending'
);

-- 8. Предложения и журнал работы 6 ИИ-агентов
CREATE TABLE IF NOT EXISTS agent_proposals (
    id TEXT PRIMARY KEY,
    agent_name TEXT NOT NULL CHECK (agent_name IN ('StockAgent', 'FinanceAgent', 'SalesAgent', 'OpsAgent', 'RouteAgent', 'TaxAgent')),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    action_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    confidence REAL DEFAULT 0.9,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'executed')),
    created_at INTEGER NOT NULL,
    resolved_at INTEGER
);

-- 9. Очередь отправки изменений, когда появится интернет
CREATE TABLE IF NOT EXISTS sync_outbox (
    id TEXT PRIMARY KEY,
    entity_table TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('insert', 'update', 'delete')),
    delta_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    attempts INTEGER DEFAULT 0,
    last_error TEXT
);
