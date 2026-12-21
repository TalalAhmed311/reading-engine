"""Optional conservative batch download for additional catalog candidates."""

import json
import re
import time

import httpx

import engine as e

# Minimum body words, expected identifying terms in PG front matter.
LEADS = {
    6: (35000, "organum bacon"),
    64: (7000, "celestial arnold"),
    71: (12000, "analects confucius"),
    81: (100000, "koran"),
    132: (3000, "dhammapada"),
    134: (120000, "new testament"),
}


def validate(data, minimum, terms):
    text = data.decode("utf-8-sig")
    if not all(x in text[:4000].lower() for x in terms.split()):
        raise ValueError("Check edition or author")
    if not re.search(r"(?im)^Language: English", text[:5000]):
        raise ValueError("Cannot confirm English")
    if not re.search(r"(?im)^\*\*\* *END OF .*PROJECT GUTENBERG", text):
        raise ValueError("Missing end marker")
    parts, words, _ = e.extract(data, ".txt")
    if words < minimum:
        raise ValueError(f"Only {words} words")
    return len(parts), words


def run():
    e.init()
    with e.db() as c:
        ready = {r[0] for r in c.execute("select id from books")}
    (e.LIB / "reports").mkdir(exist_ok=True)
    with (e.LIB / "reports" / "acquisition.jsonl").open("a") as log:
        for i, (minimum, terms) in LEADS.items():
            if i in ready:
                continue
            b = e.BY[i]
            n = b["candidates"][0]
            url = f"https://www.gutenberg.org/cache/epub/{n}/pg{n}.txt"
            result = {"title": b["title"], "url": url}
            try:
                data = httpx.get(url, timeout=25).raise_for_status().content
                sections, words = validate(data, minimum, terms)
                result.update(
                    status="downloaded",
                    id=e.upload(f"pg{n}.txt", data, "", "", "", i),
                    words=words,
                    sections=sections,
                    sha256=e.hashlib.sha256(data).hexdigest(),
                )
            except Exception as exc:  # noqa: BLE001 - isolate each acquisition failure
                result.update(status="unavailable", reason=str(exc))
            print(json.dumps(result), file=log, flush=True)
            print(b["title"], result["status"])
            time.sleep(2)


if __name__ == "__main__":
    run()
