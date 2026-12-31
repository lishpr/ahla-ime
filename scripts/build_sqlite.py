#!/usr/bin/env python3
"""
Compile the Shanghainese post-processing & annotation layer into a tiny,
read-only SQLite database (native/data/shanghai_ime.sqlite) designed for
iOS Keyboard Extension Jetsam safety (< 5 MB RAM footprint).

Tables:
  - meta              (key, value)
  - shanghai_map      (mandarin, word, yahwe, wugniu, simple, gloss, variants_json, weight, category)
  - yahwe_chars       (ch PRIMARY KEY, reading)
  - yahwe_words       (word PRIMARY KEY, reading)
  - wugniu_chars      (ch PRIMARY KEY, reading)
  - shanghai_places   (name PRIMARY KEY)
  - shanghai_native   (word PRIMARY KEY)
  - next_associations (prev_word, next_word, ord)
  - bigram_lm         (pair PRIMARY KEY, score)  # Pinyin2Hanzi MIT char-level 2-gram
  - char_first_stroke (ch PRIMARY KEY, stroke)  # rime/rime-stroke first stroke (h/s/p/n/z)
"""

import json
import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
NATIVE_DATA_DIR = os.path.join(ROOT, "native", "data")
STAGING_PATH = os.path.join(NATIVE_DATA_DIR, "_staging.json")
DB_PATH = os.path.join(NATIVE_DATA_DIR, "shanghai_ime.sqlite")


def read_pair_tsv(path):
    pairs = {}
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\r\n")
            if not line or "\t" not in line:
                continue
            k, v = line.split("\t", 1)
            k = k.strip()
            v = v.strip()
            if k and v and k not in pairs:
                pairs[k] = v
    return pairs


