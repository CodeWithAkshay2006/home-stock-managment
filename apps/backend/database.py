import os
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BASE_DIR / "data" / "grocy_studio.db"


def get_db_path() -> Path:
    custom = os.environ.get("GROCY_STUDIO_DB")
    if custom:
        return Path(custom)
    return DEFAULT_DB_PATH


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_freezer INTEGER NOT NULL DEFAULT 0,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shopping_locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quantity_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    name_plural TEXT,
    description TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    location_id INTEGER NOT NULL DEFAULT 1,
    qu_id_purchase INTEGER NOT NULL DEFAULT 1,
    qu_id_stock INTEGER NOT NULL DEFAULT 1,
    product_group_id INTEGER,
    shopping_location_id INTEGER,
    min_stock_amount REAL NOT NULL DEFAULT 0,
    default_best_before_days INTEGER NOT NULL DEFAULT 0,
    default_best_before_days_after_open INTEGER NOT NULL DEFAULT 0,
    enable_tare_weight_handling INTEGER NOT NULL DEFAULT 0,
    tare_weight REAL NOT NULL DEFAULT 0,
    treat_opened_as_out_of_stock INTEGER NOT NULL DEFAULT 0,
    should_not_be_frozen INTEGER NOT NULL DEFAULT 0,
    calories REAL,
    picture_file_name TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (location_id) REFERENCES locations(id),
    FOREIGN KEY (qu_id_purchase) REFERENCES quantity_units(id),
    FOREIGN KEY (qu_id_stock) REFERENCES quantity_units(id)
);

CREATE TABLE IF NOT EXISTS product_barcodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    barcode TEXT NOT NULL UNIQUE,
    qu_id INTEGER,
    amount REAL,
    shopping_location_id INTEGER,
    last_price REAL,
    note TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    location_id INTEGER NOT NULL,
    shopping_location_id INTEGER,
    amount REAL NOT NULL,
    best_before_date TEXT,
    purchased_date TEXT NOT NULL,
    stock_id TEXT NOT NULL,
    price REAL,
    open INTEGER NOT NULL DEFAULT 0,
    opened_date TEXT,
    note TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (location_id) REFERENCES locations(id)
);

CREATE TABLE IF NOT EXISTS stock_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    best_before_date TEXT,
    purchased_date TEXT,
    used_date TEXT,
    spoiled INTEGER NOT NULL DEFAULT 0,
    stock_id TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    transaction_type TEXT NOT NULL,
    price REAL,
    undone INTEGER NOT NULL DEFAULT 0,
    undone_timestamp TEXT,
    location_id INTEGER,
    shopping_location_id INTEGER,
    note TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shopping_lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shopping_list (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopping_list_id INTEGER NOT NULL DEFAULT 1,
    product_id INTEGER,
    note TEXT,
    amount REAL NOT NULL DEFAULT 1,
    qu_id INTEGER,
    done INTEGER NOT NULL DEFAULT 0,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (shopping_list_id) REFERENCES shopping_lists(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    base_servings INTEGER NOT NULL DEFAULT 1,
    desired_servings INTEGER NOT NULL DEFAULT 1,
    picture_file_name TEXT,
    type TEXT NOT NULL DEFAULT 'normal',
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipes_pos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipe_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    amount REAL NOT NULL DEFAULT 1,
    qu_id INTEGER,
    note TEXT,
    only_check_single_unit_in_stock INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS meal_plan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'recipe',
    recipe_id INTEGER,
    product_id INTEGER,
    note TEXT,
    recipe_servings INTEGER NOT NULL DEFAULT 1,
    section_id INTEGER,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    period_type TEXT NOT NULL DEFAULT 'weekly',
    period_days INTEGER NOT NULL DEFAULT 7,
    rollover INTEGER NOT NULL DEFAULT 0,
    next_execution_assigned_to_user_id INTEGER,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chores_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chore_id INTEGER NOT NULL,
    tracked_time TEXT NOT NULL,
    done_by_user_id INTEGER NOT NULL DEFAULT 1,
    undone INTEGER NOT NULL DEFAULT 0,
    undone_timestamp TEXT,
    note TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (chore_id) REFERENCES chores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS batteries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    used_in TEXT,
    charge_interval_days INTEGER NOT NULL DEFAULT 30,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS battery_charge_cycles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    battery_id INTEGER NOT NULL,
    tracked_time TEXT NOT NULL,
    undone INTEGER NOT NULL DEFAULT 0,
    undone_timestamp TEXT,
    note TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (battery_id) REFERENCES batteries(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    due_date TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    done_timestamp TEXT,
    category_id INTEGER,
    assigned_to_user_id INTEGER,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (category_id) REFERENCES task_categories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS equipment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    instruction_manual_file_name TEXT,
    row_created_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS voice_command_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    command_id TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    raw_transcript TEXT NOT NULL,
    intent TEXT NOT NULL,
    confidence REAL NOT NULL,
    executed INTEGER NOT NULL DEFAULT 0,
    transaction_id TEXT,
    analysis_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def init_db():
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)
        seeded = conn.execute("SELECT value FROM system_meta WHERE key = 'demo_seeded'").fetchone()
        if not seeded:
            _seed_demo_data(conn)
            conn.execute("INSERT INTO system_meta (key, value) VALUES ('demo_seeded', '1')")
        conn.execute(
            "INSERT OR REPLACE INTO system_meta (key, value) VALUES ('db_changed_time', ?)",
            (datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),),
        )


def touch_db_changed(conn: sqlite3.Connection):
    conn.execute(
        "INSERT OR REPLACE INTO system_meta (key, value) VALUES ('db_changed_time', ?)",
        (datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),),
    )


