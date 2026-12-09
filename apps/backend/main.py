import os
import json
import sys
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel

# Ensure local imports work regardless of working directory
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import grocy_service
import rea_engine
import whisper_service
from database import db_session, init_db, touch_db_changed


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Grocy Studio API",
    description="High-end Grocy-compatible household ERP + Whisper Voice + REA Provenance Engine",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_env = os.environ.get("CORS_ORIGINS", "*").strip()
allow_origins = [o.strip() for o in cors_origins_env.split(",") if o.strip()] if cors_origins_env != "*" else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"error_message": str(exc)})


# --- Request Models ---


class AddStockRequest(BaseModel):
    amount: float
    best_before_date: Optional[str] = None
    price: Optional[float] = None
    location_id: Optional[int] = None
    shopping_location_id: Optional[int] = None
    transaction_type: str = "purchase"
    note: Optional[str] = None


class ConsumeStockRequest(BaseModel):
    amount: float
    spoiled: bool = False
    location_id: Optional[int] = None
    note: Optional[str] = None


class OpenStockRequest(BaseModel):
    amount: float = 1.0
    note: Optional[str] = None


class TransferStockRequest(BaseModel):
    amount: float
    location_id_from: int
    location_id_to: int
    note: Optional[str] = None


class InventoryStockRequest(BaseModel):
    new_amount: float
    best_before_date: Optional[str] = None
    location_id: Optional[int] = None
    note: Optional[str] = None


class ShoppingListActionRequest(BaseModel):
    list_id: int = 1


class ShoppingListProductRequest(BaseModel):
    product_id: int
    amount: float = 1.0
    list_id: int = 1
    note: Optional[str] = None


class ExecuteChoreRequest(BaseModel):
    note: Optional[str] = None
    tracked_time: Optional[str] = None


class ChargeBatteryRequest(BaseModel):
    note: Optional[str] = None
    tracked_time: Optional[str] = None


class VoiceTextRequest(BaseModel):
    transcript: str
    source: str = "text_command"
    language: str = "en"
    force: bool = False


# --- System Routes ---


@app.get("/")
def root_info():
    return {
        "status": "ok",
        "service": "Grocy Studio API",
        "docs": "/docs",
        "health": "/api/health",
        "endpoints": {
            "stock": "/api/stock",
            "volatile": "/api/stock/volatile",
            "voice_status": "/api/voice/status",
            "rea_system_map": "/api/rea/system-map",
        },
    }


@app.get("/health")
@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "grocy-studio-backend"}


@app.get("/api/system/info")
def system_info():
    return {
        "grocy_version": {"Version": "4.x-studio", "ReleaseDate": "2026-12-09"},
        "php_version": f"Python {sys.version.split()[0]} (FastAPI)",
        "sqlite_version": "3.x",
        "os": sys.platform,
        "client_modes": ["web", "pwa", "expo-mobile"],
    }


@app.get("/api/system/db-changed-time")
def db_changed_time():
    with db_session() as conn:
        row = conn.execute("SELECT value FROM system_meta WHERE key = 'db_changed_time'").fetchone()
        return {"changed_time": row["value"] if row else datetime.utcnow().isoformat() + "Z"}


@app.get("/api/system/config")
def system_config():
    return {
        "CURRENCY": "INR",
        "FEATURE_FLAG_STOCK": True,
        "FEATURE_FLAG_SHOPPINGLIST": True,
        "FEATURE_FLAG_RECIPES": True,
        "FEATURE_FLAG_CHORES": True,
        "FEATURE_FLAG_TASKS": True,
        "FEATURE_FLAG_BATTERIES": True,
        "FEATURE_FLAG_EQUIPMENT": True,
        "FEATURE_FLAG_CALENDAR": True,
        "FEATURE_FLAG_WHISPER_VOICE": True,
        "FEATURE_FLAG_REA_PROVENANCE": True,
    }


@app.get("/api/system/time")
def system_time():
    now = datetime.now()
    return {"timezone": "local", "time_local": now.isoformat(timespec="seconds"), "time_utc": datetime.utcnow().isoformat(timespec="seconds") + "Z"}


# --- Stock Routes ---


@app.get("/api/stock")
def get_stock(due_soon_days: int = 5):
    with db_session() as conn:
        return grocy_service.get_current_stock(conn, due_soon_days=due_soon_days)


