"""Build the read-only Romanian address index from a public OSM extract."""
import re
import sqlite3
import sys
import unicodedata

import osmium


def key(text):
    plain = unicodedata.normalize("NFD", text.lower())
    return " ".join("".join(c for c in plain if not unicodedata.combining(c)).split())


def coordinates(item):
    if item.is_node() and item.location.valid():
        return item.location.lat, item.location.lon
    if item.is_way() and item.nodes:
        # Use the bounding box centre of the building footprint.
        points = [(n.lat, n.lon) for n in item.nodes if n.location.valid()]
        if points and len(points) == len(item.nodes):
            return tuple((min(axis) + max(axis)) / 2 for axis in zip(*points))
    return None


def build(source, destination):
    db = sqlite3.connect(destination)
    db.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        CREATE TABLE places (city TEXT, lat REAL, lon REAL);
        CREATE TABLE houses (city TEXT, street TEXT, number TEXT, lat REAL, lon REAL);
    """)
    features = (osmium.FileProcessor(source).with_locations("sparse_mem_array")
                .with_filter(osmium.filter.KeyFilter("addr:housenumber", "place")))
    for item in features:
        tags = item.tags
        if item.is_node() and tags.get("place") in ("city", "town", "village", "hamlet"):
            name = key(tags.get("name", ""))
            point = coordinates(item)
            if name and point:
                db.execute("INSERT INTO places VALUES (?,?,?)", (name, *point))
        # Never assign a street to a settlement by proximity alone.
        if not (tags.get("addr:city") and tags.get("addr:street") and tags.get("addr:housenumber")):
            continue
        city = key(tags["addr:city"])
        street = re.sub(r"^(strada|str\.?)\s+", "", key(tags["addr:street"]))
        number = key(tags["addr:housenumber"]).replace(" ", "")
        if not city or not street or not re.fullmatch(r"[0-9]+[a-z]?(?:[-/][0-9]+[a-z]?)?", number):
            continue
        point = coordinates(item)
        if point:
            db.execute("INSERT INTO houses VALUES (?,?,?,?,?)", (city, street, number, *point))

    # Do not publish a single building as a street centre. Street estimates
    # are rounded and require multiple distinct numbers in the same area.
    db.executescript("""
        CREATE INDEX place_lookup ON places(city);
        CREATE INDEX house_lookup ON houses(city, street, number);
        CREATE TABLE streets AS
          SELECT city, street, round(avg(lat), 3) AS lat, round(avg(lon), 3) AS lon
          FROM houses GROUP BY city, street
          HAVING count(DISTINCT number) > 1 AND max(lat)-min(lat) < 0.1 AND max(lon)-min(lon) < 0.15;
        CREATE UNIQUE INDEX street_lookup ON streets(city, street);
    """)
    for table in ("places", "streets", "houses"):
        count = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        if not count:
            raise ValueError(f"No {table} found in the extract")
        print(f"{table}: {count}")
    db.close()


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
