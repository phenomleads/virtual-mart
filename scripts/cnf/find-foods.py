#!/usr/bin/env python3
"""Search the Canadian Nutrient File (Health Canada, Open Government Licence - Canada) for food names.

Usage: python3 scripts/cnf/find-foods.py <cnf csv dir> <word> [<word> ...]
Prints FoodID and English description for foods whose description contains every word.
"""
import csv
import sys

folder, words = sys.argv[1], [w.lower() for w in sys.argv[2:]]
with open(f"{folder}/FOOD NAME.csv", encoding="latin-1", newline="") as f:
    for row in csv.DictReader(f):
        desc = row["FoodDescription"]
        if all(w in desc.lower() for w in words):
            print(row["FoodID"], desc)
