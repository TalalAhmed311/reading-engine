import json
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

import engine as e


@asynccontextmanager
async def lifespan(app):
    e.init()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)


@app.middleware("http")
async def local(req: Request, next):
    if req.method != "GET" and req.headers.get("x-folio") != "1":
        return JSONResponse({"detail": "Local requests only"}, 403)
    resp = await next(req)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    )
    return resp


@app.exception_handler(ValueError)
async def invalid(request, exc):
    return JSONResponse({"detail": str(exc)}, 400)


@app.exception_handler(e.httpx.HTTPError)
async def failed(request, exc):
    return JSONResponse(
        {"detail": "Provider unavailable. Check endpoint, model and credentials."}, 502
    )


@app.get("/api/library")
def library():
    with e.db() as c:
        data = {b["id"]: b.copy() for b in e.CAT}
        for r in c.execute("select * from books"):
            i = r["id"]
            if i in data and data[i].get("file") and data[i]["file"] != r["file"]:
                # A personal import for this title predates the bundled PDF.
                data[i]["edition"] = "Personal import"
                data[i]["pdfs"] = [e.BY[i]]
            data.setdefault(i, {}).update(
                dict(r), topics=json.loads(r["topics"]), ready=True
            )
        for b in data.values():
            if b.get("pdfs") and not b.get("ready"):
                b["scanGuide"] = e.GUIDES.get(str(b["id"]), "")
        return {
            "books": list(data.values()),
            "styles": list(e.STYLES),
            "model": e.MODEL,
            "provider": e.BASE if e.MODEL else "",
        }


@app.get("/api/book/{i}")
def chapters(i: int):
    with e.db() as c:
        return [
            dict(dict(r), concepts=json.loads(r["concepts"]))
            for r in c.execute(
                "select n,title,page,concepts from chapters where book=? order by n",
                (i,),
            )
        ]


@app.get("/api/read/{i}/{n}")
def read(i: int, n: int):
    with e.db() as c:
        row = c.execute(
            "select * from chapters where book=? and n=?", (i, n)
        ).fetchone()
        if not row:
            raise HTTPException(404)
        return dict(row)


@app.get("/api/file/{i}")
def source(i: int):
    with e.db() as c:
        b = c.execute("select file from books where id=?", (i,)).fetchone()
        if not b:
            raise HTTPException(404)
        folder = (
            e.ROOT / "library/books"
            if b[0] == e.BY.get(i, {}).get("file")
            else e.LIB / "imports"
        )
        return FileResponse(folder / b[0], content_disposition_type="inline")


@app.get("/api/pdf/{i}/{volume}")
def reference_pdf(i: int, volume: int):
    book = e.BY.get(i, {})
    editions = [book] if book.get("file", "").endswith(".pdf") else book.get("pdfs", [])
    if not 1 <= volume <= len(editions):
        raise HTTPException(404)
    return FileResponse(e.ROOT / "library/books" / editions[volume - 1]["file"])


@app.post("/api/summary")
def summary(book: int, n: int, style: str, generate: bool = False):
    with e.db() as c:
        return e.summary(c, book, n, style, generate)


@app.post("/api/ask")
def ask(q: str, generate: bool = False):
    with e.db() as c:
        hits = e.search(c, q)
    answer = ""
    if generate and hits:
        source = "\n".join(
            f"[{k}] {x['title']} — {x['heading']}\n{x['body']}"
            for k, x in enumerate(hits, 1)
        )
        answer = e.chat(
            "Answer the question using numbered citations like [1]. State what is unsupported.",
            q + "\n" + source,
        )
    return {"hits": hits, "answer": answer}


@app.post("/api/progress")
def progress(book: int, n: int, position: float):
    with e.db() as c:
        b = c.execute("select chapters from books where id=?", (book,)).fetchone()
        if not b or not 1 <= n <= b[0] or not 0 <= position <= 1:
            raise ValueError("Invalid position")
        pct = max(1, int(100 * (n - 1 + position) / b[0]))
        c.execute(
            "update books set progress=max(progress,?),current=?,position=?,touched=? where id=?",
            (pct, n, position, time.time(), book),
        )
        return pct


@app.get("/api/notes")
def notes():
    with e.db() as c:
        return [dict(x) for x in c.execute("select * from notes order by id desc")]


@app.post("/api/notes")
def note(data: dict):
    with e.db() as c:
        i, n, offset = int(data["book"]), int(data["n"]), int(data["offset"])
        quote, body = data["quote"], data["note"].strip()
        text = c.execute(
            "select text from chapters where book=? and n=?", (i, n)
        ).fetchone()
        if (
            not text
            or not (body or quote)
            or offset < 0
            or (
                quote
                and not text[0]
                .encode("utf-16-le")[offset * 2 :]
                .startswith(quote.encode("utf-16-le"))
            )
        ):
            raise ValueError("Select a passage or write a note")
        return c.execute(
            "insert into notes(book,n,quote,note,offset) values(?,?,?,?,?)",
            (i, n, quote, body, offset),
        ).lastrowid


@app.delete("/api/notes/{key}")
def delete(key: int):
    with e.db() as c:
        c.execute("delete from notes where id=?", (key,))


@app.post("/api/import")
def upload(
    file: UploadFile,
    title: str = Form(""),
    author: str = Form(""),
    topic: str = Form(""),
    match: int = Form(0),
):
    name = Path(file.filename).name
    try:
        i = e.upload(name, file.file.read(80000001), title, author, topic, match)
    except Exception as err:
        e.log(name, str(err))
        raise ValueError(
            str(err)
            if isinstance(err, ValueError)
            else "Could not parse file. Check format or encryption."
        ) from err
    e.log(name, f"Indexed as {i}")
    return i


@app.get("/curriculum")
def curriculum():
    return FileResponse(e.ROOT / "curriculum.md", media_type="text/plain")


app.mount("/", StaticFiles(directory=e.ROOT / "web", html=True))
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=7331)