@app.get("/api/stock/volatile")
def get_volatile(due_soon_days: int = 5):
    with db_session() as conn:
        return grocy_service.get_volatile_stock(conn, due_soon_days=due_soon_days)


@app.get("/api/stock/products/{product_id}")
def get_product_details(product_id: int):
    with db_session() as conn:
        return grocy_service.get_product_details(conn, product_id)


@app.get("/api/stock/products/{product_id}/entries")
def get_product_entries(product_id: int):
    with db_session() as conn:
        return grocy_service.get_product_details(conn, product_id)["stock_entries"]


@app.get("/api/stock/products/{product_id}/price-history")
def get_product_price_history(product_id: int):
    with db_session() as conn:
        rows = conn.execute(
            """SELECT purchased_date AS date, price, shopping_location_id
               FROM stock_log
               WHERE product_id = ? AND price IS NOT NULL AND undone = 0
               ORDER BY purchased_date ASC""",
            (product_id,),
        ).fetchall()
        return [dict(r) for r in rows]


@app.post("/api/stock/products/{product_id}/add")
def add_product_stock(product_id: int, body: AddStockRequest):
    with db_session() as conn:
        return grocy_service.add_product_stock(
            conn,
            product_id,
            body.amount,
            best_before_date=body.best_before_date,
            price=body.price,
            location_id=body.location_id,
            shopping_location_id=body.shopping_location_id,
            transaction_type=body.transaction_type,
            note=body.note,
        )


@app.post("/api/stock/products/{product_id}/consume")
def consume_product_stock(product_id: int, body: ConsumeStockRequest):
    with db_session() as conn:
        return grocy_service.consume_product_stock(
            conn, product_id, body.amount, spoiled=body.spoiled, location_id=body.location_id, note=body.note
        )


@app.post("/api/stock/products/{product_id}/open")
def open_product_stock(product_id: int, body: OpenStockRequest):
    with db_session() as conn:
        return grocy_service.open_product_stock(conn, product_id, body.amount, note=body.note)


@app.post("/api/stock/products/{product_id}/transfer")
def transfer_product_stock(product_id: int, body: TransferStockRequest):
    with db_session() as conn:
        return grocy_service.transfer_product_stock(
            conn, product_id, body.amount, body.location_id_from, body.location_id_to, note=body.note
        )


@app.post("/api/stock/products/{product_id}/inventory")
def inventory_product_stock(product_id: int, body: InventoryStockRequest):
    with db_session() as conn:
        return grocy_service.inventory_product_stock(
            conn, product_id, body.new_amount, best_before_date=body.best_before_date, location_id=body.location_id, note=body.note
        )


