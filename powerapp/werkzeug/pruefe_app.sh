#!/bin/sh
# Baut die App-Quelltexte und prüft alle Formeln mit der Power-Fx-Bibliothek:
#   fxpruef  Syntax und bekannte Namen
#   fxtyp    Typen (Listen-Spalten, Steuerelemente, Variablen, Sammlungen, Patch gegen das Schema)
set -e
cd "$(dirname "$0")/.."
python3 app/gen/bau.py
dotnet run --project werkzeug/fxpruef -c Release -- app/pruefung/formeln.json app/pruefung/namen.json
dotnet run --project werkzeug/fxtyp -c Release -- app/pruefung/typen.json
