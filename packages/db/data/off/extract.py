"""Keeps the products sold in the Philippines from the Open Food Facts CSV export, read from stdin.

Usage (streams the 1.6 GB export; nothing large is saved):
  curl -sL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz | gunzip \
    | python3 -I extract.py > ph.jsonl
Data (c) Open Food Facts contributors, ODbL 1.0. Product photos CC BY-SA.
"""
import csv
import json
import sys

csv.field_size_limit(10**8)
KEEP = ["code", "product_name", "brands", "serving_size", "serving_quantity", "energy-kcal_100g", "proteins_100g",
        "carbohydrates_100g", "fat_100g", "fiber_100g", "image_small_url"]
r = csv.reader(sys.stdin, delimiter="\t", quoting=csv.QUOTE_NONE)
head = next(r)
at = {k: head.index(k) for k in KEEP + ["countries_tags"]}
n = 0
for row in r:
    if len(row) != len(head) or "en:philippines" not in row[at["countries_tags"]].split(","):
        continue
    sys.stdout.write(json.dumps({k: row[at[k]] for k in KEEP}, ensure_ascii=False) + "\n")
    n += 1
print(n, "products", file=sys.stderr)