@app.get("/api/stock/products/by-barcode/{barcode}")
def get_by_barcode(barcode: str):
    with db_session() as conn:
        row = conn.execute("SELECT product_id FROM product_barcodes WHERE barcode = ?", (barcode,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"No product mapped to barcode '{barcode}'")
        return grocy_service.get_product_details(conn, row["product_id"])


@app.post("/api/stock/products/by-barcode/{barcode}/add")
def add_by_barcode(barcode: str, body: AddStockRequest):
    with db_session() as conn:
        row = conn.execute("SELECT product_id FROM product_barcodes WHERE barcode = ?", (barcode,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"No product mapped to barcode '{barcode}'")
        return grocy_service.add_product_stock(conn, row["product_id"], body.amount, best_before_date=body.best_before_date, price=body.price)


@app.post("/api/stock/products/by-barcode/{barcode}/consume")
def consume_by_barcode(barcode: str, body: ConsumeStockRequest):
    with db_session() as conn:
        row = conn.execute("SELECT product_id FROM product_barcodes WHERE barcode = ?", (barcode,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"No product mapped to barcode '{barcode}'")
        return grocy_service.consume_product_stock(conn, row["product_id"], body.amount, spoiled=body.spoiled)


@app.post("/api/stock/transactions/{transaction_id}/undo")
def undo_transaction(transaction_id: str):
    with db_session() as conn:
        return grocy_service.undo_stock_transaction(conn, transaction_id)


# --- Shopping List Routes ---


@app.post("/api/stock/shoppinglist/add-missing-products")
def shoppinglist_add_missing(body: ShoppingListActionRequest):
    with db_session() as conn:
        volatile = grocy_service.get_volatile_stock(conn)
        added = 0
        for item in volatile["missing_products"]:
            existing = conn.execute(
                "SELECT * FROM shopping_list WHERE shopping_list_id = ? AND product_id = ? AND done = 0",
                (body.list_id, item["id"]),
            ).fetchone()
            if existing:
                if existing["amount"] < item["amount_missing"]:
                    conn.execute("UPDATE shopping_list SET amount = ? WHERE id = ?", (item["amount_missing"], existing["id"]))
            else:
                prod = conn.execute("SELECT qu_id_purchase FROM products WHERE id = ?", (item["id"],)).fetchone()
                conn.execute(
                    "INSERT INTO shopping_list (shopping_list_id, product_id, amount, qu_id) VALUES (?, ?, ?, ?)",
                    (body.list_id, item["id"], item["amount_missing"], prod["qu_id_purchase"] if prod else 1),
                )
                added += 1
        touch_db_changed(conn)
        return {"added": added}


@app.post("/api/stock/shoppinglist/add-overdue-products")
def shoppinglist_add_overdue(body: ShoppingListActionRequest):
    with db_session() as conn:
        volatile = grocy_service.get_volatile_stock(conn)
        added = 0
        for item in volatile["overdue_products"]:
            pid = item["product_id"]
            existing = conn.execute(
                "SELECT id FROM shopping_list WHERE shopping_list_id = ? AND product_id = ? AND done = 0",
                (body.list_id, pid),
            ).fetchone()
            if not existing:
                conn.execute(
                    "INSERT INTO shopping_list (shopping_list_id, product_id, amount, qu_id) VALUES (?, ?, 1, ?)",
                    (body.list_id, pid, item["product"]["qu_id_purchase"]),
                )
                added += 1
        touch_db_changed(conn)
        return {"added": added}


@app.post("/api/stock/shoppinglist/add-expired-products")
def shoppinglist_add_expired(body: ShoppingListActionRequest):
    with db_session() as conn:
        volatile = grocy_service.get_volatile_stock(conn)
        added = 0
        for item in volatile["expired_products"]:
            pid = item["product_id"]
            existing = conn.execute(
                "SELECT id FROM shopping_list WHERE shopping_list_id = ? AND product_id = ? AND done = 0",
                (body.list_id, pid),
            ).fetchone()
            if not existing:
                conn.execute(
                    "INSERT INTO shopping_list (shopping_list_id, product_id, amount, qu_id) VALUES (?, ?, 1, ?)",
                    (body.list_id, pid, item["product"]["qu_id_purchase"]),
                )
                added += 1
        touch_db_changed(conn)
        return {"added": added}


@app.post("/api/stock/shoppinglist/add-product")
def shoppinglist_add_product(body: ShoppingListProductRequest):
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM shopping_list WHERE shopping_list_id = ? AND product_id = ? AND done = 0",
            (body.list_id, body.product_id),
        ).fetchone()
        if existing:
            conn.execute("UPDATE shopping_list SET amount = amount + ? WHERE id = ?", (body.amount, existing["id"]))
            item_id = existing["id"]
        else:
            prod = conn.execute("SELECT qu_id_purchase FROM products WHERE id = ?", (body.product_id,)).fetchone()
            cur = conn.execute(
                "INSERT INTO shopping_list (shopping_list_id, product_id, note, amount, qu_id) VALUES (?, ?, ?, ?, ?)",
                (body.list_id, body.product_id, body.note, body.amount, prod["qu_id_purchase"] if prod else 1),
            )
            item_id = cur.lastrowid
        touch_db_changed(conn)
        return {"id": item_id}


@app.post("/api/stock/shoppinglist/remove-product")
def shoppinglist_remove_product(body: ShoppingListProductRequest):
    with db_session() as conn:
        conn.execute(
            "DELETE FROM shopping_list WHERE shopping_list_id = ? AND product_id = ?",
            (body.list_id, body.product_id),
        )
        touch_db_changed(conn)
        return {"removed": True}


@app.post("/api/stock/shoppinglist/clear")
def shoppinglist_clear(body: ShoppingListActionRequest):
    with db_session() as conn:
        conn.execute("DELETE FROM shopping_list WHERE shopping_list_id = ?", (body.list_id,))
        touch_db_changed(conn)
        return {"cleared": True}


@app.post("/api/stock/shoppinglist/items/{item_id}/purchase")
def shoppinglist_purchase_item(item_id: int):
    with db_session() as conn:
        item = conn.execute("SELECT * FROM shopping_list WHERE id = ?", (item_id,)).fetchone()
        if not item:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        tx_id = None
        if item["product_id"]:
            res = grocy_service.add_product_stock(conn, item["product_id"], float(item["amount"]), note="Purchased from shopping list")
            tx_id = res["transaction_id"]
        conn.execute("UPDATE shopping_list SET done = 1 WHERE id = ?", (item_id,))
        touch_db_changed(conn)
        return {"purchased": True, "transaction_id": tx_id}


# --- Recipes Routes ---


@app.get("/api/recipes/fulfillment")
def recipes_fulfillment():
    with db_session() as conn:
        return grocy_service.get_recipes_fulfillment(conn)


@app.get("/api/recipes/{recipe_id}/fulfillment")
def recipe_fulfillment(recipe_id: int):
    with db_session() as conn:
        res = grocy_service.get_recipes_fulfillment(conn, recipe_id=recipe_id)
        if not res:
            raise HTTPException(status_code=404, detail="Recipe not found")
        return res[0]


@app.post("/api/recipes/{recipe_id}/consume")
def recipe_consume(recipe_id: int):
    with db_session() as conn:
        res = grocy_service.get_recipes_fulfillment(conn, recipe_id=recipe_id)
        if not res:
            raise HTTPException(status_code=404, detail="Recipe not found")
        rec = res[0]
        txs = []
        for ing in rec["ingredients"]:
            if ing["stock_amount"] >= ing["amount"]:
                tx = grocy_service.consume_product_stock(conn, ing["product_id"], ing["amount"], note=f"Recipe: {rec['recipe']['name']}")
                txs.append(tx["transaction_id"])
        return {"consumed": True, "transactions": txs}


@app.post("/api/recipes/{recipe_id}/add-not-fulfilled-products-to-shoppinglist")
def recipe_add_missing(recipe_id: int):
    with db_session() as conn:
        res = grocy_service.get_recipes_fulfillment(conn, recipe_id=recipe_id)
        if not res:
            raise HTTPException(status_code=404, detail="Recipe not found")
        added = 0
        for ing in res[0]["ingredients"]:
            if ing["missing_amount"] > 0:
                existing = conn.execute(
                    "SELECT id FROM shopping_list WHERE shopping_list_id = 1 AND product_id = ? AND done = 0",
                    (ing["product_id"],),
                ).fetchone()
                if not existing:
                    conn.execute(
                        "INSERT INTO shopping_list (shopping_list_id, product_id, amount, qu_id, note) VALUES (1, ?, ?, ?, ?)",
                        (ing["product_id"], ing["missing_amount"], ing["qu_id"] or 1, f"For {res[0]['recipe']['name']}"),
                    )
                    added += 1
        touch_db_changed(conn)
        return {"added": added}


# --- Chores, Batteries, Tasks, Calendar ---


@app.get("/api/chores")
def list_chores():
    with db_session() as conn:
        return grocy_service.get_chores_status(conn)


@app.post("/api/chores/{chore_id}/execute")
def execute_chore(chore_id: int, body: ExecuteChoreRequest):
    with db_session() as conn:
        now = body.tracked_time or datetime.now().isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO chores_log (chore_id, tracked_time, note) VALUES (?, ?, ?)",
            (chore_id, now, body.note),
        )
        touch_db_changed(conn)
        return {"execution_id": cur.lastrowid}


@app.post("/api/chores/executions/{execution_id}/undo")
def undo_chore(execution_id: int):
    with db_session() as conn:
        conn.execute(
            "UPDATE chores_log SET undone = 1, undone_timestamp = ? WHERE id = ?",
            (datetime.utcnow().isoformat(timespec="seconds") + "Z", execution_id),
        )
        touch_db_changed(conn)
        return {"undone": True}


@app.get("/api/batteries")
def list_batteries():
    with db_session() as conn:
        return grocy_service.get_batteries_status(conn)


@app.post("/api/batteries/{battery_id}/charge")
def charge_battery(battery_id: int, body: ChargeBatteryRequest):
    with db_session() as conn:
        now = body.tracked_time or datetime.now().isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO battery_charge_cycles (battery_id, tracked_time, note) VALUES (?, ?, ?)",
            (battery_id, now, body.note),
        )
        touch_db_changed(conn)
        return {"charge_cycle_id": cur.lastrowid}


