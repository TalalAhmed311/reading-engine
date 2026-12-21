"""Local, provider-independent interface. No running web server required."""

import argparse
import json
import sys
from pathlib import Path

import engine as e


def cli():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "action",
        choices=[
            "find",
            "contents",
            "read",
            "search",
            "show",
            "save",
            "generate",
            "import",
        ],
    )
    p.add_argument(
        "value", nargs="?", default="", help="Title fragment, book ID, query or file"
    )
    p.add_argument("--section", type=int, default=0)
    p.add_argument("--style", choices=list(e.STYLES), default="Overview")
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--limit", type=int, default=10000)
    p.add_argument("--replace", action="store_true")
    p.add_argument("--match", type=int, default=0)
    a = p.parse_args()
    e.init()
    with e.db() as c:
        if a.action == "import":
            f = Path(a.value)
            try:
                i = e.upload(f.name, f.read_bytes(), "", "", "", a.match)
                e.log(f.name, "Indexed as " + str(i))
                return i
            except Exception as err:
                e.log(f.name, str(err))
                raise
        if a.action == "search":
            return e.search(c, a.value)
        found = [
            dict(r)
            for r in c.execute("select id,title,author,chapters,hash from books")
            if str(r["id"]) == a.value
            or a.value.lower() in (r["title"] + " " + r["author"]).lower()
        ]
        if a.action == "find":
            return found
        if len(found) != 1:
            raise SystemExit("Choose one indexed ID using find.")
        i = found[0]["id"]
        n = a.section
        if a.action == "contents":
            return [
                dict(r)
                for r in c.execute(
                    "select n,title,page,length(text) chars from chapters where book=? order by n",
                    (i,),
                )
            ]
        if a.action == "read":
            if n < 1 or n > found[0]["chapters"] or a.offset < 0 or a.limit < 1:
                raise SystemExit("Choose a valid --section, --offset and --limit")
            return dict(
                c.execute(
                    "select title,page,substr(text,?,?) passage,length(text) total from chapters where book=? and n=?",
                    (a.offset + 1, a.limit, i, n),
                ).fetchone()
            )
        if a.action == "save":
            c.execute("begin immediate")
            old = c.execute(
                "select origin from summaries where book=? and n=? and style=?",
                (i, n, a.style),
            ).fetchone()
            if old and old[0] != "Selected passages" and not a.replace:
                raise SystemExit(
                    "Already saved. Use --replace only for an intentional revision."
                )
            e.save(c, i, n, a.style, "Reading skill", sys.stdin.read())
            return {"saved": i, "section": n, "style": a.style}
        return e.summary(c, i, n, a.style, a.action == "generate")


if __name__ == "__main__":
    print(json.dumps(cli(), ensure_ascii=False, indent=2))
