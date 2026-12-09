import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import uvicorn

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class GrocyStudioBackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmpdir.name) / "test_grocy_indian.db"
        os.environ["GROCY_STUDIO_DB"] = str(cls.db_path)

        from database import init_db
        from main import app

        init_db()
        cls.port = 18924
        config = uvicorn.Config(app, host="127.0.0.1", port=cls.port, log_level="warning")
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()

        for _ in range(40):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/api/system/info", timeout=1)
                break
            except Exception:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.thread.join(timeout=3)
        os.environ.pop("GROCY_STUDIO_DB", None)
        cls._tmpdir.cleanup()

    def _req(self, path: str, method: str = "GET", body=None):
        url = f"http://127.0.0.1:{self.port}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if body is not None else {}
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode("utf-8"))

    def test_01_indian_stock_and_volatile(self):
        code, root = self._req("/")
        self.assertEqual(code, 200)
        self.assertEqual(root["status"], "ok")

        code, health = self._req("/api/health")
        self.assertEqual(code, 200)
        self.assertEqual(health["status"], "ok")

        code, cfg = self._req("/api/system/config")
        self.assertEqual(code, 200)
        self.assertEqual(cfg["CURRENCY"], "INR")

        code, items = self._req("/api/stock")
        self.assertEqual(code, 200)
        self.assertGreaterEqual(len(items), 15)
        names = {i["product"]["name"] for i in items}
        self.assertIn("Amul Taaza Milk (Doodh)", names)
        self.assertIn("Aashirvaad Chakki Atta", names)
        self.assertIn("Fresh Paneer", names)

        code, vol = self._req("/api/stock/volatile")
        self.assertEqual(code, 200)
        self.assertGreaterEqual(len(vol["expired_products"]), 1)
        self.assertGreaterEqual(len(vol["missing_products"]), 1)

    def test_02_stock_add_consume_undo(self):
        _, before_det = self._req("/api/stock/products/1")
        before = before_det["stock_amount"]

        _, add_res = self._req("/api/stock/products/1/add", "POST", {"amount": 2, "price": 56.0})
        tx_add = add_res["transaction_id"]
        self.assertAlmostEqual(self._req("/api/stock/products/1")[1]["stock_amount"], before + 2.0)

        _, cons_res = self._req("/api/stock/products/1/consume", "POST", {"amount": 1})
        tx_cons = cons_res["transaction_id"]
        self.assertAlmostEqual(self._req("/api/stock/products/1")[1]["stock_amount"], before + 1.0)

        self.assertEqual(self._req(f"/api/stock/transactions/{tx_cons}/undo", "POST", {})[0], 200)
        self.assertEqual(self._req(f"/api/stock/transactions/{tx_add}/undo", "POST", {})[0], 200)
        self.assertAlmostEqual(self._req("/api/stock/products/1")[1]["stock_amount"], before)

    def test_03_indian_barcode_recipes_chores_batteries_tasks(self):
        code, b = self._req("/api/stock/products/by-barcode/8901262010016")
        self.assertEqual(code, 200)
        self.assertEqual(b["product"]["name"], "Amul Taaza Milk (Doodh)")

        code, recs = self._req("/api/recipes/fulfillment")
        self.assertEqual(code, 200)
        rec_names = {r["recipe"]["name"] for r in recs}
        self.assertIn("Dal Tadka & Jeera Chawal", rec_names)
        self.assertIn("Aloo Paratha & Dahi", rec_names)

        _, chores = self._req("/api/chores")
        self.assertEqual(self._req(f"/api/chores/{chores[0]['chore_id']}/execute", "POST", {"note": "test"})[0], 200)

        _, bats = self._req("/api/batteries")
        self.assertEqual(self._req(f"/api/batteries/{bats[0]['battery_id']}/charge", "POST", {})[0], 200)

        _, tasks = self._req("/api/tasks")
        self.assertTrue(self._req(f"/api/tasks/{tasks[0]['id']}/complete", "POST", {})[1]["completed"])

    def test_04_english_hinglish_hindi_voice_pipeline(self):
        # 1. Hinglish Add: "Fridge mein 2 litre doodh add karo"
        before_milk = self._req("/api/stock/products/1")[1]["stock_amount"]
        code, r1 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "Fridge mein 2 litre doodh add karo", "source": "web_speech"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r1["executed"])
        self.assertEqual(r1["inference"]["intent"], "stock.add")
        self.assertEqual(r1["derivation"]["quantity"], 2.0)
        self.assertEqual(r1["derivation"]["location_match"]["name"], "Fridge")
        self.assertAlmostEqual(self._req("/api/stock/products/1")[1]["stock_amount"], before_milk + 2.0)

        # 2. Devanagari Hindi Add: "फ्रिज में 2 लीटर दूध डाल दो"
        code, r2 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "फ्रिज में 2 लीटर दूध डाल दो", "source": "whisper_local"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r2["executed"])
        self.assertEqual(r2["inference"]["intent"], "stock.add")
        self.assertAlmostEqual(self._req("/api/stock/products/1")[1]["stock_amount"], before_milk + 4.0)

        # 3. Hinglish Consume: "1 packet paneer use kar liya"
        before_paneer = self._req("/api/stock/products/2")[1]["stock_amount"]
        code, r3 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "1 packet paneer use kar liya"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r3["executed"])
        self.assertEqual(r3["inference"]["intent"], "stock.consume")
        self.assertAlmostEqual(self._req("/api/stock/products/2")[1]["stock_amount"], before_paneer - 1.0)

        # 4. Hinglish Shopping List: "Chai patti khatam ho gayi shopping list mein daal do"
        code, r4 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "Chai patti khatam ho gayi shopping list mein daal do"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r4["executed"])
        self.assertEqual(r4["inference"]["intent"], "shopping.add")

        # 5. Hinglish Chore: "Jhadu pocha saaf kar diya chore done"
        code, r5 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "Jhadu pocha saaf kar diya chore done"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r5["executed"])
        self.assertEqual(r5["inference"]["intent"], "chore.execute")

        # 6. Hinglish Volatile Query: "Kya kya expire hone wala hai?"
        code, r6 = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "Kya kya expire hone wala hai?"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r6["executed"])
        self.assertEqual(r6["inference"]["intent"], "query.volatile")

        # 7. Chini vs Hara Dhaniya disambiguation & new product creation
        before_sugar = self._req("/api/stock/products/14")[1]["stock_amount"]
        code, r_chini = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "2 kilo chini add karo"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r_chini["executed"])
        self.assertEqual(r_chini["inference"]["intent"], "stock.add")
        self.assertIn("Sugar (Cheeni)", r_chini["inference"]["summary"])
        self.assertAlmostEqual(self._req("/api/stock/products/14")[1]["stock_amount"], before_sugar + 2.0)

        before_dhaniya = self._req("/api/stock/products/17")[1]["stock_amount"]
        code, r_dhaniya = self._req(
            "/api/voice/execute",
            "POST",
            {"transcript": "hara dhaniya add karo"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(r_dhaniya["executed"])
        self.assertIn("Dhaniya Patta", r_dhaniya["inference"]["summary"])
        self.assertAlmostEqual(self._req("/api/stock/products/17")[1]["stock_amount"], before_dhaniya + 1.0)

        # New product via voice (fail-closed first, then confirmed with force=True)
        code, r_new = self._req("/api/voice/execute", "POST", {"transcript": "add 1 kg suji"})
        self.assertEqual(code, 200)
        self.assertFalse(r_new["executed"])
        self.assertEqual(r_new["inference"]["intent"], "product.create_and_add")
        code, r_new_exec = self._req("/api/voice/execute", "POST", {"transcript": "add 1 kg suji", "force": True})
        self.assertEqual(code, 200)
        self.assertTrue(r_new_exec["executed"])

        # 8. Fail-closed unknown
        code, unk = self._req("/api/voice/execute", "POST", {"transcript": "xyzzzy unknown gibberish"})
        self.assertEqual(code, 200)
        self.assertFalse(unk["executed"])
        self.assertEqual(unk["inference"]["intent"], "unknown")


if __name__ == "__main__":
    unittest.main(verbosity=2)
