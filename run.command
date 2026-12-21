#!/bin/bash
set -eu
cd "$(dirname "$0")"
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,11) else "Install Python 3.11 or newer from python.org first.")'
if [ ! -x .venv/bin/python ]; then
    python3 -m venv .venv
fi
if ! cmp -s requirements.txt .venv/folio-requirements.txt; then
    .venv/bin/python -m pip install -r requirements.txt
    cp requirements.txt .venv/folio-requirements.txt
fi
if [ "$(uname)" = Darwin ]; then
    (for i in {1..60}; do
        if curl -fsS -o /dev/null http://127.0.0.1:7331/api/library 2>/dev/null; then
            open http://127.0.0.1:7331/
            exit
        fi
        sleep 1
    done) &
fi
exec .venv/bin/python app.py