def _seed_demo_data(conn: sqlite3.Connection):
    today = date.today()
    d = lambda offset: (today + timedelta(days=offset)).isoformat()

    # Indian Household Locations
    locations = [
        ("Fridge", "Main refrigerator shelves & vegetable crisper", 0),
        ("Freezer", "Deep freezer compartment (frozen peas, ice cream)", 1),
        ("Ration Almirah", "Dry ration shelf (Atta, Rice, Dal, Sugar)", 0),
        ("Masala Dabba & Oil", "Countertop tadka spices & cooking oils", 0),
        ("Sabzi Tokri", "Room-temp onion, potato, garlic & tomato basket", 0),
        ("Chai & Snacks Shelf", "Tea, biscuits, makhana & namkeen", 0),
    ]
    conn.executemany(
        "INSERT INTO locations (name, description, is_freezer) VALUES (?, ?, ?)", locations
    )

    # Indian Shopping Locations (Kirana, DMart, Quick Commerce, Mandi)
    stores = [
        ("Local Kirana Store", "Neighborhood daily milk, bread & ration store"),
        ("DMart", "Monthly bulk atta, rice, dal & oil shopping"),
        ("Blinkit / Zepto", "10-minute quick grocery delivery"),
        ("Subzi Mandi", "Fresh morning vegetables & fruits"),
    ]
    conn.executemany("INSERT INTO shopping_locations (name, description) VALUES (?, ?)", stores)

    # Quantity Units
    units = [
        ("Piece", "Pieces"),
        ("Packet", "Packets"),
        ("Litre", "Litres"),
        ("Millilitre", "Millilitres"),
        ("Kg", "Kg"),
        ("Gram", "Grams"),
        ("Bottle", "Bottles"),
        ("Jar", "Jars"),
        ("Bunch", "Bunches"),
        ("Dozen", "Dozens"),
    ]
    conn.executemany("INSERT INTO quantity_units (name, name_plural) VALUES (?, ?)", units)

    # Indian Product Groups
    groups = [
        ("Dairy & Paneer (दूध-दही)", "Milk, paneer, dahi, desi ghee, butter"),
        ("Atta, Rice & Dal (राशन)", "Chakki atta, basmati chawal, toor/moong dal"),
        ("Sabzi & Fal (सब्ज़ी-फल)", "Aloo, pyaaz, tamatar, hari mirch, nimbu"),
        ("Masale & Oils (मसाले-तेल)", "Haldi, jeera, garam masala, sarson tel"),
        ("Chai & Nashta (चाय-नाश्ता)", "Chai patti, biscuits, poha, makhana"),
        ("Frozen & Misc", "Frozen matar, papad, achar"),
    ]
    conn.executemany("INSERT INTO product_groups (name, description) VALUES (?, ?)", groups)

    # Products: (name, description, location_id, qu_purchase, qu_stock, group_id, store_id, min_stock, bbd_days, bbd_open, calories)
    products = [
        ("Amul Taaza Milk (Doodh)", "Toned fresh milk pouch (1L)", 1, 3, 3, 1, 1, 2.0, 3, 2, 580),
        ("Fresh Paneer", "Malai paneer block (200g pack)", 1, 2, 2, 1, 3, 2.0, 6, 2, 530),
        ("Fresh Curd (Dahi)", "Thick homemade/dairy dahi tub", 1, 8, 8, 1, 1, 1.0, 5, 3, 240),
        ("Desi Cow Ghee", "Pure bilona cow ghee jar", 4, 8, 8, 1, 2, 1.0, 180, 90, 900),
        ("Aashirvaad Chakki Atta", "Whole wheat chapati flour (5kg/1kg)", 3, 5, 5, 2, 2, 3.0, 120, 60, 3400),
        ("Basmati Rice (Chawal)", "Aged long-grain basmati rice", 3, 5, 5, 2, 2, 2.0, 365, 180, 3500),
        ("Toor Dal (Arhar)", "Unpolished yellow pigeon peas", 3, 5, 5, 2, 2, 1.5, 240, 120, 3300),
        ("Aloo (Potatoes)", "Fresh Pahadi potatoes", 5, 5, 5, 3, 4, 2.0, 14, 14, 770),
        ("Pyaaz (Onions)", "Nashik red onions", 5, 5, 5, 3, 4, 2.0, 21, 21, 400),
        ("Tamatar (Tomatoes)", "Desi ripe red tomatoes", 1, 5, 5, 3, 4, 1.0, 6, 6, 180),
        ("Mustard Oil (Sarson Tel)", "Kachi ghani cold-pressed oil", 4, 3, 3, 4, 2, 1.0, 365, 180, 8840),
        ("Haldi (Turmeric Powder)", "Salem organic turmeric powder", 4, 2, 2, 4, 2, 1.0, 365, 180, 312),
        ("Tata Tea Gold (Chai Patti)", "Assam CTC + long leaf tea", 6, 2, 2, 5, 1, 1.0, 365, 120, 10),
        ("Sugar (Cheeni)", "Refined sulphurless crystal sugar", 3, 5, 5, 2, 2, 1.0, 540, 180, 3870),
        ("Poha (Flattened Rice)", "Medium thick Indori poha", 6, 2, 2, 5, 1, 1.0, 180, 60, 1100),
        ("Green Peas (Frozen Matar)", "Safal sweet green peas", 2, 2, 2, 6, 3, 1.0, 180, 60, 420),
        ("Dhaniya Patta (Coriander)", "Fresh green coriander (hara dhaniya) bunch", 1, 9, 9, 3, 4, 1.0, 4, 4, 23),
        ("Parle-G Biscuits", "Family pack glucose biscuits", 6, 2, 2, 5, 1, 2.0, 180, 14, 450),
        ("Tata Salt (Namak)", "Iodized crystal table salt", 4, 5, 5, 4, 2, 1.0, 730, 365, 0),
        ("Jeera (Cumin Seeds)", "Whole aromatic cumin seeds for tadka", 4, 2, 2, 4, 2, 1.0, 365, 180, 375),
        ("Lal Mirch (Red Chilli Powder)", "Kashmiri & spicy lal mirch powder", 4, 2, 2, 4, 2, 1.0, 365, 180, 282),
        ("Besan (Gram Flour)", "Fine chana dal besan for pakora & kadhi", 3, 5, 5, 2, 2, 1.0, 180, 90, 387),
        ("Garam Masala", "Aromatic roasted whole spice blend", 4, 2, 2, 4, 2, 1.0, 365, 180, 325),
    ]
    conn.executemany(
        """INSERT INTO products
           (name, description, location_id, qu_id_purchase, qu_id_stock, product_group_id,
            shopping_location_id, min_stock_amount, default_best_before_days,
            default_best_before_days_after_open, calories)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        products,
    )

    # Barcodes (Indian EAN-13 style codes)
    barcodes = [
        (1, "8901262010016", 3, 1.0, 1, 56.0, "Amul Taaza 1L"),
        (2, "8901262150026", 2, 1.0, 3, 95.0, "Amul Malai Paneer 200g"),
        (5, "8901725111014", 5, 5.0, 2, 265.0, "Aashirvaad Atta 5kg"),
        (13, "8901052001012", 2, 1.0, 1, 160.0, "Tata Tea Gold 250g"),
        (18, "8901719110016", 2, 1.0, 1, 80.0, "Parle-G Family Pack"),
    ]
    conn.executemany(
        """INSERT INTO product_barcodes (product_id, barcode, qu_id, amount, shopping_location_id, last_price, note)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        barcodes,
    )

    # Stock entries (INR prices, realistic Indian pantry states)
    stock_rows = [
        (1, 1, 1, 2.0, d(1), d(-1), "stk-doodh-1", 56.0, 1, d(0), "Morning chai & coffee milk"),
        (1, 1, 1, 1.0, d(3), d(0), "stk-doodh-2", 56.0, 0, None, "Unopened reserve pouch"),
        (2, 1, 3, 1.0, d(2), d(-2), "stk-paneer-1", 95.0, 0, None, "For tonight Paneer Bhurji"),
        (3, 1, 1, 1.0, d(-1), d(-5), "stk-dahi-1", 45.0, 1, d(-2), "Use for kadhi/paratha"),
        (4, 4, 2, 1.0, d(120), d(-20), "stk-ghee-1", 650.0, 1, d(-15), "500ml glass jar"),
        (5, 3, 2, 5.0, d(90), d(-15), "stk-atta-1", 54.0, 1, d(-10), "Steel atta drum"),
        (6, 3, 2, 4.0, d(240), d(-25), "stk-rice-1", 110.0, 0, None, "India Gate Basmati"),
        (7, 3, 2, 1.0, d(180), d(-20), "stk-dal-1", 165.0, 1, d(-12), "Below min stock (1.5kg)"),
        (8, 5, 4, 3.0, d(10), d(-3), "stk-aloo-1", 35.0, 0, None, None),
        (9, 5, 4, 2.5, d(14), d(-3), "stk-pyaaz-1", 45.0, 0, None, None),
        (10, 1, 4, 1.5, d(3), d(-2), "stk-tamatar-1", 40.0, 0, None, None),
        (11, 4, 2, 2.0, d(280), d(-30), "stk-tel-1", 160.0, 1, d(-15), None),
        (12, 4, 2, 2.0, d(300), d(-40), "stk-haldi-1", 45.0, 1, d(-20), "Inside masala dabba"),
        (13, 6, 1, 1.0, d(220), d(-18), "stk-chai-1", 160.0, 1, d(-10), None),
        (14, 3, 2, 2.0, d(400), d(-35), "stk-sugar-1", 48.0, 1, d(-20), None),
        (15, 6, 1, 2.0, d(140), d(-10), "stk-poha-1", 55.0, 0, None, None),
        (16, 2, 3, 2.0, d(150), d(-12), "stk-matar-1", 110.0, 0, None, None),
        (17, 1, 4, 1.0, d(-2), d(-5), "stk-dhaniya-1", 20.0, 0, None, "Check freshness"),
        (18, 6, 1, 1.0, d(100), d(-8), "stk-parleg-1", 80.0, 1, d(-3), "Below min stock (2 packs)"),
    ]
    conn.executemany(
        """INSERT INTO stock
           (product_id, location_id, shopping_location_id, amount, best_before_date,
            purchased_date, stock_id, price, open, opened_date, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        stock_rows,
    )

    for idx, row in enumerate(stock_rows, start=1):
        conn.execute(
            """INSERT INTO stock_log
               (product_id, amount, best_before_date, purchased_date, stock_id,
                transaction_id, transaction_type, price, location_id, shopping_location_id, note)
               VALUES (?, ?, ?, ?, ?, ?, 'purchase', ?, ?, ?, ?)""",
            (row[0], row[3], row[4], row[5], row[6], f"tx-seed-{idx}", row[7], row[1], row[2], row[10]),
        )

    # Shopping Lists
    conn.execute("INSERT INTO shopping_lists (name, description) VALUES ('Monthly Kirana & Daily', 'Kirana, dairy & subzi mandi list')")
    conn.execute("INSERT INTO shopping_lists (name, description) VALUES ('DMart Bulk Ration', 'Monthly atta, rice, dal & oil')")
    conn.executemany(
        "INSERT INTO shopping_list (shopping_list_id, product_id, note, amount, qu_id) VALUES (?, ?, ?, ?, ?)",
        [
            (1, 7, "Toor Dal running below 1.5kg", 2.0, 5),
            (1, 18, "Evening chai biscuits", 2.0, 2),
        ],
    )

    # Indian Recipes & Ingredients
    recipes = [
        ("Dal Tadka & Jeera Chawal", "Comfort yellow toor dal tempered with desi ghee, pyaaz, tamatar & haldi.", 3, 3),
        ("Aloo Paratha & Dahi", "Crisp stuffed whole-wheat parathas served with chilled dahi & ghee.", 2, 2),
        ("Paneer Bhurji & Roti", "Spiced scrambled malai paneer with onions, tomatoes & fresh phulkas.", 2, 2),
        ("Kanda Poha & Masala Chai", "Morning Indori poha with onions, haldi, and hot elaichi/gold chai.", 2, 2),
    ]
    conn.executemany(
        "INSERT INTO recipes (name, description, base_servings, desired_servings) VALUES (?, ?, ?, ?)",
        recipes,
    )
    recipe_pos = [
        (1, 7, 0.3, 5, "300g Toor Dal"),
        (1, 6, 0.4, 5, "400g Basmati Rice"),
        (1, 4, 0.1, 8, "2 tbsp Desi Ghee"),
        (1, 9, 0.2, 5, "2 medium onions"),
        (1, 10, 0.2, 5, "2 tomatoes"),
        (1, 12, 0.1, 2, "1/2 tsp Haldi"),
        (2, 5, 0.4, 5, "400g Chakki Atta"),
        (2, 8, 0.5, 5, "500g Aloo"),
        (2, 3, 0.5, 8, "Half tub Dahi"),
        (2, 4, 0.1, 8, "Ghee for roasting"),
        (3, 2, 1.0, 2, "1 pack Fresh Paneer"),
        (3, 5, 0.3, 5, "300g Atta for rotis"),
        (3, 9, 0.2, 5, "Onions"),
        (3, 10, 0.2, 5, "Tomatoes"),
        (4, 15, 0.5, 2, "Half pack Poha"),
        (4, 9, 0.15, 5, "Kanda (onions)"),
        (4, 1, 0.3, 3, "Milk for Masala Chai"),
        (4, 13, 0.05, 2, "Chai Patti"),
        (4, 14, 0.05, 5, "Cheeni"),
    ]
    conn.executemany(
        "INSERT INTO recipes_pos (recipe_id, product_id, amount, qu_id, note) VALUES (?, ?, ?, ?, ?)",
        recipe_pos,
    )

    # Meal Plan
    conn.executemany(
        "INSERT INTO meal_plan (day, type, recipe_id, note, recipe_servings) VALUES (?, 'recipe', ?, ?, ?)",
        [
            (d(0), 4, "Morning Nashta & Chai", 2),
            (d(0), 3, "Dinner: Paneer Bhurji & Phulka", 2),
            (d(1), 1, "Lunch: Dal Tadka & Chawal", 3),
            (d(2), 2, "Sunday Breakfast: Aloo Paratha", 2),
        ],
    )

    # Indian Household Chores
    chores = [
        ("Clean Water Purifier (RO Filter)", "Wash sediment pre-filter & sanitize storage tank", "weekly", 14, 1),
        ("Wash Masala Dabba & Gas Stove", "Wipe brass burners and refill spice katoris", "weekly", 7, 1),
        ("Jhadu-Pocha (Sweep & Mop)", "Full home floor sweep and disinfectant mop", "daily", 1, 1),
        ("Fridge & Sabzi Tokri Audit", "Remove wilted greens and wipe vegetable drawers", "weekly", 7, 1),
    ]
    conn.executemany(
        "INSERT INTO chores (name, description, period_type, period_days, rollover) VALUES (?, ?, ?, ?, ?)",
        chores,
    )
    conn.executemany(
        "INSERT INTO chores_log (chore_id, tracked_time, note) VALUES (?, ?, ?)",
        [
            (1, f"{d(-15)}T09:30:00", "Tank flushed & cartridge checked"),
            (2, f"{d(-6)}T18:00:00", "All 7 spice bowls wiped"),
            (3, f"{d(-1)}T08:30:00", "Morning pocha done"),
            (4, f"{d(-8)}T11:00:00", "Checked sabzi basket"),
        ],
    )

    # Batteries
    batteries = [
        ("TV & Set-Top Remote AA Cells", "Living room Smart TV & Tata Play remote", "Living Room", 60),
        ("Kitchen Weighing Scale Cells", "Digital atta/nutrition weighing scale", "Kitchen Counter", 45),
        ("Doorbell & Gas Chimney Sensor", "Main entrance wireless bell", "Main Door", 90),
    ]
    conn.executemany(
        "INSERT INTO batteries (name, description, used_in, charge_interval_days) VALUES (?, ?, ?, ?)",
        batteries,
    )
    conn.executemany(
        "INSERT INTO battery_charge_cycles (battery_id, tracked_time, note) VALUES (?, ?, ?)",
        [
            (1, f"{d(-62)}T10:00:00", "Replaced rechargeable AA pair"),
            (2, f"{d(-20)}T14:00:00", "Charged Eneloop cells"),
            (3, f"{d(-95)}T09:00:00", "Due for recharge"),
        ],
    )

    # Tasks
    conn.executemany(
        "INSERT INTO task_categories (name, description) VALUES (?, ?)",
        [("Ration & Kitchen", "Monthly kirana, spices & veggies"), ("Ghar Maintenance", "RO, LPG, inverter & upkeep")],
    )
    conn.executemany(
        "INSERT INTO tasks (name, description, due_date, done, category_id) VALUES (?, ?, ?, ?, ?)",
        [
            ("Order Monthly DMart Ration", "Atta 10kg, Basmati Rice, Toor Dal & Mustard Oil", d(2), 0, 1),
            ("Book LPG Cylinder Refill", "Indane / HP Gas refill booking before cylinder ends", d(-1), 0, 2),
            ("Dry Roast & Grind Garam Masala", "Fresh batch for masala dabba", d(4), 0, 1),
        ],
    )

    # Equipment
    conn.executemany(
        "INSERT INTO equipment (name, description, instruction_manual_file_name) VALUES (?, ?, ?)",
        [
            ("Preethi Zodiac Mixer Grinder", "750W 3-jar Indian spice & batter mixer", "preethi_zodiac_manual.pdf"),
            ("Prestige Svachh Pressure Cooker", "5L stainless steel whistle pressure cooker", "prestige_cooker_care.pdf"),
            ("Kent Grand+ RO Purifier", "Mineral RO + UV water purifier (12L tank)", "kent_ro_service.pdf"),
        ],
    )
