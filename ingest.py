"""Read source files in order, preserving original files for reference."""

import io
import itertools
import posixpath
import re
import zipfile
from urllib.parse import unquote

from lxml import etree, html
from pypdf import PdfReader


def xml(data):
    return etree.fromstring(
        data, etree.XMLParser(resolve_entities=False, no_network=True)
    )


def epub(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(x.file_size for x in z.infolist()) > 180_000_000:
            raise ValueError("EPUB too large")
        opf = (
            xml(z.read("META-INF/container.xml"))
            .find(".//{*}rootfile")
            .get("full-path")
        )
        doc = xml(z.read(opf))
        files = {i.get("id"): i.get("href") for i in doc.findall(".//{*}item")}
        for item in doc.findall(".//{*}itemref"):
            name = posixpath.normpath(
                posixpath.join(
                    posixpath.dirname(opf), unquote(files[item.get("idref")])
                )
            )
            page = html.fromstring(
                z.read(name), parser=html.HTMLParser(encoding="utf8")
            )
            if name.endswith(
                (
                    "/imprint.xhtml",
                    "/uncopyright.xhtml",
                    "/titlepage.xhtml",
                    "/halftitlepage.xhtml",
                    "/colophon.xhtml",
                )
            ):
                continue
            for el in page.xpath(
                '//script|//style|//a[@epub:type="noteref"]'.replace(
                    "@epub:type", '@*[name()="epub:type"]'
                )
            ):
                el.drop_tree()
            body = page.find("body")
            if body is None:
                continue
            sections = body.xpath(
                './/section[starts-with(@id,"chapter-") and not(ancestor::section[starts-with(@id,"chapter-")])]'
            )
            for section in sections if len(sections) > 1 else [body]:
                title = page.findtext("head/title") or name.split("/")[-1]
                if section is not body:
                    title = section.get("id").replace("-", " ").title()
                for el in section.xpath(
                    ".//p|.//h1|.//h2|.//h3|.//li|.//br|.//tr|.//div"
                ):
                    el.tail = "\n\n" + (el.tail or "")
                text = re.sub(r"\n\s*\n", "\n\n", section.text_content().strip())
                if text:
                    yield title, text, None


patterns = {
    16: r"^CHAPTER [IVX]+\..+$",
    5: r"^BOOK [IVX]+\.$",
    14: r"^SECTION [IVX]+\.$",
    15: r"^(?:CHAPTER [IVX]+.*|INTRODUCTION|PREFACE TO THE .+)$",
    19: r"^ *(?:FIRST|SECOND|THIRD) SECTION$",
    20: r"^CHAPTER [IVX]+\.$",
    21: r"^BOOK [IVX]+$",
    43: r"^BOOK [IVX]+$",
    22: r"^Chapter [IVX]+\..+$",
    118: r"^CHAPTER [IVX]+$",
    12: r"^THEAETETUS$",
    47: r"^ *[IVX]+\.  [A-Z ]+$",
    63: r"^ +(?:Isa|Katha|Kena)-Upanishad$",
}


def plain(data, seed):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError:
        text = data.decode("cp1252", errors="replace")
    text = text.replace("\r", "").strip()
    if re.search(r"(?i)<(?:html|!doctype html)|\x00", text[:1000]):
        raise ValueError("Expected readable text")
    text = re.split(r"(?im)^\*{3} *START OF .*PROJECT GUTENBERG.*$", text, maxsplit=1)[
        -1
    ]
    text = re.split(
        r"(?im)^(?:\*{3} *END OF .*PROJECT GUTENBERG|End of .*Project Gutenberg)",
        text,
        maxsplit=1,
    )[0]
    matches = list(
        re.finditer(
            patterns.get(
                seed,
                r"(?i)^(?:chapter|book|section|part) +(?:[ivxlcdm]+|\d+|\w+)\b[^\n]{0,100}$",
            ),
            text,
            re.MULTILINE,
        )
    )
    if seed == 12:
        matches = matches[-1:]
    if seed == 63:
        matches = matches[::2]
    cuts = []
    if not matches or len(text[: matches[0].start()].split()) > 100:
        cuts.append((0, "Introduction & front matter" if matches else "Full text"))
    for m in matches:
        title = m[0].strip()
        if seed in [14, 20, 118]:
            title += " · " + text[m.end() :].strip().split("\n")[0][:100].title()
        if title.isupper():
            title = re.sub(r"\b[IVXivx]+\b", lambda x: x[0].upper(), title.title())
        if seed == 12:
            title = "Theaetetus · Dialogue"
        cuts.append((m.start(), title.replace("_", "")))
    for j, (start, title) in enumerate(cuts):
        end = cuts[j + 1][0] if j + 1 < len(cuts) else len(text)
        yield title, re.sub(r"(?<!\n)\n(?!\n)", " ", text[start:end].strip()), None


def extract(data, suffix, seed=None):
    if not data or len(data) > 80000000:
        raise ValueError("File empty or larger than 80 MB")
    pages = None
    if suffix == ".pdf":
        pdf = PdfReader(io.BytesIO(data))
        pages = len(pdf.pages)
        if pages < 5:
            raise ValueError(f"Only {pages} pages. Possible preview.")
        texts = [p.extract_text() or "" for p in pdf.pages]
        if sum(len(x.split()) >= 25 for x in texts) < pages * 0.35:
            raise ValueError("Sparse PDF. Check preview or run OCR.")
        toc = {}
        for dest in pdf.outline:
            if isinstance(dest, list):
                continue
            page = pdf.get_destination_page_number(dest)
            if page is not None and 0 <= page < pages:
                toc[page] = dest.title
        if len(toc) < 2:
            toc = {
                j: t.strip().split("\n")[0]
                for j, t in enumerate(texts)
                if re.match(r"(?i)^chapter\s+\w+", t.strip())
            }
        if len(toc) < 2:
            toc = {
                j: f"Pages {j + 1}–{min(j + 12, pages)}" for j in range(0, pages, 12)
            }
        toc.setdefault(0, "Front matter")
        starts = sorted(toc) + [pages]
        parts = [
            (toc[a], "\n\n".join(texts[a:b]), a + 1)
            for a, b in itertools.pairwise(starts)
        ]
    elif suffix == ".epub":
        parts = list(epub(data))
    elif suffix == ".txt":
        parts = list(plain(data, seed))
    else:
        raise ValueError("Choose a PDF, EPUB or TXT file")
    parts = [(t, s.strip(), p) for t, s, p in parts if s.strip()]
    words = " ".join(s for _, s, _ in parts).lower().split()
    if (
        len(words) < 1500
        or len(set(words)) < 180
        or sum(w.isalpha() for w in words) < len(words) * 0.35
    ):
        raise ValueError("Too little readable text. Possible cover or sample.")
    if re.search(
        r"(?i)free preview|sample edition|end of (?:the |this )?sample|preview ends",
        " ".join(words[:200] + words[-200:]),
    ):
        raise ValueError("Preview notice detected")
    return parts, len(words), pages
