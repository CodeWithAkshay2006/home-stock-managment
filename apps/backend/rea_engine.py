import json
import re
import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import grocy_service
from whisper_service import get_whisper_status

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

NUMBER_WORDS: Dict[str, float] = {
    "a": 1.0,
    "an": 1.0,
    "one": 1.0,
    "two": 2.0,
    "three": 3.0,
    "four": 4.0,
    "five": 5.0,
    "six": 6.0,
    "seven": 7.0,
    "eight": 8.0,
    "nine": 9.0,
    "ten": 10.0,
    "eleven": 11.0,
    "twelve": 12.0,
    "dozen": 12.0,
    "half": 0.5,
    "quarter": 0.25,
    "ek": 1.0,
    "do": 2.0,
    "teen": 3.0,
    "char": 4.0,
    "chaar": 4.0,
    "panch": 5.0,
    "paanch": 5.0,
    "chhe": 6.0,
    "cheh": 6.0,
    "saat": 7.0,
    "aath": 8.0,
    "nau": 9.0,
    "das": 10.0,
    "aadha": 0.5,
    "aadhi": 0.5,
    "paav": 0.25,
    "dedh": 1.5,
    "dhai": 2.5,
    "darjan": 12.0,
    "एक": 1.0,
    "दो": 2.0,
    "तीन": 3.0,
    "चार": 4.0,
    "पांच": 5.0,
    "पाँच": 5.0,
    "छह": 6.0,
    "सात": 7.0,
    "आठ": 8.0,
    "नौ": 9.0,
    "दस": 10.0,
    "आधा": 0.5,
    "आधी": 0.5,
    "पाव": 0.25,
    "डेढ़": 1.5,
    "ढाई": 2.5,
    "दर्जन": 12.0,
}

WEEKDAYS = {
    "monday": 0,
    "somwar": 0,
    "सोमवार": 0,
    "tuesday": 1,
    "mangalwar": 1,
    "मंगलवार": 1,
    "wednesday": 2,
    "budhwar": 2,
    "बुधवार": 2,
    "thursday": 3,
    "guruwar": 3,
    "veerwar": 3,
    "गुरुवार": 3,
    "friday": 4,
    "shukrawar": 4,
    "शुक्रवार": 4,
    "saturday": 5,
    "shaniwar": 5,
    "शनिवार": 5,
    "sunday": 6,
    "raviwar": 6,
    "itwar": 6,
    "रविवार": 6,
}

UNIT_ALIASES: Dict[str, str] = {
    "l": "Litre",
    "liter": "Litre",
    "liters": "Litre",
    "litre": "Litre",
    "litres": "Litre",
    "लीटर": "Litre",
    "ml": "Millilitre",
    "milliliter": "Millilitre",
    "milliliters": "Millilitre",
    "millilitre": "Millilitre",
    "millilitres": "Millilitre",
    "मिली": "Millilitre",
    "kg": "Kg",
    "kilo": "Kg",
    "kilogram": "Kg",
    "kilograms": "Kg",
    "किलो": "Kg",
    "g": "Gram",
    "gm": "Gram",
    "gms": "Gram",
    "gram": "Gram",
    "grams": "Gram",
    "ग्राम": "Gram",
    "pack": "Packet",
    "packs": "Packet",
    "packet": "Packet",
    "packets": "Packet",
    "pouch": "Packet",
    "thaili": "Packet",
    "पैक": "Packet",
    "पैकेट": "Packet",
    "थैली": "Packet",
    "bottle": "Bottle",
    "bottles": "Bottle",
    "बोतल": "Bottle",
    "jar": "Jar",
    "jars": "Jar",
    "dibba": "Jar",
    "डिब्बा": "Jar",
    "bunch": "Bunch",
    "bunches": "Bunch",
    "gaddi": "Bunch",
    "गड्डी": "Bunch",
    "piece": "Piece",
    "pieces": "Piece",
    "pc": "Piece",
    "pcs": "Piece",
    "nag": "Piece",
    "पीस": "Piece",
    "dozen": "Dozen",
    "darjan": "Dozen",
    "दर्जन": "Dozen",
}

