import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from database import touch_db_changed

EXPOSED_ENTITIES = {
    "products": "products",
    "locations": "locations",
    "shopping_locations": "shopping_locations",
    "quantity_units": "quantity_units",
    "product_groups": "product_groups",
    "product_barcodes": "product_barcodes",
    "stock": "stock",
    "stock_log": "stock_log",
    "shopping_lists": "shopping_lists",
    "shopping_list": "shopping_list",
    "recipes": "recipes",
    "recipes_pos": "recipes_pos",
    "meal_plan": "meal_plan",
    "chores": "chores",
    "chores_log": "chores_log",
    "batteries": "batteries",
    "battery_charge_cycles": "battery_charge_cycles",
    "task_categories": "task_categories",
    "tasks": "tasks",
    "equipment": "equipment",
}


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return dict(row) if row is not None else {}


def _today_str() -> str:
    return date.today().isoformat()


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return date.fromisoformat(val[:10])
    except ValueError:
        return None


def _compute_stock_status(amount: float, min_bbd: Optional[str], due_soon_days: int = 5) -> Dict[str, Any]:
    if amount <= 0:
        return {"status": "out_of_stock", "days_until_best_before": None}
    parsed = _parse_date(min_bbd)
    if not parsed:
        return {"status": "fresh", "days_until_best_before": None}
    delta = (parsed - date.today()).days
    if delta < 0:
        return {"status": "expired", "days_until_best_before": delta}
    if delta == 0:
        return {"status": "overdue", "days_until_best_before": delta}
    if delta <= due_soon_days:
        return {"status": "due_soon", "days_until_best_before": delta}
    return {"status": "fresh", "days_until_best_before": delta}


def get_current_stock(conn: sqlite3.Connection, due_soon_days: int = 5) -> List[Dict[str, Any]]:
    products = conn.execute(
        """SELECT p.*, l.name AS loc_name, l.is_freezer AS loc_is_freezer,
                  q.name AS qu_name, q.name_plural AS qu_name_plural,
                  g.name AS group_name
           FROM products p
           LEFT JOIN locations l ON l.id = p.location_id
           LEFT JOIN quantity_units q ON q.id = p.qu_id_stock
           LEFT JOIN product_groups g ON g.id = p.product_group_id
           WHERE p.active = 1
           ORDER BY p.name ASC"""
    ).fetchall()

    stock_agg = {}
    rows = conn.execute(
        """SELECT product_id,
                  SUM(amount) AS total_amount,
                  SUM(CASE WHEN open = 1 THEN amount ELSE 0 END) AS opened_amount,
                  MIN(CASE WHEN best_before_date IS NOT NULL AND best_before_date != '' THEN best_before_date END) AS next_bbd
           FROM stock
           WHERE amount > 0
           GROUP BY product_id"""
    ).fetchall()
    for r in rows:
        stock_agg[r["product_id"]] = dict(r)

    result: List[Dict[str, Any]] = []
    for p in products:
        pid = p["id"]
        agg = stock_agg.get(pid)
        if not agg or (agg["total_amount"] or 0) <= 0:
            continue
        amount = round(float(agg["total_amount"]), 3)
        opened = round(float(agg["opened_amount"] or 0), 3)
        bbd = agg["next_bbd"]
        status_info = _compute_stock_status(amount, bbd, due_soon_days)
        product_dict = {
            k: p[k]
            for k in p.keys()
            if k not in ("loc_name", "loc_is_freezer", "qu_name", "qu_name_plural", "group_name")
        }
        result.append(
            {
                "product_id": pid,
                "amount": amount,
                "amount_aggregated": amount,
                "amount_opened": opened,
                "amount_opened_aggregated": opened,
                "best_before_date": bbd,
                "is_aggregated_amount": False,
                "product": product_dict,
                "location": {"id": p["location_id"], "name": p["loc_name"], "is_freezer": p["loc_is_freezer"] or 0},
                "quantity_unit_stock": {
                    "id": p["qu_id_stock"],
                    "name": p["qu_name"],
                    "name_plural": p["qu_name_plural"],
                },
                "product_group": (
                    {"id": p["product_group_id"], "name": p["group_name"]}
                    if p["product_group_id"]
                    else None
                ),
                **status_info,
            }
        )
    return result


