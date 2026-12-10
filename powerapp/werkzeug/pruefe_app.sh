#!/bin/sh
# Baut die App-Quelltexte und prüft alle Formeln mit der Power-Fx-Bibliothek.
set -e
cd "$(dirname "$0")/.."
python3 app/gen/bau.py
dotnet run --project werkzeug/fxpruef -c Release -- app/pruefung/formeln.json app/pruefung/namen.json