# Comprehensive Indian Hindi / Hinglish / phonetic spelling map
INDIAN_SYNONYMS: Dict[str, str] = {
    # Sugar
    "chini": "sugar cheeni",
    "cheeni": "sugar cheeni",
    "chhini": "sugar cheeni",
    "chinni": "sugar cheeni",
    "sakkar": "sugar cheeni",
    "shakkar": "sugar cheeni",
    "चीनी": "sugar cheeni",
    "शक्कर": "sugar cheeni",
    # Coriander
    "dhaniya": "dhaniya patta coriander",
    "dhania": "dhaniya patta coriander",
    "kothmir": "dhaniya patta coriander",
    "coriander": "dhaniya patta coriander",
    "धनिया": "dhaniya patta coriander",
    # Milk
    "doodh": "amul taaza milk doodh",
    "dudh": "amul taaza milk doodh",
    "milk": "amul taaza milk doodh",
    "दूध": "amul taaza milk doodh",
    # Paneer
    "paneer": "fresh paneer",
    "panir": "fresh paneer",
    "पनीर": "fresh paneer",
    # Curd
    "dahi": "fresh curd dahi",
    "curd": "fresh curd dahi",
    "yogurt": "fresh curd dahi",
    "दही": "fresh curd dahi",
    # Ghee
    "ghee": "desi cow ghee",
    "ghi": "desi cow ghee",
    "घी": "desi cow ghee",
    # Atta
    "atta": "aashirvaad chakki atta",
    "aata": "aashirvaad chakki atta",
    "flour": "aashirvaad chakki atta",
    "आटा": "aashirvaad chakki atta",
    # Rice
    "chawal": "basmati rice chawal",
    "chaawal": "basmati rice chawal",
    "rice": "basmati rice chawal",
    "चावल": "basmati rice chawal",
    # Dal
    "dal": "toor dal arhar",
    "daal": "toor dal arhar",
    "arhar": "toor dal arhar",
    "tuar": "toor dal arhar",
    "दाल": "toor dal arhar",
    "अरहर": "toor dal arhar",
    # Aloo / Pyaaz / Tamatar
    "aloo": "aloo potatoes",
    "alu": "aloo potatoes",
    "aaloo": "aloo potatoes",
    "potato": "aloo potatoes",
    "potatoes": "aloo potatoes",
    "आलू": "aloo potatoes",
    "pyaaz": "pyaaz onions",
    "pyaz": "pyaaz onions",
    "piaz": "pyaaz onions",
    "kanda": "pyaaz onions",
    "onion": "pyaaz onions",
    "onions": "pyaaz onions",
    "प्याज": "pyaaz onions",
    "प्याज़": "pyaaz onions",
    "tamatar": "tamatar tomatoes",
    "tamaatar": "tamatar tomatoes",
    "tomato": "tamatar tomatoes",
    "tomatoes": "tamatar tomatoes",
    "टमाटर": "tamatar tomatoes",
    # Oil & Spices
    "tel": "mustard oil sarson tel",
    "sarson": "mustard oil sarson tel",
    "oil": "mustard oil sarson tel",
    "तेल": "mustard oil sarson tel",
    "haldi": "haldi turmeric powder",
    "turmeric": "haldi turmeric powder",
    "हल्दी": "haldi turmeric powder",
    "namak": "tata salt namak",
    "salt": "tata salt namak",
    "नमक": "tata salt namak",
    "jeera": "jeera cumin seeds",
    "jira": "jeera cumin seeds",
    "cumin": "jeera cumin seeds",
    "जीरा": "jeera cumin seeds",
    "mirch": "lal mirch red chilli powder",
    "mirchi": "lal mirch red chilli powder",
    "chilli": "lal mirch red chilli powder",
    "मिर्च": "lal mirch red chilli powder",
    "मिर्ची": "lal mirch red chilli powder",
    "besan": "besan gram flour",
    "बेसन": "besan gram flour",
    "garam": "garam masala",
    # Chai & Snacks
    "chai": "tata tea gold chai patti",
    "chaipatti": "tata tea gold chai patti",
    "patti": "tata tea gold chai patti",
    "tea": "tata tea gold chai patti",
    "चाय": "tata tea gold chai patti",
    "poha": "poha flattened rice",
    "pohe": "poha flattened rice",
    "पोहा": "poha flattened rice",
    "matar": "green peas frozen matar",
    "mattar": "green peas frozen matar",
    "peas": "green peas frozen matar",
    "मटर": "green peas frozen matar",
    "biscuit": "parle g biscuits",
    "biscuits": "parle g biscuits",
    "parle": "parle g biscuits",
    "बिस्कुट": "parle g biscuits",
    # Locations
    "फ्रिज": "fridge",
    "फ्रीज": "fridge",
    "फ्रीजर": "freezer",
    "रेशन": "ration almirah",
    "राशन": "ration almirah",
    "almirah": "ration almirah",
    "almari": "ration almirah",
    "मसाला": "masala dabba",
    "टोकरी": "sabzi tokri",
    "tokri": "sabzi tokri",
    # Chores / Batteries / Tasks
    "झाड़ू": "jhadu pocha",
    "पोछा": "jhadu pocha",
    "jhadu": "jhadu pocha",
    "pocha": "jhadu pocha",
    "फिल्टर": "water purifier ro filter",
    "बैटरी": "battery",
    "रिमोट": "tv set top remote",
    "सिलेंडर": "lpg cylinder",
}