@app.post("/api/batteries/charge-cycles/{cycle_id}/undo")
def undo_battery_charge(cycle_id: int):
    with db_session() as conn:
        conn.execute(
            "UPDATE battery_charge_cycles SET undone = 1, undone_timestamp = ? WHERE id = ?",
            (datetime.utcnow().isoformat(timespec="seconds") + "Z", cycle_id),
        )
        touch_db_changed(conn)
        return {"undone": True}


@app.get("/api/tasks")
def list_tasks():
    with db_session() as conn:
        rows = conn.execute(
            """SELECT t.*, c.name AS category_name
               FROM tasks t
               LEFT JOIN task_categories c ON c.id = t.category_id
               ORDER BY t.done ASC, COALESCE(t.due_date, '9999-12-31') ASC, t.id DESC"""
        ).fetchall()
        return [dict(r) for r in rows]


@app.post("/api/tasks/{task_id}/complete")
def complete_task(task_id: int):
    with db_session() as conn:
        now = datetime.now().isoformat(timespec="seconds")
        conn.execute("UPDATE tasks SET done = 1, done_timestamp = ? WHERE id = ?", (now, task_id))
        touch_db_changed(conn)
        return {"completed": True}


@app.post("/api/tasks/{task_id}/undo")
def undo_task(task_id: int):
    with db_session() as conn:
        conn.execute("UPDATE tasks SET done = 0, done_timestamp = NULL WHERE id = ?", (task_id,))
        touch_db_changed(conn)
        return {"undone": True}


