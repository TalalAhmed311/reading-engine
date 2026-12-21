# Folio

A local English reading library for *The Foundations of Human Knowledge*. The shelf opens to 20 titles on disk, including 19 indexed books and a three-volume scan of Euclid’s *Elements*. Full catalog includes all 135 titles, including works you can add later. Open Shortlist or Reading path to follow the supplied sequences.

## Run on a Mac

Install Python 3.11 or later from python.org if needed. In Terminal, change into the unzipped reading-engine directory and run

```sh
bash run.command
```

The launcher creates a private Python environment, installs the dependencies from PyPI on first use, builds the local index, and opens http://127.0.0.1:7331 on macOS. Keep Terminal open. Press Control-C to stop. Subsequent launches can run offline. Do not expose this single-user service to a network. No account, model or Node installation is required.

To run manually, create a virtual environment, activate it, install with `python -m pip install -r requirements.txt`, then use `python app.py`. Run `python -m unittest -v` for isolated tests.

## Explore

- Open *The Problems of Philosophy*, select Chapter I under Contents, then choose Read section. Select text and use Note to save a highlight. Notebook entries return to their source. Continue reading restores the last section and scroll position. The progress percentage estimates the furthest point reached with equal weight per section, including front matter.
- Knowledge map connects curriculum topics to books. Open shared concepts for direct links to sections with frequent terms. These are keyword suggestions, not claims that two authors agree.
- Ask library searches the full indexed texts. Try “What is justice?” and open any result. Search uses sparse word vectors stored with an inverted index in SQLite, log-scaled term frequency, length normalization and inverse document frequency at query time. It is lexical and can miss synonyms. The lexical index does not require downloading embedding weights. Chunks stay inside their own sections.
- All 20 titles have short reading guides. Russell, Plato’s Republic, Darwin, Hume, Mill and Sun Tzu include section guides. Guides are interpretive study aids and should be checked against the original. Overview, Deep dive, Key ideas and Practical lessons are cached separately per book and section. Where a guide is missing, Selected passages shows representative original sentences, not generated prose. Practical passages use a heuristic and may not be advice.
- Select Original to open the source. Some browsers download EPUBs for opening in Apple Books. For PDFs with extractable text, the reader uses top-level bookmarks, chapter headings, or 12-page groups and links to the first original page of a group. EPUB order follows its spine and TXT headings are heuristic. Illustrations, tables and page layout may be lost in the extracted view.

## Grow the library

Use Add book, optionally matching an unavailable catalog entry, or select a missing title and choose Add my copy. Only import trusted, lawfully obtained, DRM-free files (PDF, EPUB or TXT, up to 80 MB). A matching catalog ID is a manual assertion of identity. Check the edition and language. Duplicate bytes are detected using SHA-256. Page count, text density, vocabulary, length, preview markers and file structure catch many bad downloads. A short genuine work or scan can be rejected, and a long excerpt can pass. Use OCR separately for scans. See library/reports/imports.jsonl after imports.

The included sources and reports are a snapshot. See [downloaded](library/reports/downloaded.csv), [unavailable](library/reports/unavailable.csv) and [credits](SOURCES.md). Ten PDF files cover eight titles. Select PDF on the book page to open a reference edition or Original PDF for titles indexed from PDF. Scans of Euclid are available for reading in a PDF viewer only. The Dhammapada reader uses OCR and may contain errors. Check quotations against the scan. The other text editions are reflowable, with word counts and section counts instead of invented page numbers. Upanishads is a three-text selection. The ten-part [original map](curriculum.md) preserves general recommendations without a named book and notes on interpretation.

With the virtual environment active, `python acquire.py` optionally checks six single-volume Project Gutenberg leads over HTTPS. It checks English headers, identifying terms, body length, end markers and text quality. It skips indexed IDs, logs each attempt in library/reports/acquisition.jsonl and continues on failures. Inspect downloaded editions before relying on them. William James’s two-volume Psychology is left for manual review. Full catalog also links to WorldCat. Check local copyright terms before downloading. The batch job is separate from app startup.

## Optional model

Folio works with an OpenAI-compatible chat completions endpoint. For a running local Ollama installation with an existing model, set the exact model tag reported by `ollama list` in Terminal before starting Folio.

```sh
export FOLIO_MODEL="your-installed-tag"
export FOLIO_BASE="http://127.0.0.1:11434/v1"
bash run.command
```

For a remote provider, set FOLIO_BASE to its HTTPS API base ending in /v1 and supply FOLIO_KEY in the environment securely if required. Never put credentials in the URL, repository or chat. Restart after changing settings. Only choose Generate or Answer if you are comfortable sending source text and questions to that endpoint. Remote calls can cost money. Reading, search, indexing and cached summaries do not call a provider.

Choose a missing style and click Generate. A section uses its complete extracted text, reducing long inputs in batches of roughly 11,000 characters. A whole book first fills missing section summaries and synthesizes them, which may take many calls. Successful sections survive interruption. Reopening a saved result reuses it even after switching models. For questions, generation uses the displayed retrieval sources. Check generated citations and claims against the text. Provider output quality and supported context size depend on your model.

## Any agent with local file and shell access

Point the agent to [skills/reading-library/SKILL.md](skills/reading-library/SKILL.md), or install the folder in its skill directory. It can use its own writing ability with no Folio provider configured. Example request: “Use the reading-library skill to summarize Chapter II of The Republic in Key ideas style and save it locally.” With the virtual environment active, inspect a source with

```sh
python folio.py find Russell
python folio.py contents 16
python folio.py read 16 --section 2 --offset 0 --limit 10000
python folio.py show 16 --section 2 --style Overview
```

The save command reads plain text on stdin. Section 0 is the book. A saved result is protected unless --replace is explicitly used. Refresh the page to see external edits.

## Storage and backups

Keep the entire folder. Stop Folio and back up library/ before upgrades. The SQLite database includes personal notes, reading state, cached summaries and indexes. It is not disposable. User originals are in library/imports/. No encryption is applied. The included public-domain source editions live in library/books/. To isolate personal state set FOLIO_HOME to another writable directory for all commands. The bundled books still come from this project. No analytics or background syncing is built in.
