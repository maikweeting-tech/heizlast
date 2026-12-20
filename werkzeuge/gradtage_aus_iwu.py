"""Erzeugt src/gradtage.js aus der IWU-Datei „Gradtagzahlen-Deutschland.xlsx“.
Aufruf: python3 werkzeuge/gradtage_aus_iwu.py <pfad/Gradtagzahlen-Deutschland.xlsx>
G_t20/15 je DWD-Station aus den langjährigen Monatsmitteln (M_LTA_01..12) des Blatts „Data.TA.HD“:
  G = Σ_Monat HT_15 · (20 °C − θ_m,HT15)
  HT_15 = Heiztage (Tagesmittel ≤ 15 °C), θ_m,HT15 = Mittel der Außentemperatur dieser Tage.
Nur Stationen mit Zeitraum bis zum jüngsten Jahr und Vollständigkeit ≥ 0,9."""
import sys, json, datetime, openpyxl

wb = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)
stand = wb['Info']['L2'].value
ws = wb['Data.TA.HD']
rows = ws.iter_rows(values_only=True)
h = list(next(rows)); ix = {n: i for i, n in enumerate(h)}
lta = [ix['M_LTA_%02d' % m] for m in range(1, 13)]
hd, ta, meta = {}, {}, {}
for r in rows:
    if r[ix['Value_Condition_1']] != 15:
        continue
    q, sid = r[ix['Description_Quantity']], r[ix['ID_Station']]
    if q == 'Heating days':
        hd[sid] = [r[i] for i in lta]
    elif q and q.startswith('External air temperature, monthly average, averaging'):
        ta[sid] = [r[i] for i in lta]
    meta[sid] = (r[ix['Name_Station']], r[ix['Name_Region_Station']], r[ix['Year_PeriodStart_LTA']],
                 r[ix['Year_PeriodEnd_LTA']], r[ix['Completeness_Data_LTA']])
ende = max(m[3] for m in meta.values() if m[3])
liste = []
for sid, H in hd.items():
    T = ta.get(sid); name, land, von, bis, voll = meta[sid]
    if not T or any(x is None for x in H) or any(t is None for x, t in zip(H, T) if x) or bis != ende or (voll or 0) < 0.9:
        continue
    G = sum(x * (20 - t) for x, t in zip(H, T) if x)
    liste.append([sid, name, land, round(G), round(sum(H)), von, bis])
liste.sort(key=lambda x: (x[2], x[1]))
st = stand.strftime('%d.%m.%Y') if isinstance(stand, datetime.datetime) else str(stand)
js = ("/* Gradtagzahlen G_t20/15 je DWD-Station – erzeugt mit werkzeuge/gradtage_aus_iwu.py aus\n"
      f"   IWU „Gradtagzahlen-Deutschland.xlsx“ (Stand {st}), Datenquelle DWD CDC. Felder: ID, Station, Land, G_t20/15 in Kd/a,\n"
      "   Heiztage (≤ 15 °C) in d/a, Mittel von, bis. G = Σ HT_15 · (20 °C − θ_m,HT15). Werte prüfbedürftig. */\n"
      "'use strict';\n"
      f"const GRADTAGE_STAND = {json.dumps(st)};\n"
      f"const GRADTAGE = {json.dumps(liste, ensure_ascii=False, separators=(',', ':'))};\n"
      "if (typeof module !== 'undefined') module.exports = { GRADTAGE, GRADTAGE_STAND };\n")
open('src/gradtage.js', 'w', encoding='utf-8').write(js)
print(len(liste), 'Stationen, Zeitraum bis', ende, 'Stand', st)