ACTION_VERBS = {
    "add": [
        "add", "bought", "buy", "purchase", "purchased", "restock", "restocked", "put", "store",
        "daal", "daalo", "daalna", "rakh", "rakho", "rakhna", "jodo", "jod", "laya", "laaye", "kharida", "mangwaya",
        "डाल", "डालो", "रख", "रखो", "जोड़", "जोड़ो", "खरीदा", "लाया", "मंगवाया", "ऐड",
    ],
    "consume": [
        "consume", "consumed", "use", "used", "ate", "eat", "drank", "drink", "finish", "finished", "remove", "took", "spoil", "spoiled",
        "khaya", "khaa", "piya", "pee", "istemal", "khatam", "nikal", "nikala", "kharab", "phenk", "bana", "banaya",
        "खाया", "पिया", "इस्तेमाल", "खत्म", "निकाला", "खराब", "फेंक", "बनाया", "यूज",
    ],
    "open": ["open", "opened", "unseal", "unsealed", "khola", "khol", "खोला", "खोल"],
    "transfer": ["move", "moved", "transfer", "transferred", "shift", "bhejo", "शिफ्ट"],
    "inventory": ["set", "count", "counted", "inventory", "ginti", "गिनती"],
    "shopping": [
        "shopping", "shop", "groceries", "grocery", "need", "kirana",
        "mangwana", "khareedna", "lena", "laana", "लिस्ट", "शॉपिंग", "मंगवाना", "खरीदना", "लाना",
    ],
    "chore": [
        "chore", "cleaned", "clean", "vacuum", "vacuumed", "sanitize", "sanitized", "wash", "washed",
        "saaf", "safai", "dhoya", "jhadu", "pocha", "साफ", "सफाई", "धोया", "झाड़ू", "पोछा",
    ],
    "battery": ["charge", "charged", "recharge", "recharged", "battery", "batteries", "cell", "cells", "चार्ज", "बैटरी", "सेल"],
    "task": ["task", "complete", "completed", "done", "book", "kaam", "पूरा", "काम"],
    "query_volatile": ["expiring", "expire", "expiry", "expired", "overdue", "due", "missing", "low", "running out", "volatile", "एक्सपायर", "खराब होने"],
    "query_stock": ["how much", "how many", "check", "status", "stock", "do we have", "what is in", "kitna", "kitne", "kitni", "bacha", "कितना", "कितने", "कितनी", "बचा"],
}

STOP_WORDS_FOR_NEW_PRODUCT = {
    "i", "me", "my", "we", "please", "to", "the", "a", "an", "in", "on", "of", "for", "with", "into",
    "mein", "me", "ko", "ka", "ki", "ke", "se", "aur", "hai", "ho", "gaya", "gayi", "kar", "karo", "do", "liya", "de",
    "expiring", "expire", "today", "tomorrow", "kal", "aaj", "parso",
    "fridge", "freezer", "ration", "almirah", "pantry", "masala", "dabba", "sabzi", "tokri",
}


def _normalize(text: str) -> str:
    text = text.translate(DEVANAGARI_DIGITS).lower()
    cleaned = re.sub(r"[^\w\u0900-\u097F\s.]", " ", text)
    return re.sub(r"\s+", " ", cleaned).strip()


def _expand_synonyms(norm_text: str) -> str:
    tokens = norm_text.split()
    expanded: List[str] = list(tokens)
    for tok in tokens:
        if tok in INDIAN_SYNONYMS:
            expanded.extend(INDIAN_SYNONYMS[tok].split())
    return " ".join(expanded)


def _extract_quantity(tokens: List[str]) -> Tuple[Optional[float], List[str]]:
    remaining = []
    qty: Optional[float] = None
    for idx, tok in enumerate(tokens):
        if qty is None:
            if re.fullmatch(r"\d+(\.\d+)?", tok):
                qty = float(tok)
                continue
            if tok in NUMBER_WORDS:
                if tok in ("a", "an") and idx == 0:
                    remaining.append(tok)
                    continue
                qty = NUMBER_WORDS[tok]
                continue
        remaining.append(tok)
    return qty, remaining