@app.get("/api/calendar/ical", response_class=PlainTextResponse)
def export_ical():
    with db_session() as conn:
        stock = grocy_service.get_current_stock(conn)
        lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Grocy Studio//Home Stock OS//EN"]
        for item in stock:
            if item["best_before_date"]:
                dt = item["best_before_date"].replace("-", "")
                lines.extend([
                    "BEGIN:VEVENT",
                    f"UID:stock-{item['product_id']}@grocystudio",
                    f"DTSTART;VALUE=DATE:{dt}",
                    f"SUMMARY:Best before: {item['product']['name']} ({item['amount']})",
                    "END:VEVENT",
                ])
        lines.append("END:VCALENDAR")
        return "\r\n".join(lines)


# --- Generic Objects CRUD (/api/objects/{entity}) ---


@app.get("/api/objects/{entity}")
def list_objects(entity: str):
    table = grocy_service.EXPOSED_ENTITIES.get(entity)
    if not table:
        raise HTTPException(status_code=404, detail=f"Entity '{entity}' not exposed")
    with db_session() as conn:
        if table == "shopping_list":
            rows = conn.execute(
                """SELECT sl.*, p.name AS product_name, q.name AS qu_name
                   FROM shopping_list sl
                   LEFT JOIN products p ON p.id = sl.product_id
                   LEFT JOIN quantity_units q ON q.id = sl.qu_id
                   ORDER BY sl.done ASC, sl.id DESC"""
            ).fetchall()
            return [dict(r) for r in rows]
        if table == "stock_log":
            rows = conn.execute(
                """SELECT sl.*, p.name AS product_name
                   FROM stock_log sl
                   LEFT JOIN products p ON p.id = sl.product_id
                   ORDER BY sl.id DESC LIMIT 120"""
            ).fetchall()
            return [dict(r) for r in rows]
        if table == "meal_plan":
            rows = conn.execute(
                """SELECT mp.*, r.name AS recipe_name, p.name AS product_name
                   FROM meal_plan mp
                   LEFT JOIN recipes r ON r.id = mp.recipe_id
                   LEFT JOIN products p ON p.id = mp.product_id
                   ORDER BY mp.day ASC"""
            ).fetchall()
            return [dict(r) for r in rows]
        rows = conn.execute(f"SELECT * FROM {table} ORDER BY id ASC").fetchall()
        return [dict(r) for r in rows]