def get_volatile_stock(conn: sqlite3.Connection, due_soon_days: int = 5) -> Dict[str, Any]:
    current = get_current_stock(conn, due_soon_days=due_soon_days)
    due_products = []
    overdue_products = []
    expired_products = []

    for item in current:
        st = item["status"]
        if st == "due_soon":
            due_products.append(item)
        elif st == "overdue":
            overdue_products.append(item)
        elif st == "expired":
            expired_products.append(item)

    # Missing products (below min_stock_amount)
    missing_products = []
    stock_by_pid = {item["product_id"]: item["amount"] for item in current}
    all_products = conn.execute("SELECT id, name, min_stock_amount FROM products WHERE active = 1 AND min_stock_amount > 0").fetchall()
    for p in all_products:
        in_stock = stock_by_pid.get(p["id"], 0.0)
        if in_stock < p["min_stock_amount"]:
            missing_products.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "amount_missing": round(p["min_stock_amount"] - in_stock, 3),
                    "is_partly_in_stock": in_stock > 0,
                }
            )

    return {
        "due_products": due_products,
        "overdue_products": overdue_products,
        "expired_products": expired_products,
        "missing_products": missing_products,
    }


def get_product_details(conn: sqlite3.Connection, product_id: int) -> Dict[str, Any]:
    product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not product:
        raise ValueError(f"Product {product_id} not found")

    barcodes = [
        dict(r)
        for r in conn.execute("SELECT * FROM product_barcodes WHERE product_id = ?", (product_id,)).fetchall()
    ]
    entries = [
        dict(r)
        for r in conn.execute(
            """SELECT s.*, l.name AS location_name
               FROM stock s
               LEFT JOIN locations l ON l.id = s.location_id
               WHERE s.product_id = ? AND s.amount > 0
               ORDER BY COALESCE(s.best_before_date, '9999-12-31') ASC, s.id ASC""",
            (product_id,),
        ).fetchall()
    ]

    stock_amount = round(sum(e["amount"] for e in entries), 3)
    stock_opened = round(sum(e["amount"] for e in entries if e["open"] == 1), 3)
    stock_value = round(sum((e["price"] or 0) * e["amount"] for e in entries), 2)
    next_due = next((e["best_before_date"] for e in entries if e["best_before_date"]), None)

    last_purchase = conn.execute(
        """SELECT purchased_date, price FROM stock_log
           WHERE product_id = ? AND transaction_type = 'purchase' AND undone = 0
           ORDER BY id DESC LIMIT 1""",
        (product_id,),
    ).fetchone()
    last_used = conn.execute(
        """SELECT used_date FROM stock_log
           WHERE product_id = ? AND transaction_type = 'consume' AND undone = 0
           ORDER BY id DESC LIMIT 1""",
        (product_id,),
    ).fetchone()
    avg_price_row = conn.execute(
        """SELECT AVG(price) AS avg_p FROM stock_log
           WHERE product_id = ? AND price IS NOT NULL AND undone = 0""",
        (product_id,),
    ).fetchone()

    loc = conn.execute("SELECT * FROM locations WHERE id = ?", (product["location_id"],)).fetchone()
    qu_stock = conn.execute("SELECT * FROM quantity_units WHERE id = ?", (product["qu_id_stock"],)).fetchone()
    qu_purch = conn.execute("SELECT * FROM quantity_units WHERE id = ?", (product["qu_id_purchase"],)).fetchone()

    return {
        "product": dict(product),
        "product_barcodes": barcodes,
        "last_purchased": last_purchase["purchased_date"] if last_purchase else None,
        "last_used": last_used["used_date"] if last_used else None,
        "stock_amount": stock_amount,
        "stock_amount_opened": stock_opened,
        "stock_value": stock_value,
        "default_quantity_unit_purchase": dict(qu_purch) if qu_purch else None,
        "quantity_unit_stock": dict(qu_stock) if qu_stock else None,
        "location": dict(loc) if loc else None,
        "next_due_date": next_due,
        "last_price": last_purchase["price"] if last_purchase else None,
        "avg_price": round(avg_price_row["avg_p"], 2) if avg_price_row and avg_price_row["avg_p"] else None,
        "stock_entries": entries,
    }


