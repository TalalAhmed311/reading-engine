import hashlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

import engine as e
from acquire import validate
from app import app


class ReaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = tempfile.TemporaryDirectory()
        cls.p = patch.object(e, "LIB", Path(cls.home.name))
        cls.p.start()
        cls.client = TestClient(app, headers={"x-folio": "1"})
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        cls.p.stop()
        cls.home.cleanup()

    def test_catalog(self):
        self.assertEqual(len(e.BY), 135)
        self.assertEqual(len({x for b in e.CAT for x in b["topics"]}), 25)
        self.assertEqual(sum("shortlist" in b for b in e.CAT), 20)
        self.assertEqual(sum("order" in b for b in e.CAT), 27)
        with e.db() as c:
            for b in e.CAT:
                if "file" in b:
                    self.assertEqual(
                        c.execute(
                            "select count(*) from chapters where book=?", (b["id"],)
                        ).fetchone()[0],
                        b["sections"],
                    )
                    self.assertGreater(
                        len(e.summary(c, b["id"], 0, "Overview")["body"]), 150
                    )
            self.assertIn(
                "The Republic", [x["title"] for x in e.search(c, "What is justice?")]
            )
            self.assertEqual(e.search(c, "the"), [])

    def test_pdf_editions(self):
        for b in e.CAT:
            urls = [
                (f"/api/pdf/{b['id']}/{k}", pdf)
                for k, pdf in enumerate(b.get("pdfs", []), 1)
            ]
            if b.get("file", "").endswith(".pdf"):
                urls.append((f"/api/file/{b['id']}", b))
            for url, pdf in urls:
                with self.subTest(url=url):
                    r = self.client.get(url)
                    self.assertEqual(r.headers["content-type"], "application/pdf")
                    self.assertEqual(
                        hashlib.sha256(r.content).hexdigest(), pdf["sha256"]
                    )
                    self.assertEqual(
                        len(PdfReader(io.BytesIO(r.content)).pages), pdf["pages"]
                    )
        self.assertEqual(self.client.get("/api/pdf/8/0").status_code, 404)
        self.assertEqual(self.client.get("/api/pdf/8/4").status_code, 404)
        self.assertEqual(self.client.get("/api/read/81/114").json()["page"], 611)
        self.assertEqual(self.client.get("/api/read/132/4").json()["page"], 21)

    def test_import(self):
        pdf = PdfWriter()
        pdf.add_blank_page(300, 500)
        buf = io.BytesIO()
        pdf.write(buf)
        for file, data in [
            ("cover.pdf", buf.getvalue()),
            ("bad.epub", b"junk"),
            ("sample.txt", b"Cover"),
        ]:
            self.assertEqual(
                self.client.post(
                    "/api/import", files={"file": (file, data)}
                ).status_code,
                400,
            )
        data = (
            "Chapter 1\n"
            + " ".join(f"word {j} example text" for j in range(900))
            + "\nChapter 2\nThe end."
        ).encode()
        i = e.upload("a.txt", data, "", "", "", 0)
        self.assertEqual(e.upload("b.txt", data, "", "", "", 0), i)
        self.assertEqual(len(self.client.get(f"/api/book/{i}").json()), 2)
        self.assertEqual(self.client.get(f"/api/file/{i}").content, data)
        with self.assertRaises(ValueError):
            validate(data, 100, "word")

    def test_notes(self):
        req = {"book": 16, "n": 2, "quote": "CHAPTER", "note": "example", "offset": 0}
        key = self.client.post("/api/notes", json=req).json()
        self.assertEqual(self.client.get("/api/notes").json()[0]["note"], "example")
        self.client.delete(f"/api/notes/{key}")
        self.assertFalse(self.client.get("/api/notes").json())
        self.assertEqual(
            self.client.post(
                "/api/notes", json=dict(req, quote="nonexistent")
            ).status_code,
            400,
        )

    def test_provider_and_cache(self):
        with (
            patch.object(e, "MODEL", "fake"),
            patch.object(e.httpx, "post") as generate,
            e.db() as c,
        ):
            generate.return_value.json.return_value = {
                "choices": [{"message": {"content": "Generated"}}]
            }
            s = e.summary(c, 20, 0, "Deep dive", True)
            count = generate.call_count
            self.assertGreater(count, 5)
            self.assertEqual(s["body"], "Generated")
            self.assertEqual(e.summary(c, 20, 0, "Deep dive", True), s)
            self.assertEqual(generate.call_count, count)
            self.assertEqual(e.summary(c, 20, 3, "Deep dive")["origin"], "fake")
            self.assertEqual(
                e.summary(c, 20, 3, "Key ideas")["origin"], "Selected passages"
            )

    def test_skill(self):
        args = [
            sys.executable,
            "folio.py",
            "save",
            "16",
            "--section",
            "2",
            "--style",
            "Key ideas",
        ]
        env = dict(os.environ, FOLIO_HOME=str(e.LIB))
        subprocess.run(
            args,
            input="Appearance varies.",
            text=True,
            env=env,
            check=True,
            capture_output=True,
        )
        response = self.client.post("/api/summary?book=16&n=2&style=Key%20ideas").json()
        self.assertEqual(response["body"], "Appearance varies.")
        self.assertNotEqual(
            subprocess.run(
                args, check=False, input="oops", text=True, env=env, capture_output=True
            ).returncode,
            0,
        )