@app.get("/api/objects/{entity}/{object_id}")
def get_object(entity: str, object_id: int):
    table = grocy_service.EXPOSED_ENTITIES.get(entity)
    if not table:
        raise HTTPException(status_code=404, detail=f"Entity '{entity}' not exposed")
    with db_session() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (object_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Object not found")
        return dict(row)


@app.post("/api/objects/{entity}")
async def create_object(entity: str, request: Request):
    table = grocy_service.EXPOSED_ENTITIES.get(entity)
    if not table:
        raise HTTPException(status_code=404, detail=f"Entity '{entity}' not exposed")
    body: Dict[str, Any] = await request.json()
    if not body:
        raise ValueError("Empty payload")
    with db_session() as conn:
        cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall() if r["name"] != "id"]
        filtered = {k: v for k, v in body.items() if k in cols}
        if not filtered:
            raise ValueError("No valid columns in payload")
        keys = ", ".join(filtered.keys())
        placeholders = ", ".join(["?"] * len(filtered))
        cur = conn.execute(f"INSERT INTO {table} ({keys}) VALUES ({placeholders})", list(filtered.values()))
        touch_db_changed(conn)
        created = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(created)


@app.put("/api/objects/{entity}/{object_id}")
async def update_object(entity: str, object_id: int, request: Request):
    table = grocy_service.EXPOSED_ENTITIES.get(entity)
    if not table:
        raise HTTPException(status_code=404, detail=f"Entity '{entity}' not exposed")
    body: Dict[str, Any] = await request.json()
    with db_session() as conn:
        cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall() if r["name"] != "id"]
        filtered = {k: v for k, v in body.items() if k in cols}
        if not filtered:
            raise ValueError("No valid columns in payload")
        assignments = ", ".join(f"{k} = ?" for k in filtered.keys())
        conn.execute(f"UPDATE {table} SET {assignments} WHERE id = ?", [*filtered.values(), object_id])
        touch_db_changed(conn)
        updated = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (object_id,)).fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Object not found")
        return dict(updated)


@app.delete("/api/objects/{entity}/{object_id}")
def delete_object(entity: str, object_id: int):
    table = grocy_service.EXPOSED_ENTITIES.get(entity)
    if not table:
        raise HTTPException(status_code=404, detail=f"Entity '{entity}' not exposed")
    with db_session() as conn:
        conn.execute(f"DELETE FROM {table} WHERE id = ?", (object_id,))
        touch_db_changed(conn)
        return {"deleted": True}


# --- Whisper + REA Voice Routes ---


@app.get("/api/voice/status")
def voice_status():
    return whisper_service.get_whisper_status()


@app.post("/api/voice/transcribe")
async def voice_transcribe(
    file: UploadFile = File(...),
    model: str = Form("base"),
    language: Optional[str] = Form(None),
):
    audio_bytes = await file.read()
    try:
        res = whisper_service.transcribe_audio_bytes(
            audio_bytes, filename=file.filename or "recording.webm", model_name=model, language=language
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    with db_session() as conn:
        analysis = rea_engine.analyze_voice_command(
            conn,
            res["transcript"],
            source="whisper_local",
            language=res["language"],
            whisper_model=model,
            segments=res["segments"],
        )
        return {**res, "analysis": analysis}


@app.post("/api/voice/understand")
def voice_understand(body: VoiceTextRequest):
    with db_session() as conn:
        return rea_engine.analyze_voice_command(
            conn, body.transcript, source=body.source, language=body.language
        )


@app.post("/api/voice/execute")
def voice_execute(body: VoiceTextRequest):
    with db_session() as conn:
        analysis = rea_engine.analyze_voice_command(
            conn, body.transcript, source=body.source, language=body.language
        )
        return rea_engine.execute_voice_analysis(conn, analysis, force=body.force)


@app.get("/api/voice/history")
def voice_history():
    with db_session() as conn:
        rows = conn.execute("SELECT analysis_json FROM voice_command_logs ORDER BY id DESC LIMIT 30").fetchall()
        return [json.loads(r["analysis_json"]) for r in rows]


# --- REA System Map Route ---


@app.get("/api/rea/system-map")
def rea_system_map():
    routes = [getattr(r, "path", "") for r in app.routes if getattr(r, "path", "").startswith("/api/")]
    with db_session() as conn:
        return rea_engine.get_rea_system_map(conn, routes)
