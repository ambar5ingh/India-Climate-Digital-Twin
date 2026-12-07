"""Build district-level CMIP6 projections (SSP2-4.5, SSP5-8.5) from the Pangeo
CMIP6 public archive on Google Cloud (gs://cmip6, anonymous access).

For each model: monthly tas/pr -> annual means over the India window, change
relative to the model's own 1995-2014 historical baseline, bilinearly sampled at
each district's representative point. Ensemble median across models, then an
11-year centred running mean to suppress interannual noise.

Output: projections.json (deltas, to be added to the IMD baseline in the app).
"""
import json, sys
import numpy as np, pandas as pd, xarray as xr, gcsfs

CATALOG = "https://storage.googleapis.com/cmip6/pangeo-cmip6.csv"
MODELS = ["ACCESS-CM2", "BCC-CSM2-MR", "CanESM5", "CMCC-ESM2", "CNRM-CM6-1", "EC-Earth3",
          "GFDL-ESM4", "IITM-ESM", "INM-CM5-0", "IPSL-CM6A-LR", "MIROC6", "MPI-ESM1-2-HR",
          "MRI-ESM2-0", "NorESM2-MM", "UKESM1-0-LL", "TaiESM1"]
EXPS = ["historical", "ssp245", "ssp585"]
BASE = (1995, 2014)
YEARS = np.arange(2015, 2101)

districts, out = sys.argv[1], sys.argv[2]
cat = pd.read_csv(sys.argv[3] if len(sys.argv) > 3 else CATALOG)
fs = gcsfs.GCSFileSystem(token="anon")
feats = json.load(open(districts))["features"]
lon = xr.DataArray([f["properties"]["lon"] for f in feats], dims="d")
lat = xr.DataArray([f["properties"]["lat"] for f in feats], dims="d")

def pick_member(model):
    c = cat[(cat.source_id == model) & (cat.table_id == "Amon") & cat.variable_id.isin(["tas", "pr"])
            & cat.experiment_id.isin(EXPS)]
    ok = c.groupby("member_id").apply(lambda x: len(set(zip(x.experiment_id, x.variable_id))) == 6)
    mem = sorted(ok[ok].index, key=lambda m: (not m.startswith("r1i1p1"), m))
    return (mem[0], c[c.member_id == mem[0]]) if mem else (None, None)

def load(rows, exp, var):
    r = rows[(rows.experiment_id == exp) & (rows.variable_id == var)].sort_values("version").iloc[-1]
    ds = xr.open_zarr(fs.get_mapper(r.zstore), consolidated=True, decode_times=True, use_cftime=True)
    da = ds[var]
    if "lon" not in da.dims:
        da = da.rename({"longitude": "lon", "latitude": "lat"}) if "longitude" in da.dims else da
    if da.lat[0] > da.lat[-1]:
        da = da.sortby("lat")
    da = da.sel(lat=slice(2, 41), lon=slice(62, 102)).load()
    yr = da["time"].dt.year
    ann = da.groupby(yr).mean("time").load()
    return ann

results = {}
used = []
for m in MODELS:
    mem, rows = pick_member(m)
    if mem is None:
        print("skip", m); continue
    try:
        res = {}
        for var in ["tas", "pr"]:
            h = load(rows, "historical", var)
            base = h.sel(year=slice(*BASE)).mean("year")
            for exp in ["ssp245", "ssp585"]:
                s = load(rows, exp, var).sel(year=slice(2015, 2100))
                delta = s - base if var == "tas" else (s / base - 1.0) * 100.0
                v = delta.interp(lon=lon, lat=lat, method="linear")
                # fall back to nearest where linear gives NaN (edges)
                vn = delta.sel(lon=lon, lat=lat, method="nearest")
                v = v.fillna(vn).transpose("year", "d").values
                if v.shape[0] != len(YEARS):
                    v = pd.DataFrame(v, index=s.year.values).reindex(YEARS).interpolate(limit_direction="both").values
                res[(exp, var)] = v
            # historical deltas 1951-2014 for model-vs-obs comparison (all-India only)
            hd = (h - base) if var == "tas" else (h / base - 1.0) * 100.0
            res[("historical", var)] = hd.sel(year=slice(1951, 2014)).interp(lon=lon, lat=lat).fillna(
                hd.sel(year=slice(1951, 2014)).sel(lon=lon, lat=lat, method="nearest")).transpose("year", "d").values
        results[m] = res; used.append(f"{m} ({mem})")
        print("ok", m, mem, "SSP5-8.5 2081-2100 India-mean dT=%.2f" % np.nanmean(res[("ssp585", "tas")][-20:]), flush=True)
    except Exception as e:
        print("fail", m, repr(e)[:200], flush=True)

def smooth(a, w=11):
    df = pd.DataFrame(a)
    return df.rolling(w, center=True, min_periods=1).mean().values

area = np.array([f["properties"]["area"] for f in feats], float)
payload = {"years": YEARS.tolist(), "baseline": f"{BASE[0]}-{BASE[1]}", "models": used,
           "source": "CMIP6 via Pangeo Google Cloud archive (gs://cmip6)", "scenarios": {}}
for exp in ["ssp245", "ssp585"]:
    sc = {}
    for var, key, nd in [("tas", "dT", 2), ("pr", "dP", 1)]:
        stack = np.stack([results[m][(exp, var)] for m in results])  # model, year, d
        med = smooth(np.nanmedian(stack, 0))
        sc[key] = np.round(med.T, nd).tolist()  # d -> years
        india = (stack * area).sum(-1) / area.sum()  # model, year
        sc[key + "_india"] = {
            "p10": np.round(smooth(np.nanpercentile(india, 10, 0)[:, None])[:, 0], nd).tolist(),
            "p50": np.round(smooth(np.nanmedian(india, 0)[:, None])[:, 0], nd).tolist(),
            "p90": np.round(smooth(np.nanpercentile(india, 90, 0)[:, None])[:, 0], nd).tolist(),
        }
    payload["scenarios"][exp] = sc
hist = {}
for var, key, nd in [("tas", "dT", 2), ("pr", "dP", 1)]:
    stack = np.stack([results[m][("historical", var)] for m in results])
    india = (stack * area).sum(-1) / area.sum()
    hist[key + "_india"] = np.round(np.nanmedian(india, 0), nd).tolist()
payload["historical_model"] = {"years": list(range(1951, 2015)), **hist}
json.dump(payload, open(out, "w"), separators=(",", ":"))
print("wrote", out, "models:", len(used))
