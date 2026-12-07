"""Download IMD Pune gridded daily data (rainfall 0.25 deg, Tmax/Tmin 1.0 deg) and
aggregate it to district annual values.

  Rainfall : Pai et al. (2014), Mausam 65(1), 0.25 x 0.25 deg, 1901-present
  Tmax/Tmin: Srivastava et al. (2009), Atmos. Sci. Lett. 10, 1.0 x 1.0 deg, 1951-present

Run in GitHub Actions (see .github/workflows/refresh-data.yml) or locally:
  python scripts/imd_observed.py public/data/districts.geojson public/data/imd_observed.json
"""
import json, sys, time, io, calendar
import numpy as np, requests
from shapely.geometry import shape, Point
from shapely.strtree import STRtree
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import distance_transform_edt

URLS = {
    "rain": ("https://imdpune.gov.in/cmpg/Griddata/rainfall.php", "rain"),
    "tmax": ("https://imdpune.gov.in/cmpg/Griddata/maxtemp.php", "maxtemp"),
    "tmin": ("https://imdpune.gov.in/cmpg/Griddata/mintemp.php", "mintemp"),
}
R_LON = 66.5 + 0.25 * np.arange(135); R_LAT = 6.5 + 0.25 * np.arange(129)
T_LON = 67.5 + 1.0 * np.arange(31);  T_LAT = 7.5 + 1.0 * np.arange(31)
START = 1951

def fetch(var, year):
    url, field = URLS[var]
    for attempt in range(4):
        try:
            r = requests.post(url, data={field: str(year)}, timeout=300)
            r.raise_for_status()
            return r.content
        except Exception as e:
            print(f"  retry {var} {year}: {e}", flush=True); time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"failed {var} {year}")

def read(var, year):
    days = 366 if calendar.isleap(year) else 365
    nlat, nlon = (129, 135) if var == "rain" else (31, 31)
    raw = fetch(var, year)
    if len(raw) < days * nlat * nlon * 4:
        return None  # IMD returns an empty file for years not yet published
    a = np.frombuffer(raw[: days * nlat * nlon * 4], "<f4").reshape(days, nlat, nlon).astype(float)
    if var == "rain":
        a[a <= -998] = np.nan
    else:
        a[a > 99] = np.nan
    return a

def fill_nearest(a):
    m = np.isnan(a)
    if not m.any():
        return a
    idx = distance_transform_edt(m, return_distances=False, return_indices=True)
    return a[tuple(idx)]

def main(dpath, out):
    feats = json.load(open(dpath))["features"]
    geoms = [shape(f["geometry"]) for f in feats]
    tree = STRtree(geoms)
    LON, LAT = np.meshgrid(R_LON, R_LAT)  # (129,135)
    owner = np.full(LON.shape, -1)
    for (i, j), x in np.ndenumerate(LON):
        p = Point(x, LAT[i, j])
        for k in tree.query(p, predicate="intersects"):
            owner[i, j] = k; break
    cells = [np.argwhere(owner == k) for k in range(len(feats))]
    # districts too small to contain a 0.25 deg cell centre: nearest cell to representative point
    for k, f in enumerate(feats):
        if len(cells[k]) == 0:
            i = int(np.argmin(abs(R_LAT - f["properties"]["lat"]))); j = int(np.argmin(abs(R_LON - f["properties"]["lon"])))
            cells[k] = np.array([[i, j]])
    coslat = np.cos(np.radians(LAT))
    pts = np.stack([LAT.ravel(), LON.ravel()], -1)

    years, T, P, TX, TN = [], [], [], [], []
    india = {"T": [], "Tmax": [], "Tmin": [], "P": []}
    y = START
    while True:
        rain = read("rain", y); tmax = read("tmax", y); tmin = read("tmin", y)
        if rain is None or tmax is None or tmin is None:
            print("stop at", y, "(not yet published)"); break
        print("year", y, flush=True)
        p_ann = np.nansum(rain, 0); p_ann[np.all(np.isnan(rain), 0)] = np.nan  # mm/yr
        fields = {}
        for name, arr in [("tmax", tmax), ("tmin", tmin)]:
            ann = fill_nearest(np.nanmean(arr, 0))
            f = RegularGridInterpolator((T_LAT, T_LON), ann, bounds_error=False, fill_value=None)
            fields[name] = f(pts).reshape(LON.shape)
        tmean = (fields["tmax"] + fields["tmin"]) / 2
        land = ~np.isnan(p_ann)
        def agg(a, k):
            c = cells[k]; v = a[c[:, 0], c[:, 1]]; w = coslat[c[:, 0], c[:, 1]]
            ok = ~np.isnan(v)
            if not ok.any():
                return float("nan")
            return float((v[ok] * w[ok]).sum() / w[ok].sum())
        T.append([round(agg(tmean, k), 2) for k in range(len(feats))])
        TX.append([round(agg(fields["tmax"], k), 2) for k in range(len(feats))])
        TN.append([round(agg(fields["tmin"], k), 2) for k in range(len(feats))])
        P.append([round(agg(p_ann, k)) if not np.isnan(agg(p_ann, k)) else None for k in range(len(feats))])
        w = coslat * land
        india["T"].append(round(float((np.nan_to_num(tmean) * w).sum() / w.sum()), 2))
        india["Tmax"].append(round(float((np.nan_to_num(fields["tmax"]) * w).sum() / w.sum()), 2))
        india["Tmin"].append(round(float((np.nan_to_num(fields["tmin"]) * w).sum() / w.sum()), 2))
        india["P"].append(round(float((np.nan_to_num(p_ann) * w).sum() / w.sum())))
        years.append(y); y += 1

    tr = lambda m: [list(r) for r in zip(*m)]  # -> [district][year]
    clean = lambda v: None if v is None or (isinstance(v, float) and np.isnan(v)) else v
    payload = {
        "source": "IMD Pune gridded data: rainfall 0.25deg (Pai et al. 2014), Tmax/Tmin 1.0deg (Srivastava et al. 2009)",
        "kind": "observed",
        "generated": time.strftime("%Y-%m-%d"),
        "years": years,
        "T": [[clean(v) for v in r] for r in tr(T)],
        "Tmax": [[clean(v) for v in r] for r in tr(TX)],
        "Tmin": [[clean(v) for v in r] for r in tr(TN)],
        "P": [[clean(v) for v in r] for r in tr(P)],
        "india": india,
    }
    json.dump(payload, open(out, "w"), separators=(",", ":"))
    print("wrote", out, len(years), "years")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