def main():
    if not os.path.exists(STAGING_PATH):
        print(f"ERROR: Missing {STAGING_PATH}. Run node scripts/export_native_assets.mjs first.", file=sys.stderr)
        sys.exit(1)

    with open(STAGING_PATH, "r", encoding="utf-8") as f:
        staging = json.load(f)

    yahwe_chars = read_pair_tsv(os.path.join(DATA_DIR, "yahwe_chars.tsv"))
    yahwe_words = read_pair_tsv(os.path.join(DATA_DIR, "yahwe_words.tsv"))
    wugniu_chars = read_pair_tsv(os.path.join(DATA_DIR, "wugniu_chars.tsv"))
    bigram_path = os.path.join(DATA_DIR, "bigram_lm.tsv")
    bigram_rows = []
    if os.path.exists(bigram_path):
        with open(bigram_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.rstrip("\r\n")
                if not line or "\t" not in line:
                    continue
                k, v = line.split("\t", 1)
                try:
                    bigram_rows.append((k, float(v) / 100.0))
                except ValueError:
                    continue

    stroke_path = os.path.join(ROOT, "raw_dicts", "stroke.dict.yaml")
    first_stroke_map = {}
    if os.path.exists(stroke_path):
        in_body = False
        valid_strokes = {"h", "s", "p", "n", "z"}
        with open(stroke_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.rstrip("\r\n")
                if not in_body:
                    if line == "...":
                        in_body = True
                    continue
                if not line or line.startswith("#") or "\t" not in line:
                    continue
                parts = line.split("\t")
                ch = parts[0].strip()
                code = parts[1].strip().lower()
                if len(ch) == 1 and code and code[0] in valid_strokes and ch not in first_stroke_map:
                    # Keep BMP CJK + chars present in yahwe_chars / common dicts (keeps DB tiny!)
                    cp = ord(ch)
                    if (0x4E00 <= cp <= 0x9FFF) or (ch in yahwe_chars) or (ch in wugniu_chars):
                        first_stroke_map[ch] = code[0]

    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    cur.execute("PRAGMA page_size = 4096;")
    cur.execute("PRAGMA journal_mode = OFF;")
    cur.execute("PRAGMA synchronous = OFF;")

    cur.executescript(
        """
        CREATE TABLE meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE shanghai_map (
            mandarin TEXT NOT NULL,
            word TEXT NOT NULL,
            yahwe TEXT NOT NULL DEFAULT '',
            wugniu TEXT NOT NULL DEFAULT '',
            simple TEXT NOT NULL DEFAULT '',
            gloss TEXT NOT NULL DEFAULT '',
            variants_json TEXT NOT NULL DEFAULT '[]',
            weight INTEGER NOT NULL DEFAULT 80,
            category TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX idx_shanghai_map_mandarin ON shanghai_map(mandarin, weight DESC);

        CREATE TABLE yahwe_chars (
            ch TEXT PRIMARY KEY,
            reading TEXT NOT NULL
        ) WITHOUT ROWID;

        CREATE TABLE yahwe_words (
            word TEXT PRIMARY KEY,
            reading TEXT NOT NULL
        ) WITHOUT ROWID;

        CREATE TABLE wugniu_chars (
            ch TEXT PRIMARY KEY,
            reading TEXT NOT NULL
        ) WITHOUT ROWID;

        CREATE TABLE shanghai_places (
            name TEXT PRIMARY KEY
        ) WITHOUT ROWID;

        CREATE TABLE shanghai_native (
            word TEXT PRIMARY KEY
        ) WITHOUT ROWID;

        CREATE TABLE next_associations (
            prev_word TEXT NOT NULL,
            next_word TEXT NOT NULL,
            ord INTEGER NOT NULL,
            PRIMARY KEY (prev_word, ord)
        ) WITHOUT ROWID;

        CREATE TABLE bigram_lm (
            pair TEXT PRIMARY KEY,
            score REAL NOT NULL
        ) WITHOUT ROWID;

        CREATE TABLE char_first_stroke (
            ch TEXT PRIMARY KEY,
            stroke TEXT NOT NULL
        ) WITHOUT ROWID;
        """
    )

    cur.executemany(
        """
        INSERT INTO shanghai_map
            (mandarin, word, yahwe, wugniu, simple, gloss, variants_json, weight, category)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                item["mandarin"],
                item["word"],
                item.get("yahwe", ""),
                item.get("wugniu", ""),
                item.get("simple", ""),
                item.get("gloss", ""),
                json.dumps(item.get("variants", []), ensure_ascii=False),
                int(item.get("weight", 80)),
                item.get("category", ""),
            )
            for item in staging["shanghai_map"]
        ],
    )

    cur.executemany("INSERT INTO yahwe_chars (ch, reading) VALUES (?, ?)", list(yahwe_chars.items()))
    cur.executemany("INSERT INTO yahwe_words (word, reading) VALUES (?, ?)", list(yahwe_words.items()))
    cur.executemany("INSERT INTO wugniu_chars (ch, reading) VALUES (?, ?)", list(wugniu_chars.items()))
    cur.executemany("INSERT INTO shanghai_places (name) VALUES (?)", [(n,) for n in staging["shanghai_places"]])
    cur.executemany("INSERT INTO shanghai_native (word) VALUES (?)", [(w,) for w in staging["shanghai_native"]])

    assoc_rows = []
    for prev_word, next_list in staging["next_associations"].items():
        for idx, next_word in enumerate(next_list):
            assoc_rows.append((prev_word, next_word, idx))
    cur.executemany(
        "INSERT INTO next_associations (prev_word, next_word, ord) VALUES (?, ?, ?)",
        assoc_rows,
    )
    if bigram_rows:
        cur.executemany("INSERT OR IGNORE INTO bigram_lm (pair, score) VALUES (?, ?)", bigram_rows)
    if first_stroke_map:
        cur.executemany(
            "INSERT OR IGNORE INTO char_first_stroke (ch, stroke) VALUES (?, ?)",
            list(first_stroke_map.items()),
        )

    max_map_len = max((len(item["mandarin"]) for item in staging["shanghai_map"]), default=1)
    max_yahwe_len = max((len(w) for w in yahwe_words.keys()), default=1)

    cur.executemany(
        "INSERT INTO meta (key, value) VALUES (?, ?)",
        [
            ("schema_version", "1"),
            ("default_reading", "yahwe_zaonhe"),
            ("max_map_key_len", str(max_map_len)),
            ("max_yahwe_word_len", str(max(6, min(max_yahwe_len, 8)))),
            ("shanghai_map_count", str(len(staging["shanghai_map"]))),
            ("yahwe_chars_count", str(len(yahwe_chars))),
            ("yahwe_words_count", str(len(yahwe_words))),
            ("wugniu_chars_count", str(len(wugniu_chars))),
            ("shanghai_places_count", str(len(staging["shanghai_places"]))),
            ("shanghai_native_count", str(len(staging["shanghai_native"]))),
            ("next_assoc_count", str(len(assoc_rows))),
            ("bigram_lm_count", str(len(bigram_rows))),
            ("char_first_stroke_count", str(len(first_stroke_map))),
        ],
    )

    conn.commit()
    cur.execute("ANALYZE;")
    cur.execute("VACUUM;")
    conn.close()

    os.remove(STAGING_PATH)

    size_bytes = os.path.getsize(DB_PATH)
    size_mb = size_bytes / (1024 * 1024)
    print(f"Built {DB_PATH} ({size_mb:.2f} MB / {size_bytes:,} bytes)")
    print(f"  shanghai_map      : {len(staging['shanghai_map']):,}")
    print(f"  yahwe_chars       : {len(yahwe_chars):,}")
    print(f"  yahwe_words       : {len(yahwe_words):,}")
    print(f"  wugniu_chars      : {len(wugniu_chars):,}")
    print(f"  shanghai_places   : {len(staging['shanghai_places']):,}")
    print(f"  shanghai_native   : {len(staging['shanghai_native']):,}")
    print(f"  next_associations : {len(assoc_rows):,}")
    print(f"  bigram_lm         : {len(bigram_rows):,}")
    print(f"  char_first_stroke : {len(first_stroke_map):,}")


if __name__ == "__main__":
    main()