def add_product_stock(
    conn: sqlite3.Connection,
    product_id: int,
    amount: float,
    best_before_date: Optional[str] = None,
    price: Optional[float] = None,
    location_id: Optional[int] = None,
    shopping_location_id: Optional[int] = None,
    transaction_type: str = "purchase",
    note: Optional[str] = None,
) -> Dict[str, Any]:
    if amount <= 0:
        raise ValueError("Amount must be > 0")
    product = conn.execute("SELECT * FROM products WHERE id = ? AND active = 1", (product_id,)).fetchone()
    if not product:
        raise ValueError(f"Product {product_id} does not exist or is inactive")

    resolved_loc = location_id or product["location_id"]
    resolved_shop = shopping_location_id or product["shopping_location_id"]
    if not best_before_date:
        if product["default_best_before_days"] == -1:
            best_before_date = "2999-12-31"
        elif product["default_best_before_days"] > 0:
            best_before_date = (date.today() + timedelta(days=product["default_best_before_days"])).isoformat()

    purchased_date = _today_str()
    stock_id = str(uuid.uuid4())[:12]
    tx_id = f"tx-{uuid.uuid4().hex[:12]}"

    conn.execute(
        """INSERT INTO stock
           (product_id, location_id, shopping_location_id, amount, best_before_date,
            purchased_date, stock_id, price, open, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)""",
        (product_id, resolved_loc, resolved_shop, amount, best_before_date, purchased_date, stock_id, price, note),
    )

    cur = conn.execute(
        """INSERT INTO stock_log
           (product_id, amount, best_before_date, purchased_date, stock_id,
            transaction_id, transaction_type, price, location_id, shopping_location_id, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            product_id,
            amount,
            best_before_date,
            purchased_date,
            stock_id,
            tx_id,
            transaction_type,
            price,
            resolved_loc,
            resolved_shop,
            note,
        ),
    )
    touch_db_changed(conn)
    log_row = conn.execute(
        "SELECT sl.*, p.name AS product_name FROM stock_log sl JOIN products p ON p.id = sl.product_id WHERE sl.id = ?",
        (cur.lastrowid,),
    ).fetchone()
    return {"transaction_id": tx_id, "stock_log": dict(log_row)}


def consume_product_stock(
    conn: sqlite3.Connection,
    product_id: int,
    amount: float,
    spoiled: bool = False,
    location_id: Optional[int] = None,
    note: Optional[str] = None,
) -> Dict[str, Any]:
    if amount <= 0:
        raise ValueError("Amount must be > 0")
    product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not product:
        raise ValueError(f"Product {product_id} not found")

    query = """SELECT * FROM stock WHERE product_id = ? AND amount > 0"""
    params: List[Any] = [product_id]
    if location_id:
        query += " AND location_id = ?"
        params.append(location_id)
    # Grocy FIFO: opened first, then earliest best_before_date, then purchased_date
    query += " ORDER BY open DESC, COALESCE(best_before_date, '9999-12-31') ASC, purchased_date ASC, id ASC"

    entries = conn.execute(query, params).fetchall()
    total_available = sum(e["amount"] for e in entries)
    if total_available < amount - 1e-6:
        raise ValueError(f"Not enough stock for {product['name']} (available {round(total_available, 2)}, requested {amount})")

    remaining = amount
    tx_id = f"tx-{uuid.uuid4().hex[:12]}"
    last_log_id = None
    today = _today_str()

    for entry in entries:
        if remaining <= 1e-9:
            break
        take = min(entry["amount"], remaining)
        new_amt = round(entry["amount"] - take, 4)
        if new_amt <= 1e-6:
            conn.execute("DELETE FROM stock WHERE id = ?", (entry["id"],))
        else:
            conn.execute("UPDATE stock SET amount = ? WHERE id = ?", (new_amt, entry["id"]))

        cur = conn.execute(
            """INSERT INTO stock_log
               (product_id, amount, best_before_date, purchased_date, used_date, spoiled,
                stock_id, transaction_id, transaction_type, price, location_id, note)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'consume', ?, ?, ?)""",
            (
                product_id,
                -round(take, 4),
                entry["best_before_date"],
                entry["purchased_date"],
                today,
                1 if spoiled else 0,
                entry["stock_id"],
                tx_id,
                entry["price"],
                entry["location_id"],
                note,
            ),
        )
        last_log_id = cur.lastrowid
        remaining = round(remaining - take, 4)

    touch_db_changed(conn)
    log_row = conn.execute(
        "SELECT sl.*, p.name AS product_name FROM stock_log sl JOIN products p ON p.id = sl.product_id WHERE sl.id = ?",
        (last_log_id,),
    ).fetchone()
    return {"transaction_id": tx_id, "stock_log": dict(log_row)}


def open_product_stock(
    conn: sqlite3.Connection, product_id: int, amount: float = 1.0, note: Optional[str] = None
) -> Dict[str, Any]:
    if amount <= 0:
        raise ValueError("Amount must be > 0")
    product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not product:
        raise ValueError(f"Product {product_id} not found")

    entries = conn.execute(
        """SELECT * FROM stock WHERE product_id = ? AND open = 0 AND amount > 0
           ORDER BY COALESCE(best_before_date, '9999-12-31') ASC, id ASC""",
        (product_id,),
    ).fetchall()
    total_unopened = sum(e["amount"] for e in entries)
    if total_unopened < amount - 1e-6:
        raise ValueError(f"Not enough unopened stock for {product['name']}")

    remaining = amount
    tx_id = f"tx-{uuid.uuid4().hex[:12]}"
    today = _today_str()
    after_open_days = product["default_best_before_days_after_open"] or 0

    for entry in entries:
        if remaining <= 1e-9:
            break
        take = min(entry["amount"], remaining)
        new_bbd = entry["best_before_date"]
        if after_open_days > 0:
            candidate_bbd = (date.today() + timedelta(days=after_open_days)).isoformat()
            if not new_bbd or candidate_bbd < new_bbd:
                new_bbd = candidate_bbd

        if abs(take - entry["amount"]) <= 1e-6:
            conn.execute(
                "UPDATE stock SET open = 1, opened_date = ?, best_before_date = ? WHERE id = ?",
                (today, new_bbd, entry["id"]),
            )
            opened_stock_id = entry["stock_id"]
        else:
            conn.execute(
                "UPDATE stock SET amount = ? WHERE id = ?",
                (round(entry["amount"] - take, 4), entry["id"]),
            )
            opened_stock_id = str(uuid.uuid4())[:12]
            conn.execute(
                """INSERT INTO stock
                   (product_id, location_id, shopping_location_id, amount, best_before_date,
                    purchased_date, stock_id, price, open, opened_date, note)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                (
                    product_id,
                    entry["location_id"],
                    entry["shopping_location_id"],
                    take,
                    new_bbd,
                    entry["purchased_date"],
                    opened_stock_id,
                    entry["price"],
                    today,
                    note or entry["note"],
                ),
            )

        conn.execute(
            """INSERT INTO stock_log
               (product_id, amount, best_before_date, purchased_date, stock_id,
                transaction_id, transaction_type, price, location_id, note)
               VALUES (?, ?, ?, ?, ?, ?, 'product-opened', ?, ?, ?)""",
            (product_id, take, new_bbd, entry["purchased_date"], opened_stock_id, tx_id, entry["price"], entry["location_id"], note),
        )
        remaining = round(remaining - take, 4)

    touch_db_changed(conn)
    return {"transaction_id": tx_id}