def _extract_date(text: str) -> Optional[Dict[str, str]]:
    today = date.today()
    iso_m = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    if iso_m:
        return {"raw": iso_m.group(1), "iso_date": iso_m.group(1)}
    if any(w in text.split() for w in ("today", "aaj", "आज")):
        return {"raw": "today/aaj", "iso_date": today.isoformat()}
    if any(w in text.split() for w in ("parso", "परसों")):
        return {"raw": "parso", "iso_date": (today + timedelta(days=2)).isoformat()}
    if any(w in text.split() for w in ("tomorrow", "kal", "कल")):
        return {"raw": "tomorrow/kal", "iso_date": (today + timedelta(days=1)).isoformat()}
    if "next week" in text or "agle hafte" in text or "अगले हफ्ते" in text:
        return {"raw": "next week", "iso_date": (today + timedelta(days=7)).isoformat()}
    in_days = re.search(r"\b(?:in|after)\s+(\d+)\s+days?\b|\b(\d+)\s+din\b", text)
    if in_days:
        n = int(in_days.group(1) or in_days.group(2))
        return {"raw": in_days.group(0), "iso_date": (today + timedelta(days=n)).isoformat()}
    for name, wd in WEEKDAYS.items():
        if name in text.split():
            days_ahead = (wd - today.weekday()) % 7
            if days_ahead == 0:
                days_ahead = 7
            return {"raw": name, "iso_date": (today + timedelta(days=days_ahead)).isoformat()}
    return None


def _score_match(expanded_query: str, candidate_name: str) -> float:
    q = expanded_query
    c = _normalize(candidate_name)
    if not q or not c:
        return 0.0
    if c in q:
        return 0.97
    c_tokens = [t for t in c.split() if len(t) > 1]
    q_tokens = set(q.split())
    if c_tokens:
        overlap = sum(
            1
            for t in c_tokens
            if t in q_tokens
            or (t.endswith("s") and t[:-1] in q_tokens)
            or (f"{t}s" in q_tokens)
        )
        if overlap == len(c_tokens):
            return 0.95
        if overlap > 0:
            return round(0.68 + 0.25 * (overlap / len(c_tokens)), 3)

    # Strict phonetic/fuzzy match only for high similarity (>= 0.72) to avoid wrong product collisions
    best = 0.0
    for tok in q_tokens:
        if len(tok) < 4:
            continue
        for ct in c_tokens:
            if len(ct) < 4:
                continue
            r = SequenceMatcher(None, tok, ct).ratio()
            if r >= 0.80 and r * 0.90 > best:
                best = r * 0.90
    return round(best, 3)


def _extract_new_product_name(norm_text: str) -> Optional[str]:
    all_verbs = {v for verbs in ACTION_VERBS.values() for v in verbs if " " not in v}
    tokens = norm_text.split()
    kept = []
    for tok in tokens:
        if re.fullmatch(r"\d+(\.\d+)?", tok):
            continue
        if tok in NUMBER_WORDS or tok in UNIT_ALIASES or tok in all_verbs or tok in STOP_WORDS_FOR_NEW_PRODUCT or tok in WEEKDAYS:
            continue
        kept.append(tok)
    if not kept:
        return None
    return " ".join(w.capitalize() for w in kept[:4])


