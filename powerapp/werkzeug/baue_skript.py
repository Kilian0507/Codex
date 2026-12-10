#!/usr/bin/env python3
"""Erzeugt powerapp/einrichten/lsv07-einrichten.js aus der Quelle und listen.json."""
import json, os
hier = os.path.dirname(os.path.abspath(__file__)); wurzel = os.path.dirname(hier)
schema = json.load(open(os.path.join(wurzel, 'schema', 'listen.json'), encoding='utf-8'))
src = open(os.path.join(wurzel, 'einrichten', 'lsv07-einrichten.src.js'), encoding='utf-8').read()
assert src.count('/*SCHEMA*/null') == 1
out = src.replace('/*SCHEMA*/null', json.dumps(schema, ensure_ascii=False, separators=(',', ':')))
open(os.path.join(wurzel, 'einrichten', 'lsv07-einrichten.js'), 'w', encoding='utf-8').write(out)
print(f"lsv07-einrichten.js: {len(out)//1024} KB, {len(schema['listen'])} Listen")