def transfer_product_stock(
    conn: sqlite3.Connection,
    product_id: int,
    amount: float,
    location_id_from: int,
    location_id_to: int,
    note: Optional[str] = None,
) -> Dict[str, Any]:
    if amount <= 0:
        raise ValueError("Amount must be > 0")
    entries = conn.execute(
        """SELECT * FROM stock WHERE product_id = ? AND location_id = ? AND amount > 0
           ORDER BY COALESCE(best_before_date, '9999-12-31') ASC, id ASC""",
        (product_id, location_id_from),
    ).fetchall()
    avail = sum(e["amount"] for e in entries)
    if avail < amount - 1e-6:
        raise ValueError("Not enough stock at source location to transfer")

    tx_id = f"tx-{uuid.uuid4().hex[:12]}"
    remaining = amount
    for entry in entries:
        if remaining <= 1e-9:
            break
        take = min(entry["amount"], remaining)
        if abs(take - entry["amount"]) <= 1e-6:
            conn.execute("UPDATE stock SET location_id = ? WHERE id = ?", (location_id_to, entry["id"]))
        else:
            conn.execute("UPDATE stock SET amount = ? WHERE id = ?", (round(entry["amount"] - take, 4), entry["id"]))
            conn.execute(
                """INSERT INTO stock
                   (product_id, location_id, shopping_location_id, amount, best_before_date,
                    purchased_date, stock_id, price, open, opened_date, note)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    product_id,
                    location_id_to,
                    entry["shopping_location_id"],
                    take,
                    entry["best_before_date"],
                    entry["purchased_date"],
                    str(uuid.uuid4())[:12],
                    entry["price"],
                    entry["open"],
                    entry["opened_date"],
                    note or entry["note"],
                ),
            )
        conn.execute(
            """INSERT INTO stock_log
               (product_id, amount, best_before_date, purchased_date, stock_id,
                transaction_id, transaction_type, location_id, note)
               VALUES (?, ?, ?, ?, ?, ?, 'transfer_from', ?, ?)""",
            (product_id, -take, entry["best_before_date"], entry["purchased_date"], entry["stock_id"], tx_id, location_id_from, note),
        )
        conn.execute(
            """INSERT INTO stock_log
               (product_id, amount, best_before_date, purchased_date, stock_id,
                transaction_id, transaction_type, location_id, note)
               VALUES (?, ?, ?, ?, ?, ?, 'transfer_to', ?, ?)""",
            (product_id, take, entry["best_before_date"], entry["purchased_date"], entry["stock_id"], tx_id, location_id_to, note),
        )
        remaining = round(remaining - take, 4)

    touch_db_changed(conn)
    return {"transaction_id": tx_id}


def inventory_product_stock(
    conn: sqlite3.Connection,
    product_id: int,
    new_amount: float,
    best_before_date: Optional[str] = None,
    location_id: Optional[int] = None,
    note: Optional[str] = None,
) -> Dict[str, Any]:
    if new_amount < 0:
        raise ValueError("new_amount cannot be negative")
    details = get_product_details(conn, product_id)
    current = details["stock_amount"]
    diff = round(new_amount - current, 4)
    if abs(diff) <= 1e-6:
        return {"transaction_id": "tx-noop", "diff": 0}
    if diff > 0:
        res = add_product_stock(
            conn,
            product_id,
            diff,
            best_before_date=best_before_date,
            location_id=location_id,
            transaction_type="inventory-correction",
            note=note or "Inventory count adjustment",
        )
        return {"transaction_id": res["transaction_id"], "diff": diff}
    else:
        res = consume_product_stock(
            conn,
            product_id,
            abs(diff),
            location_id=location_id,
            note=note or "Inventory count adjustment",
        )
        return {"transaction_id": res["transaction_id"], "diff": diff}


def undo_stock_transaction(conn: sqlite3.Connection, transaction_id: str) -> Dict[str, Any]:
    logs = conn.execute(
        "SELECT * FROM stock_log WHERE transaction_id = ? AND undone = 0 ORDER BY id DESC",
        (transaction_id,),
    ).fetchall()
    if not logs:
        raise ValueError(f"Transaction {transaction_id} not found or already undone")

    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    for log in logs:
        ttype = log["transaction_type"]
        if ttype in ("purchase", "inventory-correction", "self-production"):
            # Remove stock added by this stock_id
            existing = conn.execute("SELECT * FROM stock WHERE stock_id = ?", (log["stock_id"],)).fetchone()
            if existing:
                new_amt = round(existing["amount"] - log["amount"], 4)
                if new_amt <= 1e-6:
                    conn.execute("DELETE FROM stock WHERE id = ?", (existing["id"],))
                else:
                    conn.execute("UPDATE stock SET amount = ? WHERE id = ?", (new_amt, existing["id"]))
        elif ttype == "consume":
            # Restore consumed amount
            existing = conn.execute("SELECT * FROM stock WHERE stock_id = ?", (log["stock_id"],)).fetchone()
            restore_amt = abs(log["amount"])
            if existing:
                conn.execute(
                    "UPDATE stock SET amount = ? WHERE id = ?",
                    (round(existing["amount"] + restore_amt, 4), existing["id"]),
                )
            else:
                product = conn.execute("SELECT location_id FROM products WHERE id = ?", (log["product_id"],)).fetchone()
                loc_id = log["location_id"] or (product["location_id"] if product else 1)
                conn.execute(
                    """INSERT INTO stock
                       (product_id, location_id, amount, best_before_date, purchased_date,
                        stock_id, price, open, note)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)""",
                    (
                        log["product_id"],
                        loc_id,
                        restore_amt,
                        log["best_before_date"],
                        log["purchased_date"] or _today_str(),
                        log["stock_id"],
                        log["price"],
                        "Restored via undo",
                    ),
                )
        elif ttype == "product-opened":
            conn.execute("UPDATE stock SET open = 0, opened_date = NULL WHERE stock_id = ?", (log["stock_id"],))

        conn.execute(
            "UPDATE stock_log SET undone = 1, undone_timestamp = ? WHERE id = ?",
            (now, log["id"]),
        )

    touch_db_changed(conn)
    return {"undone": True, "transaction_id": transaction_id}


def get_recipes_fulfillment(conn: sqlite3.Connection, recipe_id: Optional[int] = None) -> List[Dict[str, Any]]:
    current_stock = {i["product_id"]: i["amount"] for i in get_current_stock(conn)}
    shopping_amounts: Dict[int, float] = {}
    for row in conn.execute("SELECT product_id, SUM(amount) AS amt FROM shopping_list WHERE done = 0 AND product_id IS NOT NULL GROUP BY product_id"):
        shopping_amounts[row["product_id"]] = float(row["amt"] or 0)

    sql = "SELECT * FROM recipes"
    params: List[Any] = []
    if recipe_id is not None:
        sql += " WHERE id = ?"
        params.append(recipe_id)
    recipes = conn.execute(sql, params).fetchall()

    results = []
    for rec in recipes:
        pos_rows = conn.execute(
            """SELECT rp.*, p.name AS product_name, q.name AS qu_name
               FROM recipes_pos rp
               JOIN products p ON p.id = rp.product_id
               LEFT JOIN quantity_units q ON q.id = COALESCE(rp.qu_id, p.qu_id_stock)
               WHERE rp.recipe_id = ?""",
            (rec["id"],),
        ).fetchall()

        missing_count = 0
        missing_with_sl = 0
        total_cost = 0.0
        ingredients = []
        scale = (rec["desired_servings"] or 1) / max(rec["base_servings"] or 1, 1)

        for pos in pos_rows:
            needed = round(pos["amount"] * scale, 3)
            in_stock = current_stock.get(pos["product_id"], 0.0)
            in_sl = shopping_amounts.get(pos["product_id"], 0.0)
            missing = max(0.0, round(needed - in_stock, 3))
            fulfilled = missing <= 1e-6
            if not fulfilled:
                missing_count += 1
                if in_stock + in_sl < needed - 1e-6:
                    missing_with_sl += 1

            avg_p = conn.execute(
                "SELECT AVG(price) AS p FROM stock_log WHERE product_id = ? AND price IS NOT NULL AND undone = 0",
                (pos["product_id"],),
            ).fetchone()
            if avg_p and avg_p["p"]:
                total_cost += avg_p["p"] * needed

            ingredients.append(
                {
                    "id": pos["id"],
                    "recipe_id": rec["id"],
                    "product_id": pos["product_id"],
                    "product_name": pos["product_name"],
                    "amount": needed,
                    "qu_id": pos["qu_id"],
                    "qu_name": pos["qu_name"],
                    "note": pos["note"],
                    "stock_amount": round(in_stock, 3),
                    "missing_amount": missing,
                    "need_fulfilled": fulfilled,
                }
            )

        results.append(
            {
                "recipe_id": rec["id"],
                "recipe": dict(rec),
                "need_fulfilled": missing_count == 0,
                "need_fulfilled_with_shopping_list": missing_with_sl == 0,
                "missing_products_count": missing_count,
                "total_ingredients_count": len(ingredients),
                "costs": round(total_cost, 2),
                "ingredients": ingredients,
            }
        )
    return results


def get_chores_status(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    chores = conn.execute("SELECT * FROM chores ORDER BY id ASC").fetchall()
    now = datetime.now()
    out = []
    for c in chores:
        last = conn.execute(
            "SELECT tracked_time FROM chores_log WHERE chore_id = ? AND undone = 0 ORDER BY tracked_time DESC LIMIT 1",
            (c["id"],),
        ).fetchone()
        last_time = last["tracked_time"] if last else None
        next_time = None
        is_due = False
        is_overdue = False
        days = c["period_days"] or 7
        if last_time:
            try:
                dt = datetime.fromisoformat(last_time[:19])
                nxt = dt + timedelta(days=days)
                next_time = nxt.isoformat(timespec="seconds")
                is_overdue = nxt.date() < now.date()
                is_due = nxt.date() <= now.date()
            except ValueError:
                pass
        else:
            is_due = True
            next_time = now.isoformat(timespec="seconds")

        out.append(
            {
                "chore_id": c["id"],
                "chore_name": c["name"],
                "description": c["description"],
                "period_type": c["period_type"],
                "period_days": days,
                "last_tracked_time": last_time,
                "track_date_only": True,
                "next_estimated_execution_time": next_time,
                "is_due": is_due,
                "is_overdue": is_overdue,
            }
        )
    return out


def get_batteries_status(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    batteries = conn.execute("SELECT * FROM batteries ORDER BY id ASC").fetchall()
    now = datetime.now()
    out = []
    for b in batteries:
        last = conn.execute(
            "SELECT tracked_time FROM battery_charge_cycles WHERE battery_id = ? AND undone = 0 ORDER BY tracked_time DESC LIMIT 1",
            (b["id"],),
        ).fetchone()
        last_time = last["tracked_time"] if last else None
        next_time = None
        is_due = False
        if last_time:
            try:
                dt = datetime.fromisoformat(last_time[:19])
                nxt = dt + timedelta(days=b["charge_interval_days"] or 30)
                next_time = nxt.isoformat(timespec="seconds")
                is_due = nxt.date() <= now.date()
            except ValueError:
                pass
        else:
            is_due = True
        out.append(
            {
                "battery_id": b["id"],
                "battery_name": b["name"],
                "used_in": b["used_in"],
                "charge_interval_days": b["charge_interval_days"],
                "last_tracked_time": last_time,
                "next_estimated_charge_time": next_time,
                "is_due": is_due,
            }
        )
    return out
