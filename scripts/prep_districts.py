"""Clean the simplified district GeoJSON and attach a stable id, title-cased names,
a representative point and area. Input: mapshaper-simplified LGD-based district
boundaries (github.com/datta07/INDIAN-SHAPEFILES). Output: public/data/districts.geojson
"""
import json, sys
from shapely.geometry import shape, mapping
from shapely.ops import transform

src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src))

FIX = str.maketrans({">": "a", "|": "i", "@": "u", "#": "u", "\\": "i", "_": "-"})

def tc(s):
    s = s.translate(FIX).replace("24parganas", "24 Parganas")
    small = {"and", "of"}
    return " ".join("-".join(p.capitalize() for p in w.split("-")) if w.lower() not in small else w.lower() for w in s.strip().split())

out = []
for f in d["features"]:
    p = f["properties"]
    if not f["geometry"] or not p.get("district"):
        continue
    g = shape(f["geometry"]).buffer(0)
    rp = g.representative_point()
    # approximate area in km2 (equirectangular at centroid latitude)
    import math
    lat = rp.y
    area = g.area * (111.32 ** 2) * math.cos(math.radians(lat))
    out.append({
        "type": "Feature",
        "geometry": json.loads(json.dumps(mapping(g), default=list)),
        "properties": {
            "name": tc(p["district"]),
            "state": tc(p["state"]).replace("&", "and"),
            "lon": round(rp.x, 3), "lat": round(rp.y, 3),
            "area": round(area),
        },
    })
out.sort(key=lambda f: (f["properties"]["state"], f["properties"]["name"]))
for i, f in enumerate(out):
    f["properties"]["id"] = i

def rnd(c):
    if isinstance(c, (int, float)):
        return round(c, 3)
    return [rnd(x) for x in c]
for f in out:
    f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
json.dump({"type": "FeatureCollection", "features": out}, open(dst, "w"), separators=(",", ":"))
print(len(out), "districts;", len({f['properties']['state'] for f in out}), "states/UTs")