def analyze_voice_command(
    conn: sqlite3.Connection,
    transcript: str,
    source: str = "text_command",
    language: str = "auto",
    duration_ms: Optional[int] = None,
    whisper_model: Optional[str] = None,
    segments: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    command_id = f"rea-{uuid.uuid4().hex[:10]}"
    norm = _normalize(transcript)
    expanded = _expand_synonyms(norm)
    raw_tokens = norm.split()
    expanded_tokens = expanded.split()

    observation = {
        "source": source,
        "raw_transcript": transcript.strip(),
        "language": language,
        "duration_ms": duration_ms,
        "whisper_model": whisper_model,
        "segments": segments or [],
    }

    date_match = _extract_date(norm)
    qty, _ = _extract_quantity(raw_tokens)

    units = conn.execute("SELECT id, name, name_plural FROM quantity_units").fetchall()
    unit_by_name = {u["name"].lower(): dict(u) for u in units}
    unit_match = None
    for tok in raw_tokens:
        alias = UNIT_ALIASES.get(tok)
        if alias and alias.lower() in unit_by_name:
            u = unit_by_name[alias.lower()]
            unit_match = {"id": u["id"], "name": u["name"], "score": 0.95}
            break

    locations = [dict(r) for r in conn.execute("SELECT id, name FROM locations").fetchall()]
    location_match = None
    best_loc_score = 0.0
    for loc in locations:
        sc = _score_match(expanded, loc["name"])
        if sc > 0.70 and sc > best_loc_score:
            best_loc_score = sc
            location_match = {"id": loc["id"], "name": loc["name"], "score": sc}

    matched_actions: List[str] = []
    for intent_group, verbs in ACTION_VERBS.items():
        for v in verbs:
            if " " in v:
                if v in norm:
                    matched_actions.append(intent_group)
                    break
            elif v in expanded_tokens:
                matched_actions.append(intent_group)
                break

    candidates: List[Dict[str, Any]] = []
    for prod in conn.execute("SELECT id, name FROM products WHERE active = 1").fetchall():
        sc = _score_match(expanded, prod["name"])
        if sc >= 0.65:
            candidates.append({"entity_type": "product", "id": prod["id"], "name": prod["name"], "score": sc})

    for chore in conn.execute("SELECT id, name FROM chores").fetchall():
        sc = _score_match(expanded, chore["name"])
        if sc >= 0.65:
            candidates.append({"entity_type": "chore", "id": chore["id"], "name": chore["name"], "score": sc})

    for bat in conn.execute("SELECT id, name, used_in FROM batteries").fetchall():
        sc = max(_score_match(expanded, bat["name"]), _score_match(expanded, bat["used_in"] or ""))
        if sc >= 0.65:
            candidates.append({"entity_type": "battery", "id": bat["id"], "name": bat["name"], "score": sc})

    for task in conn.execute("SELECT id, name FROM tasks WHERE done = 0").fetchall():
        sc = _score_match(expanded, task["name"])
        if sc >= 0.65:
            candidates.append({"entity_type": "task", "id": task["id"], "name": task["name"], "score": sc})

    candidates.sort(key=lambda x: x["score"], reverse=True)
    top_candidates = candidates[:5]

    derivation = {
        "normalized_text": norm,
        "action_tokens": matched_actions,
        "quantity": qty,
        "unit_match": unit_match,
        "date_match": date_match,
        "location_match": location_match,
        "entity_candidates": top_candidates,
    }

    inference = _infer_intent(norm, matched_actions, qty, unit_match, date_match, location_match, top_candidates)

    return {
        "command_id": command_id,
        "observation": observation,
        "derivation": derivation,
        "inference": inference,
        "executed": False,
        "execution_result": None,
        "transaction_id": None,
        "undo_endpoint": None,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }


def _infer_intent(
    norm: str,
    actions: List[str],
    qty: Optional[float],
    unit_match: Optional[Dict[str, Any]],
    date_match: Optional[Dict[str, str]],
    location_match: Optional[Dict[str, Any]],
    candidates: List[Dict[str, Any]],
) -> Dict[str, Any]:
    ambiguities: List[str] = []
    amount = qty if qty is not None else 1.0

    best_prod = next((c for c in candidates if c["entity_type"] == "product"), None)
    best_chore = next((c for c in candidates if c["entity_type"] == "chore"), None)
    best_bat = next((c for c in candidates if c["entity_type"] == "battery"), None)
    best_task = next((c for c in candidates if c["entity_type"] == "task"), None)

    if "query_volatile" in actions and "add" not in actions and "shopping" not in actions:
        return {
            "intent": "query.volatile",
            "confidence": 0.93,
            "summary": "Check expiring, overdue, and low-stock Indian kitchen items",
            "grocy_endpoint": "/api/stock/volatile",
            "http_method": "GET",
            "payload": {},
            "requires_confirmation": False,
            "ambiguities": [],
        }

    if "query_stock" in actions and best_prod:
        return {
            "intent": "query.stock",
            "confidence": round(min(0.95, best_prod["score"]), 2),
            "summary": f"Check stock level for {best_prod['name']}",
            "grocy_endpoint": f"/api/stock/products/{best_prod['id']}",
            "http_method": "GET",
            "payload": {"product_id": best_prod["id"]},
            "requires_confirmation": False,
            "ambiguities": [],
        }

    if "battery" in actions or (best_bat and best_bat["score"] >= 0.72 and "chore" not in actions):
        if best_bat:
            return {
                "intent": "battery.charge",
                "confidence": round(min(0.94, best_bat["score"]), 2),
                "summary": f"Log full charge cycle for {best_bat['name']}",
                "grocy_endpoint": f"/api/batteries/{best_bat['id']}/charge",
                "http_method": "POST",
                "payload": {"battery_id": best_bat["id"], "note": "Logged via voice"},
                "requires_confirmation": best_bat["score"] < 0.70,
                "ambiguities": [],
            }

    has_stock_action = any(a in actions for a in ("add", "consume", "open", "transfer", "shopping"))
    if "chore" in actions and best_chore and (not best_prod or best_chore["score"] >= best_prod["score"] or not has_stock_action):
        return {
            "intent": "chore.execute",
            "confidence": round(min(0.95, best_chore["score"]), 2),
            "summary": f"Mark chore '{best_chore['name']}' as done",
            "grocy_endpoint": f"/api/chores/{best_chore['id']}/execute",
            "http_method": "POST",
            "payload": {"chore_id": best_chore["id"], "note": "Executed via voice"},
            "requires_confirmation": best_chore["score"] < 0.68,
            "ambiguities": [],
        }

    if "task" in actions and best_task and (not best_prod or best_task["score"] >= best_prod["score"] or not has_stock_action):
        return {
            "intent": "task.complete",
            "confidence": round(min(0.93, best_task["score"]), 2),
            "summary": f"Complete task '{best_task['name']}'",
            "grocy_endpoint": f"/api/tasks/{best_task['id']}/complete",
            "http_method": "POST",
            "payload": {"task_id": best_task["id"]},
            "requires_confirmation": best_task["score"] < 0.68,
            "ambiguities": [],
        }

    if "shopping" in actions and best_prod:
        return {
            "intent": "shopping.add",
            "confidence": round(min(0.95, best_prod["score"]), 2),
            "summary": f"Add {amount:g}x {best_prod['name']} to shopping list",
            "grocy_endpoint": "/api/stock/shoppinglist/add-product",
            "http_method": "POST",
            "payload": {"product_id": best_prod["id"], "amount": amount, "list_id": 1},
            "requires_confirmation": best_prod["score"] < 0.68,
            "ambiguities": [],
        }

    if best_prod:
        if best_prod["score"] < 0.68:
            ambiguities.append(f"Fuzzy product match '{best_prod['name']}' ({int(best_prod['score']*100)}%)")

        if "open" in actions:
            return {
                "intent": "stock.open",
                "confidence": round(min(0.95, best_prod["score"]), 2),
                "summary": f"Mark {amount:g}x {best_prod['name']} as opened",
                "grocy_endpoint": f"/api/stock/products/{best_prod['id']}/open",
                "http_method": "POST",
                "payload": {"amount": amount, "note": "Opened via voice"},
                "requires_confirmation": bool(ambiguities),
                "ambiguities": ambiguities,
            }

        if "transfer" in actions and location_match:
            return {
                "intent": "stock.transfer",
                "confidence": round(min(0.90, best_prod["score"]), 2),
                "summary": f"Transfer {amount:g}x {best_prod['name']} to {location_match['name']}",
                "grocy_endpoint": f"/api/stock/products/{best_prod['id']}/transfer",
                "http_method": "POST",
                "payload": {"amount": amount, "location_id_to": location_match["id"]},
                "requires_confirmation": bool(ambiguities),
                "ambiguities": ambiguities,
            }

        if "inventory" in actions and qty is not None:
            return {
                "intent": "stock.inventory",
                "confidence": round(min(0.92, best_prod["score"]), 2),
                "summary": f"Set {best_prod['name']} count to {amount:g}",
                "grocy_endpoint": f"/api/stock/products/{best_prod['id']}/inventory",
                "http_method": "POST",
                "payload": {
                    "new_amount": amount,
                    "best_before_date": date_match["iso_date"] if date_match else None,
                    "location_id": location_match["id"] if location_match else None,
                },
                "requires_confirmation": bool(ambiguities),
                "ambiguities": ambiguities,
            }

        if "consume" in actions:
            spoiled = any(w in norm for w in ("spoil", "spoiled", "expired", "kharab", "sada", "खराब"))
            return {
                "intent": "stock.consume",
                "confidence": round(min(0.96, best_prod["score"]), 2),
                "summary": f"Consume {amount:g}x {best_prod['name']}" + (" (spoiled)" if spoiled else ""),
                "grocy_endpoint": f"/api/stock/products/{best_prod['id']}/consume",
                "http_method": "POST",
                "payload": {
                    "amount": amount,
                    "spoiled": spoiled,
                    "location_id": location_match["id"] if location_match else None,
                    "note": "Consumed via voice",
                },
                "requires_confirmation": bool(ambiguities),
                "ambiguities": ambiguities,
            }

        if "add" in actions or date_match or location_match or qty is not None:
            payload: Dict[str, Any] = {
                "amount": amount,
                "best_before_date": date_match["iso_date"] if date_match else None,
                "location_id": location_match["id"] if location_match else None,
                "note": "Added via voice",
            }
            loc_label = f" to {location_match['name']}" if location_match else ""
            bbd_label = f" (exp {date_match['iso_date']})" if date_match else ""
            unit_label = f" {unit_match['name']}" if unit_match else "x"
            return {
                "intent": "stock.add",
                "confidence": round(min(0.96, best_prod["score"]), 2),
                "summary": f"Add {amount:g}{unit_label} {best_prod['name']}{loc_label}{bbd_label}",
                "grocy_endpoint": f"/api/stock/products/{best_prod['id']}/add",
                "http_method": "POST",
                "payload": payload,
                "requires_confirmation": bool(ambiguities),
                "ambiguities": ambiguities,
            }

    # New product fallback for explicit "add" intent when no existing product matched
    if "add" in actions:
        new_name = _extract_new_product_name(norm)
        if new_name:
            return {
                "intent": "product.create_and_add",
                "confidence": 0.74,
                "summary": f"Create new product '{new_name}' and add {amount:g} {unit_match['name'] if unit_match else 'unit(s)'}",
                "grocy_endpoint": "/api/objects/products",
                "http_method": "POST",
                "payload": {
                    "name": new_name,
                    "amount": amount,
                    "qu_id": unit_match["id"] if unit_match else 1,
                    "location_id": location_match["id"] if location_match else 3,
                    "best_before_date": date_match["iso_date"] if date_match else None,
                },
                "requires_confirmation": True,
                "ambiguities": [f"'{new_name}' is not in your Grocy catalog yet. Click 'Confirm & Run' to register it and add stock."],
            }

    return {
        "intent": "unknown",
        "confidence": 0.25,
        "summary": "Could not resolve an Indian household item or action (EN/HI/Hinglish)",
        "grocy_endpoint": "",
        "http_method": "GET",
        "payload": {},
        "requires_confirmation": True,
        "ambiguities": [
            "Try e.g. 'Fridge mein 2 litre doodh add karo', '1 kg chini add karo', or '1 packet paneer use kar liya'."
        ],
    }


def execute_voice_analysis(conn: sqlite3.Connection, analysis: Dict[str, Any], force: bool = False) -> Dict[str, Any]:
    inf = analysis["inference"]
    intent = inf["intent"]

    if intent == "unknown":
        _save_log(conn, analysis)
        return analysis

    if inf.get("requires_confirmation") and not force:
        _save_log(conn, analysis)
        return analysis

    payload = inf.get("payload") or {}
    result: Dict[str, Any] = {}
    tx_id: Optional[str] = None
    undo_ep: Optional[str] = None

    if intent == "product.create_and_add":
        name = str(payload["name"]).strip()
        existing = conn.execute("SELECT id FROM products WHERE LOWER(name) = LOWER(?)", (name,)).fetchone()
        if existing:
            pid = existing["id"]
        else:
            qu_id = int(payload.get("qu_id", 1))
            loc_id = int(payload.get("location_id", 3))
            cur = conn.execute(
                """INSERT INTO products (name, location_id, qu_id_purchase, qu_id_stock, min_stock_amount, default_best_before_days)
                   VALUES (?, ?, ?, ?, 1.0, 30)""",
                (name, loc_id, qu_id, qu_id),
            )
            pid = cur.lastrowid
        res = grocy_service.add_product_stock(
            conn,
            pid,
            float(payload.get("amount", 1)),
            best_before_date=payload.get("best_before_date"),
            location_id=payload.get("location_id"),
            note="Created & added via voice",
        )
        tx_id = res["transaction_id"]
        undo_ep = f"/api/stock/transactions/{tx_id}/undo"
        result = {"product_id": pid, **res}
    elif intent == "stock.add":
        pid = int(inf["grocy_endpoint"].split("/")[4])
        res = grocy_service.add_product_stock(
            conn,
            pid,
            float(payload.get("amount", 1)),
            best_before_date=payload.get("best_before_date"),
            location_id=payload.get("location_id"),
            note=payload.get("note"),
        )
        tx_id = res["transaction_id"]
        undo_ep = f"/api/stock/transactions/{tx_id}/undo"
        result = res
    elif intent == "stock.consume":
        pid = int(inf["grocy_endpoint"].split("/")[4])
        res = grocy_service.consume_product_stock(
            conn,
            pid,
            float(payload.get("amount", 1)),
            spoiled=bool(payload.get("spoiled", False)),
            location_id=payload.get("location_id"),
            note=payload.get("note"),
        )
        tx_id = res["transaction_id"]
        undo_ep = f"/api/stock/transactions/{tx_id}/undo"
        result = res
    elif intent == "stock.open":
        pid = int(inf["grocy_endpoint"].split("/")[4])
        res = grocy_service.open_product_stock(conn, pid, float(payload.get("amount", 1)), note=payload.get("note"))
        tx_id = res["transaction_id"]
        undo_ep = f"/api/stock/transactions/{tx_id}/undo"
        result = res
    elif intent == "stock.transfer":
        pid = int(inf["grocy_endpoint"].split("/")[4])
        details = grocy_service.get_product_details(conn, pid)
        entries = details["stock_entries"]
        from_loc = entries[0]["location_id"] if entries else details["product"]["location_id"]
        to_loc = int(payload["location_id_to"])
        res = grocy_service.transfer_product_stock(conn, pid, float(payload.get("amount", 1)), from_loc, to_loc)
        tx_id = res["transaction_id"]
        result = res
    elif intent == "stock.inventory":
        pid = int(inf["grocy_endpoint"].split("/")[4])
        res = grocy_service.inventory_product_stock(
            conn,
            pid,
            float(payload.get("new_amount", 0)),
            best_before_date=payload.get("best_before_date"),
            location_id=payload.get("location_id"),
        )
        tx_id = res.get("transaction_id")
        if tx_id and tx_id != "tx-noop":
            undo_ep = f"/api/stock/transactions/{tx_id}/undo"
        result = res
    elif intent == "shopping.add":
        pid = int(payload["product_id"])
        amt = float(payload.get("amount", 1))
        list_id = int(payload.get("list_id", 1))
        existing = conn.execute(
            "SELECT * FROM shopping_list WHERE shopping_list_id = ? AND product_id = ? AND done = 0",
            (list_id, pid),
        ).fetchone()
        if existing:
            conn.execute("UPDATE shopping_list SET amount = amount + ? WHERE id = ?", (amt, existing["id"]))
            item_id = existing["id"]
        else:
            prod = conn.execute("SELECT qu_id_purchase FROM products WHERE id = ?", (pid,)).fetchone()
            cur = conn.execute(
                "INSERT INTO shopping_list (shopping_list_id, product_id, amount, qu_id) VALUES (?, ?, ?, ?)",
                (list_id, pid, amt, prod["qu_id_purchase"] if prod else 1),
            )
            item_id = cur.lastrowid
        result = {"shopping_list_item_id": item_id, "product_id": pid, "amount": amt}
    elif intent == "chore.execute":
        cid = int(payload["chore_id"])
        now = datetime.now().isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO chores_log (chore_id, tracked_time, note) VALUES (?, ?, ?)",
            (cid, now, payload.get("note")),
        )
        result = {"execution_id": cur.lastrowid, "chore_id": cid}
        undo_ep = f"/api/chores/executions/{cur.lastrowid}/undo"
    elif intent == "battery.charge":
        bid = int(payload["battery_id"])
        now = datetime.now().isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO battery_charge_cycles (battery_id, tracked_time, note) VALUES (?, ?, ?)",
            (bid, now, payload.get("note")),
        )
        result = {"charge_cycle_id": cur.lastrowid, "battery_id": bid}
        undo_ep = f"/api/batteries/charge-cycles/{cur.lastrowid}/undo"
    elif intent == "task.complete":
        tid = int(payload["task_id"])
        now = datetime.now().isoformat(timespec="seconds")
        conn.execute("UPDATE tasks SET done = 1, done_timestamp = ? WHERE id = ?", (now, tid))
        result = {"completed": True, "task_id": tid}
        undo_ep = f"/api/tasks/{tid}/undo"
    elif intent == "query.volatile":
        result = grocy_service.get_volatile_stock(conn)
    elif intent == "query.stock":
        pid = int(payload["product_id"])
        result = grocy_service.get_product_details(conn, pid)

    analysis["executed"] = True
    analysis["execution_result"] = result
    analysis["transaction_id"] = tx_id
    analysis["undo_endpoint"] = undo_ep
    _save_log(conn, analysis)
    return analysis


def _save_log(conn: sqlite3.Connection, analysis: Dict[str, Any]) -> None:
    conn.execute(
        """INSERT OR REPLACE INTO voice_command_logs
           (command_id, source, raw_transcript, intent, confidence, executed, transaction_id, analysis_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            analysis["command_id"],
            analysis["observation"]["source"],
            analysis["observation"]["raw_transcript"],
            analysis["inference"]["intent"],
            float(analysis["inference"]["confidence"]),
            1 if analysis.get("executed") else 0,
            analysis.get("transaction_id"),
            json.dumps(analysis),
            analysis["created_at"],
        ),
    )


def get_rea_system_map(conn: sqlite3.Connection, implemented_routes: List[str]) -> Dict[str, Any]:
    openapi_path = WORKSPACE_ROOT / "grocy" / "grocy.openapi.json"
    openapi_version = "4.x"
    total_paths = 75
    if openapi_path.exists():
        try:
            spec = json.loads(openapi_path.read_text(encoding="utf-8"))
            openapi_version = str(spec.get("info", {}).get("version", "4.x"))
            total_paths = len(spec.get("paths", {}))
        except Exception:
            pass

    counts = {}
    for table in ("products", "stock", "stock_log", "shopping_list", "recipes", "chores", "batteries", "tasks", "equipment", "voice_command_logs"):
        counts[table] = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    recent_logs = []
    for row in conn.execute("SELECT analysis_json FROM voice_command_logs ORDER BY id DESC LIMIT 12").fetchall():
        try:
            recent_logs.append(json.loads(row["analysis_json"]))
        except Exception:
            pass

    return {
        "app_name": "Grocy Studio — Indian Home Stock OS",
        "grocy_openapi_version": openapi_version,
        "grocy_openapi_total_paths": total_paths,
        "implemented_endpoints_count": len(implemented_routes),
        "implemented_endpoints": sorted(implemented_routes),
        "whisper": get_whisper_status(),
        "database_counts": counts,
        "recent_provenance_logs": recent_logs,
    }
