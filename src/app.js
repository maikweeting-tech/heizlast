/* Heizlast-App – Oberfläche. Rechenkern: calc.js. Keine Vorbelegungen (außer Bearbeiter laut Vorgabe). */
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SPEICHER = 'fh21.heizlast.v1';
const BAUTEILARTEN = ['Außenwand', 'Fenster', 'Außentür', 'Dach', 'Oberste Geschossdecke', 'Decke', 'Bodenplatte', 'Kellerdecke', 'Innenwand', 'Innentür', 'Sonstiges'];
const AUSRICHTUNG = ['', 'N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW', 'horizontal'];
let S, tab = 'start', G = null, RE = null;
const offen = new Set();
let vzAuf = false;   // Raumauswahl im Tab „Ausdruck“ nach dem Anklicken offen lassen

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('zeigen');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('zeigen'), 3500);
}
// Formelzeichen mit Index: "θ_int" → θ<sub>int</sub> (nach esc anwenden)
const idx = h => String(h).replace(/([A-Za-zΦθφηρεΔ̇])_([A-Za-z0-9äöüÖÄÜ]+(?:,[A-Za-z0-9]+)?)/g, '$1<sub>$2</sub>');
const datumDE = iso => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : (iso || ''));
const W = (x, d = 0) => fmt(x, d);

// ── Zustand ───────────────────────────────────────────────────────────────
function laden() {
  try { const z = JSON.parse(localStorage.getItem(SPEICHER) || 'null'); if (z && z.format === 'fh21.heizlast') return ergaenze(z); } catch (e) { /* leer */ }
  return ergaenze(leeresProjekt());
}
function ergaenze(z) {
  const L = leeresProjekt();
  z.projekt = Object.assign(L.projekt, z.projekt || {});
  z.optionen = Object.assign(L.optionen, z.optionen || {});
  ['erdreich', 'vmin', 'infiltration'].forEach(k => delete z.optionen[k]);   // alte Einzelvarianten
  z.normwerte = Object.assign(L.normwerte, z.normwerte || {});
  z.bauteile = z.bauteile || []; z.raeume = z.raeume || [];
  z.gebaeude = Object.assign({ geschosse: [], dach: '' }, z.gebaeude || {});
  // Altdateien: Formular-Entwurf als Raum übernehmen (Tab „Räume“ bearbeitet die Räume direkt)
  if ('entwurf' in z || 'entwurfVon' in z) {
    if (entwurfUebernehmen(z).angehaengt) setTimeout(() => toast('Ein nicht übernommener Raum aus der Datei wurde an die Raumliste angehängt.'), 0);
  }
  if (!z.raeume.some(r => r.id === z.raumAuswahl)) z.raumAuswahl = z.raeume.length ? z.raeume[0].id : '';
  // Energieausweis (ab Dezember 2026)
  const LE = leereEnergie();
  z.energie = Object.assign(LE, z.energie || {});
  z.energie.bedarf = Object.assign(leereEnergie().bedarf, z.energie.bedarf || {});
  if (!Array.isArray(z.energie.perioden) || !z.energie.perioden.length) z.energie.perioden = leereEnergie().perioden;
  if (!Array.isArray(z.normwerte.traeger)) z.normwerte.traeger = L.normwerte.traeger;
  return z;
}
let _sp;
function speichern() { clearTimeout(_sp); _sp = setTimeout(() => { try { localStorage.setItem(SPEICHER, JSON.stringify(S)); } catch (e) { toast('Speichern im Browser nicht möglich – bitte JSON exportieren.'); } }, 200); }

// Pfad: "normwerte.standorte.#id.te.wert"
function ziel(pfad) {
  const t = pfad.split('.'); let o = S;
  for (let i = 0; i < t.length - 1; i++) { o = t[i][0] === '#' ? o.find(x => x.id === t[i].slice(1)) : o[t[i]]; if (!o) return [null, null]; }
  return [o, t[t.length - 1]];
}
const setze = (p, v) => { const [o, k] = ziel(p); if (o) o[k] = v; };
const hole = p => { const [o, k] = ziel(p); return o ? o[k] : ''; };

// ── Bausteine ─────────────────────────────────────────────────────────────
// kleines i: Erklärung zum Begriff (BEGRIFFE in begriffe.js)
const info = k => { const b = BEGRIFFE[k]; if (!b) return ''; return `<span class="info" role="button" tabindex="0" data-info="${k}" aria-label="Erklärung: ${esc(b.n)}" title="${esc(b.n)}">i</span>`; };
const inp = (b, pf, cls = 'z', extra = '') => `<input type="text" ${cls === 'z' ? 'inputmode="decimal" ' : ''}class="${cls}" data-b="${b}"${pf ? ` data-pf="${pf}"` : ''} value="${esc(hole(b))}" ${extra}>`;
const feld = (label, b, pf, einh = '', cls = '', extra = '') =>
  `<label class="feld">${label}${einh ? ` <span class="einh">in ${einh}</span>` : ''}<input type="text"${cls === 'z' ? ' inputmode="decimal"' : ''} data-b="${b}"${pf ? ` data-pf="${pf}"` : ''} value="${esc(hole(b))}" ${extra}></label>`;
const haken = (b, pf) => `<label class="haken"${pf ? ` data-pf="${pf}"` : ''}><input type="checkbox" data-b="${b}" ${hole(b) ? 'checked' : ''}> geprüft</label>`;
function sel(b, pf, opts, rerender = true, cls = '') {
  const v = hole(b);
  return `<select data-b="${b}"${pf ? ` data-pf="${pf}"` : ''}${rerender ? ' data-r="1"' : ''} class="${cls}">${opts.map(([val, txt]) => `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(txt)}</option>`).join('')}</select>`;
}
function nwStatus(n) {
  if (n && mehrdeutig(n.wert)) return ['no', 'mehrdeutig'];
  if (!n || !ok(num(n.wert))) return ['no', 'Wert fehlt'];
  if (!String(n.quelle || '').trim()) return ['no', 'Quelle fehlt'];
  if (!n.geprueft) return ['pr', 'prüfen'];
  return ['ok', '✓ geprüft'];
}
const badge = n => { const [c, t] = nwStatus(n); return `<span class="status ${c}">${t}</span>`; };
const nwText = (n, d, einh) => (n && ok(num(n.wert)) ? `${W(num(n.wert), d)} ${einh}` : '–');
function nwZeile(titel, sym, einh, b, pf, extraZelle = '', ik = '') {
  return `<tr>${extraZelle}<td>${ik ? (titel.includes('<div') ? titel.replace('<div', () => ' ' + info(ik) + '<div') : titel + ' ' + info(ik)) : titel}</td><td>${sym}</td><td>${inp(b + '.wert', pf + '.wert')}</td><td>${einh}</td>
    <td>${inp(b + '.quelle', pf + '.quelle', 'q', 'placeholder="Norm, Tabelle, Seite"')}</td><td>${haken(b + '.geprueft', pf + '.geprueft')}</td>
    <td data-o="nws:${b}">${badge(hole(b))}</td></tr>`;
}

// ── Tabs ──────────────────────────────────────────────────────────────────
function zeigeTab(t) {
  tab = t;
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  document.querySelectorAll('main > section').forEach(s => { s.hidden = s.id !== 'tab-' + t; });
  render();
  window.scrollTo(0, 0);
}
// gewählter Raum im Tab „Räume“ und sein Rechenergebnis
const gewaehlt = () => S.raeume.find(r => r.id === S.raumAuswahl) || null;
function rechne() {
  G = rechneGebaeude(S);
  const i = S.raeume.findIndex(r => r.id === S.raumAuswahl);
  RE = i >= 0 ? G.raeume[i] : null;
}
function render() {
  rechne();
  zeigeTabStatus();
  if (tab === 'waerme') { rWaerme(); $('z-bauteile').textContent = S.bauteile.length; $('z-raeume').textContent = S.raeume.length; return; }
  const f = { start: rStart, projekt: rProjekt, glaser: rGlaser, energie: rEnergie, bauteile: rBauteile, normwerte: rNormwerte, raum: rRaum, tabelle: rTabelle, vorzeige: rVorzeige }[tab];
  const kopf = tab === 'start' ? '' : `<div class="fb-rahmen no-print" id="fb">${fehltBoxInhalt(tab)}</div>`;
  $('tab-' + tab).innerHTML = kopf + f() + navFuss(tab);
  $('z-bauteile').textContent = S.bauteile.length; $('z-raeume').textContent = S.raeume.length;
  markiere();
  if (tab === 'vorzeige') druckstil();
}

// ── 1 Projekt ─────────────────────────────────────────────────────────────
function rProjekt() {
  const st = S.normwerte.standorte.find(s => s.id === S.projekt.standortId);
  const opts = [['', '— Standort wählen —']].concat(S.normwerte.standorte.map(s => [s.id, s.name || '(Standort ohne Namen)']));
  const vfWahl = ['dints2020', 'din2003', 'excel'].map(k => { const v = VERFAHREN[k]; return `<label style="align-items:flex-start"><input type="radio" name="verfahren" data-b="optionen.verfahren" data-r="1" value="${k}" ${S.optionen.verfahren === k ? 'checked' : ''} style="margin-top:3px">
      <span><b>${esc(v.titel)}</b>${k === 'dints2020' ? ' <span class="status ok einst">aktueller Normstand – für neue Projekte</span>' : ''}<span class="profi"><br><span class="klein">${idx(esc(v.text))}</span><br><span class="hinweis klein">Quelle: ${esc(v.quelle)}</span></span></span></label>`; }).join('');
  return `
  <div class="karte"><h2>Titelblock</h2>
    <div class="reihe drei">${feld('Projekt', 'projekt.projekt', '', '', 't')}${feld('Bauvorhaben', 'projekt.bauvorhaben', '', '', 't')}${feld('Bearbeiter', 'projekt.bearbeiter', '', '', 't')}</div>
    <div class="reihe drei"><label class="feld">Datum<input type="date" data-b="projekt.datum" value="${esc(S.projekt.datum)}"></label>${feld('Positionsnummer', 'projekt.position', '', '', 't', 'placeholder="z. B. 1"')}<div></div></div>
    <label class="feld">Kurzbeschreibung <span class="einh">(erscheint im Ausdruck)</span><textarea data-b="projekt.beschreibung">${esc(S.projekt.beschreibung)}</textarea></label>
  </div>
  <div class="karte"><h2>Standort</h2>
    <label class="feld">Standort aus der Normwert-Tabelle ${info('standort')} ${sel('projekt.standortId', 'projekt.standortId', opts)}</label>
    ${st ? `<div class="tabwrap"><table class="tab"><tr><th>Größe</th><th class="zahl">Wert</th><th>Quelle</th><th>Status</th></tr>
      <tr><td>Norm-Außentemperatur θ<sub>e</sub> ${info('theta_e')}</td><td class="zahl">${nwText(st.te, 1, '°C')}</td><td>${esc(st.te.quelle)}</td><td>${badge(st.te)}</td></tr>
      <tr><td>Jahresmittel der Außentemperatur θ<sub>m,e</sub> ${info('theta_me')}</td><td class="zahl">${nwText(st.tme, 1, '°C')}</td><td>${esc(st.tme.quelle)}</td><td>${badge(st.tme)}</td></tr></table></div>`
      : '<p class="hinweis">Noch kein Standort gewählt: aus der Liste wählen oder neu anlegen.</p>'}
    <button type="button" class="btn btn-klein" style="margin-top:8px" data-a="nw-dialog" data-art="standorte">+ neuen Standort anlegen</button>
  </div>
  ${gebaeudeKarte()}
  <div class="karte"><h2>Wärmeerzeuger (für den Nachweis)</h2>
    <div class="reihe">${feld('Leistung des Wärmeerzeugers Φ<sub>WE</sub> ' + info('PhiWE'), 'projekt.phiWE', 'projekt.phiWE', 'kW', 'z')}<div><span class="hinweis klein">Nachweis ${info('eta_nw')}</span><span class="ausgabe" data-o="nachweis">${nachweisText()}</span></div></div>
  </div>
  <div class="karte"><h2>Rechenverfahren ${info('variante')}</h2>
    <p class="hinweis">Nach welchem Rechenweg die App rechnet. Ohne Auswahl gibt es kein Ergebnis.<span class="profi"> Der Testfall Kita (18,29 kW) gilt für den Excel-Ansatz.</span></p>
    <div class="radio" style="flex-direction:column;gap:12px;padding:6px;border-radius:8px" data-pf="projekt.verfahren">${vfWahl}</div>
    <div class="hinweisbox profi">${idx(esc(HINWEIS_2017))}</div>
  </div>
  <div class="karte profi"><h2>Regelwerk und Ausgabestand</h2>
    <div class="tabwrap"><table class="tab"><tr><th>Norm</th><th>Status</th><th>Prüfung (online)</th></tr>
    ${NORMSTAND.map(n => `<tr><td><b>${esc(n.norm)}</b></td><td><span class="status ${normBadge(n)[0]}">${normBadge(n)[1]}</span></td><td class="klein">${esc(n.text)}</td></tr>`).join('')}
    </table></div>
  </div>
  <div class="karte profi"><h2>Hinterlegte Formeln</h2>
    <div class="formel">${formeln(S.optionen.verfahren).map(f => idx(esc(f.f)) + '   [' + esc(f.e) + ']').join('\n')}</div>
    ${S.optionen.verfahren ? '' : '<p class="hinweis klein">Die verfahrensabhängigen Formeln erscheinen, sobald ein Rechenverfahren gewählt ist.</p>'}
    <details class="auf" style="margin-top:10px"><summary>Einheitenkontrolle je Rechenschritt</summary>
      <div class="tabwrap"><table class="tab"><tr><th>Rechenschritt</th><th>Einheiten</th><th>Ergebnis</th><th></th></tr>
      ${einheitenPruefung().map(s => `<tr><td>${esc(s.schritt)}</td><td class="mono klein">${esc(s.mal.join(' · '))}${s.durch ? ' / ' + esc(s.durch.join(' · ')) : ''}</td><td>${esc(s.soll)}</td><td><span class="status ${s.ok ? 'ok' : 'no'}">${s.ok ? '✓' : '✗'}</span></td></tr>`).join('')}
      </table></div><p class="hinweis klein">ρ·c<sub>p</sub> in Wh/(m³·K) mal V̇ in m³/h mal Δθ in K ergibt W.</p>
    </details>
  </div>
  <div class="karte profi"><h2>Begriffe und Formelzeichen</h2>
    <details class="auf"><summary>Alle Begriffe anzeigen (${Object.keys(BEGRIFFE).length})</summary>${glossarHtml()}</details>
  </div>
  <div class="karte"><h2>Daten</h2>
    <div class="knoepfe">
      <button class="btn btn-klein" data-a="json-export">Projekt als JSON speichern</button>
      <button class="btn btn-klein" data-a="json-import">JSON laden (Projekt oder Bauteile)</button>
      <button class="btn btn-klein" data-a="xlsx">Raumtabelle als .xlsx</button>
      <button class="btn btn-klein" data-a="neu">Neues leeres Projekt</button>
    </div>
    <p class="hinweis klein" style="margin-top:8px">Alle Eingaben werden automatisch im Browser gespeichert (localStorage). Zum Sichern oder Weitergeben das Projekt als JSON speichern.</p>
  </div>`;
}
function glossarHtml() {
  return `<div class="tabwrap"><table class="tab"><tr><th>Zeichen</th><th>Begriff</th><th>Einheit</th><th>Erklärung</th></tr>${Object.values(BEGRIFFE)
    .map(b => `<tr><td>${idx(esc(b.z)) || '–'}</td><td><b>${esc(b.n)}</b></td><td>${esc(b.e) || '–'}</td><td class="klein">${idx(esc(b.t))}</td></tr>`).join('')}</table></div>`;
}
function zeigeInfo(el) {
  const b = BEGRIFFE[el.dataset.info]; if (!b) return;
  let box = $('infobox');
  if (box && box._von === el && !box.hidden) { schliesseInfo(); return; }
  if (!box) { box = document.createElement('div'); box.id = 'infobox'; box.setAttribute('role', 'dialog'); document.body.appendChild(box); }
  box._von = el;
  box.innerHTML = `<button type="button" class="info-zu" aria-label="Schließen">×</button>
    <div class="info-kopf">${b.z ? `<span class="info-zeichen">${idx(esc(b.z))}</span>` : ''}<b>${esc(b.n)}</b>${b.e ? `<span class="info-einh">in ${esc(b.e)}</span>` : ''}</div>
    <p>${idx(esc(b.t))}</p>`;
  box.hidden = false;
  const r = el.getBoundingClientRect(), bw = Math.min(340, window.innerWidth - 24);
  box.style.width = bw + 'px';
  box.style.left = Math.max(12, Math.min(r.left + r.width / 2 - bw / 2, window.innerWidth - bw - 12)) + 'px';
  const unten = r.bottom + 8, h = box.offsetHeight;
  box.style.top = (unten + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 8) : unten) + 'px';
}
function schliesseInfo() { const box = $('infobox'); if (box) { box.hidden = true; box._von = null; } }
const normBadge = n => (n.status === 'geprueft' ? ['ok', '✓ geprüft'] : n.status === 'ersetzt' ? ['pr', 'ersetzt'] : n.status === 'entwurf' ? ['pr', 'Entwurf'] : ['pr', 'prüfen']);
function nachweisText() {
  if (!G.summe) return 'Σ Φ_HL fehlt (Räume unvollständig oder keine Räume)';
  if (!G.nachweis) return 'Φ_WE fehlt';
  const n = G.nachweis;
  return `η = ${W(n.Ed / 1000, 2)} / ${W(n.Rd / 1000, 2)} = ${W(n.eta, 3)} ${n.erfuellt ? '≤' : '>'} 1,0 → ${n.erfuellt ? 'erfüllt' : 'NICHT erfüllt'}`;
}

// Gebäudeschnitt: Geschosse (oben → unten) und Dachform, Vorschau mit den benannten Bauteilen
function gebaeudeKarte() {
  const G = S.gebaeude, gs = G.geschosse;
  const z = gs.map((g, i) => {
    const b = `gebaeude.geschosse.#${g.id}`;
    return `<tr><td class="schicht-pfeile"><button class="btn-icon" data-a="gs-hoch" data-id="${g.id}" title="nach oben" ${i ? '' : 'style="visibility:hidden"'}>▲</button><button class="btn-icon" data-a="gs-runter" data-id="${g.id}" title="nach unten" ${i < gs.length - 1 ? '' : 'style="visibility:hidden"'}>▼</button></td>
      <td>${inp(b + '.name', '', 'n', 'placeholder="z. B. KG, EG, 1.OG, DG"')}</td>
      <td><label class="haken"><input type="checkbox" data-b="${b}.beheizt" ${g.beheizt ? 'checked' : ''}> beheizt</label></td>
      <td><label class="haken"><input type="checkbox" data-b="${b}.keller" ${g.keller ? 'checked' : ''}> unter Gelände (Keller)</label></td>
      <td><button class="btn-icon" data-a="gs-weg" data-id="${g.id}" title="Geschoss entfernen">×</button></td></tr>`;
  }).join('');
  return `<div class="karte"><h2>Gebäudeschnitt ${info('schnitt')}</h2>
    <p class="hinweis">Geschosse von oben nach unten. Die Skizze zeigt, welche Bauteile aus dem Katalog an welcher Stelle liegen – rot = noch kein Bauteil benannt. Erscheint auf Seite 1 des Ausdrucks. Die Lage eines Bauteils kannst du im Tab „Bauteile“ ändern.</p>
    ${gs.length ? `<div class="tabwrap"><table class="tab gs-tab">${z}</table></div>` : '<p class="hinweis klein">Noch keine Geschosse.</p>'}
    <div class="knoepfe" style="margin:8px 0 12px">
      <button class="btn btn-klein" data-a="gs-oben">+ Geschoss oben</button>
      <button class="btn btn-klein" data-a="gs-unten">+ Geschoss unten (z. B. Keller)</button>
      ${S.raeume.some(r => r.geschoss) ? '<button class="btn btn-klein" data-a="gs-raeume">Geschosse aus der Raumliste übernehmen</button>' : ''}
      <label class="feld" style="margin:0">Dachform ${sel('gebaeude.dach', '', [['', '— wählen —'], ['flach', 'Flachdach'], ['steil', 'Steildach']])}</label>
    </div>
    <div class="schnitt-vorschau" data-o="schnitt">${schnittSvg(G, S.bauteile)}</div></div>`;
}

// ── 2 Wärmeschutz (komplette Wärmeschutz-App, eingebettet) ────────────────
// Der Rahmen wird nur einmal angelegt und bleibt beim Tabwechsel erhalten.
function rWaerme() {
  const sec = $('tab-waerme');
  if ($('ws-rahmen')) return;
  sec.innerHTML = `<div class="karte ws-kopf"><p class="hinweis">Komplette Wärmeschutz-App ${info('waermeschutz')} – Bauteil aufbauen, berechnen und mit „An Heizlast-App übergeben“ direkt in den Bauteilkatalog legen.</p>
    <span class="hinweis klein">${S.bauteile.length} Bauteil(e) im Katalog</span></div>
    <iframe id="ws-rahmen" title="Wärmeschutz-Rechner" loading="eager"></iframe>`;
  const f = $('ws-rahmen');
  f.srcdoc = typeof WS_HTML === 'string' ? WS_HTML : '<p>Wärmeschutz-App nicht eingebaut.</p>';
  f.addEventListener('load', () => {
    f.dataset.geladen = '1';
    try {
      const d = f.contentDocument;
      const hoehe = () => { f.style.height = Math.max(600, d.documentElement.scrollHeight + 4) + 'px'; };
      hoehe();
      new ResizeObserver(hoehe).observe(d.body);
    } catch (e) { f.style.height = '1800px'; }
  });
}
window.addEventListener('message', e => {
  const f = $('ws-rahmen');
  if (!f || e.source !== f.contentWindow || !e.data || typeof e.data !== 'object') return;
  if (e.data.typ === 'fh21.toast') toast(String(e.data.text || ''));
  // Wärmeschutz meldet die Lage des Glaser-Diagramms (Rahmen wächst mit, daher scrollt die Heizlast-Seite)
  if (e.data.typ === 'fh21.scroll' && Number.isFinite(e.data.y)) window.scrollTo({ top: f.getBoundingClientRect().top + window.scrollY + e.data.y - 140 });
  if (e.data.typ === 'fh21.bauteil') {
    uebernimmBauteile([e.data.bauteil], true);
    const k = document.querySelector('#tab-waerme .ws-kopf .klein'); if (k) k.textContent = `${S.bauteile.length} Bauteil(e) im Katalog`;
  }
});

// ── 3 Bauteile ────────────────────────────────────────────────────────────
function rBauteile() {
  const zeilen = S.bauteile.map(b => {
    const ws = b.herkunft === 'waermeschutz';
    const arten = BAUTEILARTEN.includes(b.art) || !b.art ? BAUTEILARTEN : [b.art].concat(BAUTEILARTEN);
    const pb = `bauteile.#${b.id}`, pf = `bt.${b.id}`;
    // Zeile 1: Kennwerte; Zeile 2: Quellen, Schichtprüfung und Aufbau (damit die Tabelle ohne Querscrollen passt)
    return `<tr class="bt-kopf">
      <td class="bt-name">${inp(pb + '.name', '', 'n')}</td>
      <td data-l="Bauteilart">${sel(pb + '.art', '', [['', '—']].concat(arten.map(a => [a, a])), false)}</td>
      <td data-l="U">${ws ? `<input type="text" class="z" value="${esc(b.U)}" readonly title="aus Wärmeschutz-App">` : inp(pb + '.U', pf + '.U')}</td>
      <td data-l="ΔU_WB">${inp(pb + '.dUWB', pf + '.dUWB')}</td>
      <td class="zahl" data-l="U_c" data-o="uc:${b.id}">${ucText(b)}</td>
      <td data-l="Herkunft">${ws ? '<span class="status ok">Wärmeschutz-App</span>' : '<span class="status pr">manuell</span>'}</td>
      <td class="no-print"><button class="btn-icon" data-a="bt-weg" data-id="${b.id}" title="Bauteil löschen">×</button></td></tr>
      <tr class="bt-unter"><td colspan="7">
        <div class="bt-quellen">
          <div class="feld"><span>Quelle U ${info('quelle')}</span> ${ws ? `<span class="klein">${esc(b.quelle)}</span>` : inp(pb + '.quelle', pf + '.quelle', 'q', 'placeholder="Quelle des U-Werts"')}</div>
          <div class="feld"><span>Quelle ΔU<sub>WB</sub> <span class="einh">(optional)</span></span> ${inp(pb + '.dUWBQuelle', '', 'q', 'placeholder="z. B. DIN 4108 Bbl. 2, Kategorie B"')}</div>
        </div>
        <div class="bt-quellen"><div class="feld"><span>Lage im Gebäudeschnitt ${info('schnitt')}</span> ${sel(pb + '.lage', '', [['', 'automatisch: ' + LAGEN[lageVorschlag(b)]]].concat(Object.entries(LAGEN)), false)}</div><div></div></div>
        ${ws && (b.ungeprueft || []).length ? `<div class="klein bt-ungeprueft">Schichten ohne Quelle: ${esc(b.ungeprueft.join(', '))} · <label class="haken" data-pf="${pf}.schichtenGeprueft"><input type="checkbox" data-b="${pb}.schichtenGeprueft" ${b.schichtenGeprueft ? 'checked' : ''}> Schichtwerte geprüft</label> ${info('schichtwerte')}</div>` : ''}
        ${ws ? aufbauHtml(b) : `<label class="aufbau-feld">Aufbau <span class="einh">(innen → außen, optional)</span> ${inp(pb + '.aufbau', '', 'q', 'placeholder="z. B. 1,5 cm Putz · 17,5 cm KS · 18 cm Mineralwolle · Vormauerschale"')}</label>`}
      </td></tr>`;
  }).join('');
  return `<div class="karte"><h2>Bauteilkatalog</h2>
    <p class="hinweis">U-Werte kommen aus der Wärmeschutz-App (Name als Quelle) oder werden von Hand mit Quelle eingetragen. ΔU<sub>WB</sub> ist immer eine Eingabe; U<sub>c</sub> = U + ΔU<sub>WB</sub> rechnet die App.</p>
    <div class="knoepfe" style="margin-bottom:12px">
      <button class="btn btn-klein btn-primaer" data-a="zu-waerme">Bauteil im Tab „Wärmeschutz“ berechnen</button>
      <button class="btn btn-klein" data-a="ws-import">Aus eigenständiger Wärmeschutz-App übernehmen</button>
      <button class="btn btn-klein" data-a="json-import">JSON-Datei importieren</button>
      <button class="btn btn-klein" data-a="bt-neu">+ Bauteil manuell</button>
    </div>
    ${S.bauteile.length ? `<div class="tabwrap"><table class="tab bt-tab"><tr><th>Name</th><th>Bauteilart ${info('bauteilart')}</th><th class="zahl">U ${info('U')}<br>W/(m²·K)</th><th class="zahl">ΔU<sub>WB</sub> ${info('dUWB')}<br>W/(m²·K)</th><th class="zahl">U<sub>c</sub> ${info('Uc')}<br>W/(m²·K)</th><th>Herkunft ${info('herkunft')}</th><th></th></tr>${zeilen}</table></div>`
      : '<p class="hinweis">Noch keine Bauteile.</p>'}
  </div>`;
}
// Schichtaufbau eines Bauteils aus der Wärmeschutz-App (innen → außen)
function aufbauHtml(b) {
  const sch = b.schichten || [];
  if (!sch.length && (b.art === 'Fenster' || b.art === 'Außentür')) return '<span class="klein hinweis">Kein Schichtaufbau: U_w bzw. U_D aus der genannten Quelle. Ändern: im Tab „Wärmeschutz“ unter „Fenster oder Außentür übergeben“ mit demselben Namen neu übergeben.</span>';
  const knopf = b.wsZustand
    ? `<button class="btn btn-klein no-print" data-a="ws-bearbeiten" data-id="${b.id}" title="Aufbau mit allen Randbedingungen in den Tab „Wärmeschutz“ laden">Im Wärmeschutz bearbeiten</button>`
    : '<span class="klein hinweis no-print">Bearbeiten nicht möglich (Eingaben nicht gespeichert) – im Tab „Wärmeschutz“ neu eingeben und unter demselben Namen übergeben.</span>';
  if (!sch.length) return `<span class="klein hinweis">Aufbau nicht gespeichert (vor dem 22.11.2026 übernommen).</span> ${knopf}`;
  return aufbauTabelle(b, sch) + `<div class="aufbau-knopf">${knopf}</div>`;
}
function aufbauTabelle(b, sch) {
  const z = sch.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name) || '–'}</td><td class="zahl">${ok(s.d) ? W(s.d, 1) : '–'}</td><td class="zahl">${ok(s.lambda) ? W(s.lambda, 3) : '–'}</td><td class="zahl">${ok(s.R) ? W(s.R, 3) : '–'}</td><td class="klein">${esc(s.quelle) || '–'}</td></tr>`).join('');
  return `<details class="aufbau"><summary>Aufbau: ${sch.length} Schicht${sch.length === 1 ? '' : 'en'} (innen → außen)${ok(b.RT) ? ` · R<sub>T</sub> = ${W(b.RT, 3)} m²K/W` : ''}${ok(b.dU) && b.dU ? ` · ΔU = ${W(b.dU, 3)}` : ''}</summary>
    <table class="tab klein"><tr><th>Nr.</th><th>Schicht</th><th class="zahl">d in cm</th><th class="zahl">λ in W/(m·K)</th><th class="zahl">R in m²K/W</th><th>Quelle λ</th></tr>${z}</table></details>`;
}
// Wärmeschutznachweise der Bauteile (aus der Wärmeschutz-App übergeben) für die Vorzeigeseite
// ── 3 Glaser: Tauwassernachweis je Bauteil (Ergebnis aus der Wärmeschutz-Übergabe) ──
function rGlaser() {
  const ws = S.bauteile.filter(b => !(b.art === 'Fenster' || b.art === 'Außentür'));
  const v = (x, d) => (ok(num(x)) ? W(num(x), d) : '–');
  const karten = ws.map(b => {
    const gl = b.nachweis && b.nachweis.glaser;
    const knopf = b.wsZustand ? `<button class="btn btn-klein" data-a="ws-glaser" data-id="${b.id}">Glaser-Diagramm im Tab „Wärmeschutz“ öffnen</button>` : '';
    if (!gl) return `<div class="karte"><h2>${esc(b.name || '(ohne Namen)')}</h2>
      <p class="hinweis">${b.herkunft === 'waermeschutz' ? 'Kein Glaser-Ergebnis übergeben – Bauteil im Tab „Wärmeschutz“ berechnen und neu übergeben.' : 'Manuell angelegtes Bauteil ohne Schichtaufbau – kein Glaser-Nachweis.'}</p>${knopf}</div>`;
    const status = gl.muFehlt ? `<span class="status no">μ fehlt: ${esc(gl.muFehlt.join(', '))}</span>`
      : !gl.tauwasser ? '<span class="status ok">kein Tauwasser</span>'
      : `<span class="status ${gl.ok ? 'ok' : 'no'}">Tauwasser ${gl.ok ? 'zulässig' : 'NICHT zulässig'}</span>`;
    // Schichten mit μ und s_d = μ · d aus den gespeicherten Eingaben ([typ, baustoff, name, d in cm, λ, quelle, μ])
    const sch = ((b.wsZustand && b.wsZustand.s) || []).map(s => ({ name: s[2] || s[1] || '?', d: num(s[3]), mu: num(s[6]) }));
    let sdSum = 0;
    const zeilen = sch.map((s, i) => {
      const sd = ok(s.d) && ok(s.mu) ? s.mu * s.d / 100 : NaN;
      if (ok(sd)) sdSum += sd;
      return `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td class="zahl">${ok(s.d) ? W(s.d, 1) : '–'}</td><td class="zahl">${ok(s.mu) ? W(s.mu, 0) : '–'}</td><td class="zahl">${ok(sd) ? W(sd, 2) : '–'}</td></tr>`;
    }).join('');
    const werte = gl.tauwasser && !gl.muFehlt
      ? `<div>M<sub>c</sub> Tauwasser ${info('Mc')}<b>${v(gl.mc, 3)} kg/m²</b></div><div>M<sub>ev</sub> Verdunstung ${info('Mev')}<b>${v(gl.mev, 3)} kg/m²</b></div><div>Grenzwert M<sub>c</sub><b>≤ ${v(gl.mcGrenze, 2)} kg/m²</b></div>`
      : '';
    return `<div class="karte"><div class="raum-kopf"><h2>${esc(b.name)}</h2>${status}</div>
      <div class="ergebnis">${werte}<div>Tauwasserebenen<b>${gl.ebenen != null ? esc(gl.ebenen) : '–'}</b></div></div>
      ${zeilen ? `<div class="tabwrap"><table class="tab"><tr><th>#</th><th>Schicht (innen → außen)</th><th class="zahl">d<br>cm</th><th class="zahl">μ (Eingabe)<br>–</th><th class="zahl">s<sub>d</sub> = μ · d<br>m</th></tr>${zeilen}
        <tr class="summe"><td></td><td>Σ s<sub>d</sub></td><td></td><td></td><td class="zahl">${W(sdSum, 2)}</td></tr></table></div>
      <p class="hinweis klein">Glaser rechnet bei Baustoffen mit μ-Bereich (z. B. Stahlbeton 80/130) mit dem jeweils ungünstigeren Wert; die Tabelle zeigt den eingegebenen μ. Die maßgebenden s<sub>d</sub>-Werte stehen im Glaser-Diagramm.</p>` : ''}
      <div class="knoepfe" style="margin-top:8px">${knopf}</div></div>`;
  }).join('');
  return `<div class="karte"><h2>Tauwasser im Bauteil – Glaser-Verfahren (DIN 4108-3)</h2>
    <p class="hinweis">Ergebnisse der Bauteile, die aus dem Tab „Wärmeschutz“ übergeben wurden. Randbedingungen nach DIN 4108-3 (Tauperiode innen 20 °C / 50 %, außen −5 °C / 80 %, je 90 Tage) – Rechnung, Temperatur- und Dampfdruckverlauf sowie das Glaser-Diagramm stehen im Tab „Wärmeschutz“.
    Zulässig, wenn M<sub>c</sub> ≤ M<sub>ev</sub> und M<sub>c</sub> ≤ 1,0 kg/m² (0,5 kg/m² an nicht kapillar wasseraufnahmefähigen Schichten).</p>
    ${ws.length ? '' : '<p class="hinweis">Noch keine Bauteile. Im Tab „Wärmeschutz“ berechnen und an die Heizlast-App übergeben.</p>'}</div>${karten}`;
}
// ── 8 Energieausweis: Verbrauchskennwert und vereinfachter Bedarf ──────────
// Heizlast-Ergebnis und Norm-Außentemperatur für den vereinfachten Bedarf
function energieG() {
  const st = S.normwerte.standorte.find(s => s.id === S.projekt.standortId);
  return { geb: G.geb, te: st ? num(st.te.wert) : NaN, raumflaeche: G.raeume.reduce((a, R) => a + (ok(R.w.A) ? R.w.A : 0), 0) };
}
const energieK = () => energieKennwerte(S, energieG());
const energieAW = () => ausweisRegel(S.energie);
// Auswahlliste Energieträger – nur Namen; f_p trägt der Nutzer mit Quelle ein (keine Normwerte hart im Code)
const ENERGIETRAEGER = ['Erdgas', 'Flüssiggas', 'Heizöl', 'Fernwärme', 'Nahwärme', 'Strom (Wärmepumpe)', 'Strom (Direktheizung, Nachtspeicher)', 'Holzpellets', 'Scheitholz', 'Holzhackschnitzel', 'Biogas / Biomethan', 'Bioöl'];
const EIGEN = '__eigen';
// Auswahl „neu:Name“ im Feld Energieträger legt die Zeile in der Tabelle an (f_p leer, mit Quelle nachtragen)
function traegerAnlegen(el) {
  // Name in der Tabelle gewechselt → f_p-Vorgabe in ein leeres Feld
  const m = el && el.dataset && /^normwerte\.traeger\.#([^.]+)\.name$/.exec(el.dataset.b || '');
  if (m) fpVorbelegen(S.normwerte.traeger.find(x => x.id === m[1]));
  const E = S.energie, v = String(E.traegerId || '');
  if (!v.startsWith('neu:')) return;
  const name = v.slice(4), t = { id: neueId('tr'), name: name === EIGEN ? EIGEN : name, fp: leerNW() };
  // leere Startzeile (ohne Name, ohne f_p) ersetzen statt eine zweite Zeile anzuhängen
  S.normwerte.traeger = S.normwerte.traeger.filter(x => String(x.name || '').trim() || ok(num(x.fp && x.fp.wert)) || String((x.fp && x.fp.quelle) || '').trim());
  fpVorbelegen(t);
  S.normwerte.traeger.push(t); E.traegerId = t.id;
}
// Quellen für G_t20/15 (Seiten mit Standortauswahl bzw. Stationsdaten) – Werte dort ablesen, Quelle mit Ort und Zeitraum eintragen
const GT_LINKS = [
  ['https://share.google/7ct8sbqphKom9VNsq', 'IWU: Gradtagzahlen-Deutschland.xlsx (Station wählen)'],
  ['https://rechner-portal.de/energie/heizung/gradtagszahl-rechner', 'Gradtagszahl-Rechner (rechner-portal.de)'],
  ['https://www.bdew.de/service/daten-und-grafiken/witterungsdaten-deutschland/', 'BDEW Witterungsdaten Deutschland']
];
// Auswahl „Richtwert übernehmen“ für e_g und q_w (Werte G, prüfbedürftig)
const vorschlagSel = art => `<div><select class="klein" data-b="energie.bedarf.${art}.vorschlag" data-r="1" aria-label="Richtwert übernehmen"><option value="">Richtwert übernehmen (prüfen) …</option>${BEDARF_VORSCHLAG[art].map(([w, t]) => `<option value="${w}">${esc(t)} – ${W(num(w), 2)}</option>`).join('')}</select></div>`;
// Auswahl G_t20/15 je DWD-Station (IWU), nach Bundesland gruppiert
function gradtagSel() {
  if (typeof GRADTAGE === 'undefined') return '';
  const gr = {};
  GRADTAGE.forEach(z => (gr[z[2]] = gr[z[2]] || []).push(z));
  return `<div><select class="klein" data-b="energie.bedarf.gt.station" data-r="1" aria-label="Station wählen"><option value="">Station wählen (IWU, Mittel ${GRADTAGE[0][5]}–${GRADTAGE[0][6]}, prüfen) …</option>${Object.keys(gr).map(l => `<optgroup label="${esc(l)}">${gr[l].map(z => `<option value="${z[0]}">${esc(z[1])} – ${W(z[3], 0)} Kd/a</option>`).join('')}</optgroup>`).join('')}</select></div>`;
}
function vorschlagAnwenden() {
  const B = S.energie.bedarf;
  if (B.gt && B.gt.station) { const z = typeof GRADTAGE !== 'undefined' && GRADTAGE.find(x => String(x[0]) === String(B.gt.station)); if (z) gradtagUebernehmen(B.gt, z, GRADTAGE_STAND); delete B.gt.station; }
  ['eg', 'qww'].forEach(art => { const n = B[art]; if (n && n.vorschlag) { bedarfVorschlag(n, art, n.vorschlag); delete n.vorschlag; } });
}
const traegerName = t => (t.name === EIGEN ? '(eigener Name fehlt)' : t.name || '(ohne Namen)');
// fehlende Angaben im Energieausweis: Ausweisart, dann nur der gewählte Teil (Verbrauch oder Bedarf)
function energieFehlt() {
  const A = energieAW();
  if (!A.ausweis) return A.fehlt;
  const K = energieK();
  return A.fehlt.concat(A.ausweis === 'verbrauch' ? K.verbrauch.fehlt : K.bedarf.fehlt);
}
function rAusweisart(E, A) {
  const ja = [['', '— wählen —'], ['ja', 'ja'], ['nein', 'nein']];
  const fragen = [`<label class="feld">Gebäudeart ${info('eArt')} ${sel('energie.art', 'energie.art', [['', '— wählen —'], ['wohn', 'Wohngebäude'], ['nichtwohn', 'Nichtwohngebäude (z. B. Kita, Büro, gemischt genutzt)']])}</label>`,
    `<label class="feld">Anlass ${info('eAnlass')} ${sel('energie.anlass', 'energie.anlass', [['', '— wählen —'], ['neubau', 'Neubau oder Erweiterung'], ['bestand', 'Verkauf, Vermietung, Verpachtung, Leasing'], ['aushang', 'Aushang in öffentlichen Gebäuden']])}</label>`,
    `<label class="feld">Ausstellung ${info('eStichtag')} ${sel('energie.stichtag', 'energie.stichtag', [['', '— wählen —'], ['bis2026', 'bis 31.12.2026 (GEG 2024)'], ['ab2027', 'ab 01.01.2027 (GModG)']])}</label>`];
  if (E.art === 'wohn' && E.anlass && E.anlass !== 'neubau') {
    fragen.push(`<label class="feld">Wohnungen im Gebäude ${info('eWE')} ${sel('energie.we', 'energie.we', [['', '— wählen —'], ['unter5', 'weniger als 5'], ['ab5', '5 oder mehr']])}</label>`);
    if (E.we === 'unter5') fragen.push(`<label class="feld">Bauantrag vor dem 01.11.1977? ${info('eBa77')} ${sel('energie.ba77', 'energie.ba77', ja)}</label>`);
    if (E.we === 'unter5' && E.ba77 === 'ja') fragen.push(`<label class="feld">Wärmeschutz mindestens auf Niveau der WSchV 1977? ${info('eWschv77')} ${sel('energie.wschv77', 'energie.wschv77', ja)}</label>`);
  }
  let erg = '';
  if (A.pflicht === 'bedarf') erg = `<div class="ausweis-erg pflicht"><b>Bedarfsausweis ist Pflicht.</b> ${esc(A.grund)}<div class="klein">Fundstelle: ${esc(A.quelle)}</div></div>`;
  else if (A.pflicht === '') erg = `<div class="ausweis-erg wahl"><b>Wahlrecht.</b> ${esc(A.grund)}<div class="klein">Fundstelle: ${esc(A.quelle)}</div>
      <label class="feld" style="margin-top:8px">Welchen Ausweis rechnen? ${info('eWahl')} ${sel('energie.ausweis', 'energie.ausweis', [['', '— wählen —'], ['verbrauch', 'Verbrauchsausweis'], ['bedarf', 'Bedarfsausweis (hier vereinfacht)']])}</label></div>`;
  else erg = '<p class="hinweis klein">Erst die Fragen beantworten – danach zeigt die App, welcher Ausweis zulässig ist, und nur den passenden Teil.</p>';
  const aushang = E.anlass === 'aushang' ? `<p class="hinweis klein">Aushangpflicht (GEG § 80 Abs. 6 und 7, prüfen): Gebäude mit behördlicher Nutzung über 250 m² Nutzfläche sowie Gebäude mit starkem Publikumsverkehr über 500 m², wenn ein Ausweis vorliegt.</p>` : '';
  return `<div class="karte"><h3>Welcher Ausweis? ${info('eAusweisart')}</h3>
    <div class="reihe drei">${fragen.join('')}</div>${erg}${aushang}
    <p class="hinweis klein"><span class="pruefen" style="display:inline">Regeln aus dem Gedächtnis bzw. aus deiner Ausarbeitung GEG → GModG – gegen den Gesetzestext prüfen.</span></p></div>`;
}
// Farbskala: Wohngebäude mit Effizienzklassen, Nichtwohngebäude mit Vergleichswert
function energieSkala(wert, art, vergleich) {
  if (!ok(wert)) return '';
  const max = art === 'wohn' ? 275 : Math.max(ok(vergleich) ? vergleich * 2 : 0, wert * 1.3, 100);
  const pos = x => Math.min(100, Math.max(0, x / max * 100));
  const farben = ['#1a9641', '#52b151', '#a6d96a', '#d9ef8b', '#ffffbf', '#fee08b', '#fdae61', '#f46d43', '#d73027'];
  let band;
  if (art === 'wohn') {
    let von = 0;
    band = ENERGIEKLASSEN.map(([k, g], i) => { const bis = Math.min(g, max); const h = `<div class="es-seg" style="left:${pos(von)}%;width:${pos(bis) - pos(von)}%;background:${farben[i]}"><span>${k}</span></div>`; von = bis; return h; }).join('');
  } else band = `<div class="es-seg" style="left:0;width:100%;background:linear-gradient(90deg,${farben.join(',')})"></div>`;
  const marke = (x, t, cls) => `<div class="es-marke ${cls}" style="left:${pos(x)}%"><span>${t}</span></div>`;
  return `<div class="energieskala">${band}${marke(wert, W(wert, 0), 'wert')}${art !== 'wohn' && ok(vergleich) ? marke(vergleich, 'Vergleich ' + W(vergleich, 0), 'vgl') : ''}
    <div class="es-achse"><span>0</span><span>${W(max, 0)} kWh/(m²·a)</span></div></div>`;
}
function rEnergie() {
  const E = S.energie, N = S.normwerte, K = energieK(), V = K.verbrauch, AW = energieAW();
  const vorh = N.traeger.map(t => t.name);
  const trOpts = [['', '— Energieträger wählen —']].concat(N.traeger.filter(t => String(t.name || '').trim() || t.id === S.energie.traegerId).map(t => [t.id, `${traegerName(t)} – f_p ${ok(num(t.fp.wert)) ? nwText(t.fp, 2, '') : 'noch eintragen'}`]),
    ENERGIETRAEGER.filter(n => !vorh.includes(n)).map(n => ['neu:' + n, n]), [['neu:' + EIGEN, 'anderer Energieträger (Name selbst eingeben)']]);
  const trName = (t, b) => {
    const liste = [['', '— wählen —']].concat(ENERGIETRAEGER.map(n => [n, n]), [[EIGEN, 'anderer (selbst eingeben)']]);
    const eigen = t.name === EIGEN || (t.name && !ENERGIETRAEGER.includes(t.name));
    if (t.name && !ENERGIETRAEGER.includes(t.name) && t.name !== EIGEN) liste.push([t.name, t.name]);
    return sel(b + '.name', '', liste) + (eigen ? ` <input type="text" class="n" data-b="${b}.name" data-r="1" value="${t.name === EIGEN ? '' : esc(t.name)}" placeholder="Name eingeben">` : '');
  };
  const kopf = `<tr><th></th><th>Größe</th><th>Zeichen</th><th>Wert</th><th>Einheit</th><th>Quelle ${info('quelle')}</th><th>geprüft ${info('geprueft')}</th><th>Status ${info('status')}</th></tr>`;
  const weg = id => `<button class="btn-icon no-print" data-a="nw-weg" data-art="traeger" data-id="${id}" title="Zeile löschen">×</button>`;
  const tr = N.traeger.map(t => {
    const b = `normwerte.traeger.#${t.id}`;
    return nwZeile(`Energieträger ${info('traeger')} ${trName(t, b)}`, `f<sub>p</sub> ${info('fp')}`, '–', b + '.fp', `nw.tr.${t.id}.fp`, `<td>${weg(t.id)}</td>`);
  }).join('');
  const datum = (b, pf) => `<input type="date" data-b="${b}" data-pf="${pf}" value="${esc(hole(b))}">`;
  const per = E.perioden.map((p, i) => {
    const b = `energie.perioden.#${p.id}`, pf = `energie.perioden.${p.id}`, R = V.perioden[i];
    return `<tr><td>${i + 1}</td><td class="zeitraum">${datum(b + '.von', pf + '.von')} – ${datum(b + '.bis', pf + '.bis')}</td>
      <td>${inp(b + '.kwh', pf + '.kwh')}</td><td>${inp(b + '.ww', pf + '.ww')}</td><td>${inp(b + '.kf', pf + '.kf')}</td>
      <td>${inp(b + '.kfQuelle', pf + '.kfQuelle', 'q', 'placeholder="DWD, PLZ, Zeitraum"')}</td>
      <td class="zahl" data-o="ep:${p.id}">${ok(R.bereinigt) ? W(R.bereinigt, 0) : '–'}</td>${E.art === 'nichtwohn' ? `<td>${inp(b + '.strom', '')}</td>` : ''}</tr>`;
  }).join('');
  const vglZeile = nwZeile(E.art === 'wohn' ? 'Vergleichswert (zur Einordnung)' : 'Vergleichswert Heizung + Warmwasser für die Gebäudekategorie', 'e<sub>V</sub>', 'kWh/(m²·a)', 'energie.vergleich', 'energie.vergleich', '<td></td>', 'eV');
  return `<div class="karte"><h2>Energieausweis – Lern- und Vorplanungswerkzeug</h2>
    <p class="hinweis">Zwei Arten: Der <b>Verbrauchsausweis</b> wertet die gemessenen Verbräuche dreier Jahre aus, der Heizanteil wird mit dem Klimafaktor des Deutschen Wetterdienstes auf ein Normjahr umgerechnet. Der <b>Bedarfsausweis</b> berechnet den Energiebedarf aus Gebäude und Anlagentechnik – bei Nichtwohngebäuden nach DIN V 18599 (Zonen, Heizung, Warmwasser, Beleuchtung, Lüftung, Kühlung). Diese App rechnet den Bedarf nur <b>vereinfacht</b> aus der Heizlast über die Gradtagzahl – als Lernwert, nicht als Bedarfsausweis.
    Kein amtlicher Energieausweis: Ausstellen dürfen nur Berechtigte; ab 2027 ändert das GModG Form und Inhalt (Ausweise bis 31.12.2026 gelten zehn Jahre).</p></div>
  ${rAusweisart(E, AW)}
  <div class="karte"${AW.ausweis ? '' : ' hidden'}><h3>Grunddaten</h3>
    <div class="reihe">${feld(E.art === 'wohn' ? 'Gebäudenutzfläche A<sub>N</sub> ' + info('AN') : 'Bezugsfläche (Nettogrundfläche) ' + info('NGF'), 'energie.flaeche', 'energie.flaeche', 'm²', 'z')}
      ${feld('Quelle der Fläche ' + info('flaecheQuelle'), 'energie.flaecheQuelle', 'energie.flaecheQuelle', '', 't', 'placeholder="z. B. Flächenberechnung DIN 277, Plan …"')}</div>
    <label class="feld">Energieträger für Heizung und Warmwasser ${info('traeger')} ${sel('energie.traegerId', 'energie.traegerId', trOpts)}</label>
    <div class="tabwrap"><table class="tab">${kopf}${tr}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="nw-neu" data-art="traeger">+ Energieträger</button></div>
  <div class="karte"${AW.ausweis === 'verbrauch' ? '' : ' hidden'}><h3>Verbrauchsausweis ${info('verbrauchsausweis')}</h3>
    <p class="hinweis klein">Je Zeile ein Abrechnungsjahr (12 Monate). Verbrauch als Endenergie in kWh (Gas: m³ · Brennwert aus der Abrechnung). Heizanteil = Verbrauch − Warmwasser, bereinigt mit dem Klimafaktor; Warmwasser bleibt unbereinigt.</p>
    <div class="tabwrap"><table class="tab"><tr><th>#</th><th>Abrechnungszeitraum ${info('abrZeitraum')}</th><th class="zahl">Verbrauch Heizung + WW ${info('eVerbrauch')}<br>kWh</th><th class="zahl">davon Warmwasser ${info('eWW')}<br>kWh</th><th class="zahl">Klimafaktor ${info('klimafaktor')}<br>–</th><th>Quelle Klimafaktor ${info('kfQuelle')}</th><th class="zahl">bereinigt ${info('bereinigt')}<br>kWh</th>${E.art === 'nichtwohn' ? `<th class="zahl">Strom (optional) ${info('eStromV')}<br>kWh</th>` : ''}</tr>${per}</table></div>
    <div class="tabwrap" style="margin-top:10px"><table class="tab">${kopf}${vglZeile}</table></div>
    <div data-o="e-verbrauch">${energieVerbrauchHtml(K)}</div></div>
  <div class="karte"${AW.ausweis === 'bedarf' ? '' : ' hidden'}><h3>Bedarf – vereinfacht aus der Heizlast (Lernwert) ${info('bedarfsausweis')}</h3>
    <p class="hinweis klein">H = (Φ<sub>HL,Geb</sub> − Σ Φ<sub>RH</sub>) / (20 °C − θ<sub>e</sub>); Q<sub>h</sub> = H · G<sub>t20/15</sub> · 24 h / 1000; Endenergie = Q<sub>h</sub> / A · e<sub>g</sub> + q<sub>w</sub>. Ohne solare und innere Gewinne, ohne Hilfsenergie – liegt deshalb eher zu hoch. Kein Ersatz für DIN V 18599.</p>
    <div class="tabwrap"><table class="tab">${kopf}
      ${nwZeile(`Gradtagzahl (Heizgrenze 15 °C, Innen 20 °C)${gradtagSel()}<div class="klein">Oder nachschlagen: ${GT_LINKS.map(([u, t]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(' · ')}<br>Mittel mehrerer Jahre nehmen, Ort und Zeitraum als Quelle eintragen.</div>`, 'G<sub>t20/15</sub>', 'Kd/a', 'energie.bedarf.gt', 'energie.bedarf.gt', '<td></td>', 'Gt')}
      ${nwZeile('Anlagenaufwandszahl Heizung' + vorschlagSel('eg'), 'e<sub>g</sub>', '–', 'energie.bedarf.eg', 'energie.bedarf.eg', '<td></td>', 'eg')}
      ${nwZeile('Warmwasserbedarf (Endenergie)' + vorschlagSel('qww'), 'q<sub>w</sub>', 'kWh/(m²·a)', 'energie.bedarf.qww', 'energie.bedarf.qww', '<td></td>', 'qw')}</table></div>
    ${E.art === 'nichtwohn' && E.stichtag === 'ab2027' ? '<p class="hinweis klein">Ab 2027 bekommen Nichtwohngebäude Effizienzklassen A bis G (Anlage 10a GModG). Die App zeigt dafür noch keine Klasse – Grenzen fehlen.</p>' : ''}
    <div data-o="e-bedarf">${energieBedarfHtml(K)}</div></div>`;
}
const eKw = (t, x, ik = '', e = 'kWh/(m²·a)') => `<div>${t}${ik ? ' ' + info(ik) : ''}<b>${ok(x) ? W(x, 1) + ' ' + e : '–'}</b></div>`;
const eKlasse = k => (k ? `<div>Effizienzklasse ${info('effKlasse')}<b>${esc(k)}</b></div>` : '');
const eKlHinweis = () => (S.energie.art === 'wohn' ? `<p class="hinweis klein">Klassengrenzen: ${esc(ENERGIEKLASSEN_QUELLE.text)}${ENERGIEKLASSEN_QUELLE.geprueft ? '' : ' – <span class="pruefen" style="display:inline">noch gegen den Gesetzestext prüfen</span>'}.</p>` : '');
const eWarnung = K => (K.flaecheWarnung ? `<div class="fehlliste" role="alert"><h3>Bezugsfläche prüfen</h3><p style="margin:0">${esc(K.flaecheWarnung)}</p></div>` : '');
const eFehl = (fehlt, was) => `<div class="fehlliste"><h3>${was} unvollständig – kein Ergebnis</h3><ul>${fehlt.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>`;
function energieVerbrauchHtml(K) {
  const V = K.verbrauch, art = S.energie.art;
  if (!V.vollstaendig) return eFehl(V.fehlt, 'Verbrauchsausweis');
  return `${eWarnung(K)}<div class="ergebnis">${eKw('Endenergiekennwert e<sub>End</sub>', V.eEnd, 'eEnd')}${eKw('Primärenergiekennwert e<sub>P</sub>', V.ePrim, 'eP')}${ok(V.eStrom) ? eKw('Stromkennwert', V.eStrom, 'eStrom') : ''}${eKlasse(V.klasse)}</div>
    ${art === 'wohn' ? `<div class="hinweis klein">Einordnung ${info('energieskala')}</div>${energieSkala(V.eEnd, art, K.vergleich)}${eKlHinweis()}` : energieAnteile(V.eEnd, verbrauchWW(K), K.vergleich)}
    <p class="hinweis klein">e<sub>End</sub> = Σ (Heizanteil · Klimafaktor + Warmwasser) / (${V.n} Jahre · ${W(K.A, 1)} m²); e<sub>P</sub> = e<sub>End</sub> · f<sub>p</sub> = ${W(V.eEnd, 1)} · ${W(K.fp, 2)}.</p>`;
}
function energieBedarfHtml(K) {
  const B = K.bedarf;
  if (!B.vollstaendig) return eFehl(B.fehlt, 'Bedarf');
  return `${eWarnung(K)}<div class="ergebnis"><div>H ${info('Hges')}<b>${W(B.H, 0)} W/K</b></div><div>Q<sub>h</sub> ${info('Qh')}<b>${W(B.Qh, 0)} kWh/a</b></div>${eKw('Endenergie', B.eEnd, 'eEnd')}${eKw('Primärenergie', B.ePrim, 'eP')}${eKlasse(B.klasse)}</div>
    ${S.energie.art === 'wohn' ? `<div class="hinweis klein">Einordnung ${info('energieskala')}</div>${energieSkala(B.eEnd, 'wohn', K.vergleich)}${eKlHinweis()}` : energieAnteile(B.eEnd, num(S.energie.bedarf.qww.wert), K.vergleich)}`;
}
// Warmwasseranteil am Verbrauchskennwert in kWh/(m²·a), Mittel über die Jahre
const verbrauchWW = K => K.verbrauch.perioden.reduce((a, p) => a + p.ww, 0) / (K.verbrauch.n * K.A);
// Nichtwohngebäude: Zusammensetzung der Endenergie statt Ampelfarben (ohne Vergleichswert gibt es keine Bewertung)
function energieAnteile(eEnd, ww, vergleich) {
  const hz = eEnd - ww, max = Math.max(eEnd, ok(vergleich) ? vergleich : 0) * 1.08;
  const pz = x => (x / max * 100).toFixed(2) + '%';
  return `<div class="ea"><div class="ea-kopf"><b>Zusammensetzung der Endenergie ${info('energieskala')}</b><span>kWh/(m²·a)</span></div>
    <div class="ea-bahn"><i class="hz" style="width:${pz(hz)}"></i><i class="ww" style="width:${pz(ww)}"></i>${ok(vergleich) ? `<u style="left:${pz(vergleich)}"></u>` : ''}</div>
    <div class="ea-leg"><span><i class="hz"></i>Heizung <b>${W(hz, 1)}</b></span><span><i class="ww"></i>Warmwasser <b>${W(ww, 1)}</b></span>${ok(vergleich) ? `<span><u></u>Vergleichswert <b>${W(vergleich, 1)}</b></span>` : ''}</div>
    ${ok(vergleich) ? '' : '<p class="hinweis klein">Ohne Vergleichswert für die Gebäudekategorie ist keine Bewertung in gut oder schlecht möglich.</p>'}</div>`;
}
// Kurzbeschreibung für den Ausdruck: Absätze (Leerzeile) und Zeilenumbrüche bleiben, **fett** wird fett
function beschreibungHtml(t) {
  const txt = String(t || '').trim();
  if (!txt) return '<p><i>Keine Kurzbeschreibung eingetragen.</i></p>';
  return txt.split(/\n\s*\n/).map(a => `<p>${idx(esc(a.trim())).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</p>`).join('');
}
// Abschnitt 6 im Ausdruck (nur wenn im Tab „Energieausweis“ eine Gebäudeart gewählt ist)
function energieBlattHtml() {
  const E = S.energie;
  if (!E.art) return '';
  const K = energieK(), V = K.verbrauch, B = K.bedarf, N = S.normwerte, AW = energieAW();
  const tr = N.traeger.find(t => t.id === E.traegerId);
  const awTxt = AW.pflicht === 'bedarf' ? 'Bedarfsausweis Pflicht' : AW.pflicht === '' ? `Wahlrecht – gewählt: ${AW.ausweis === 'verbrauch' ? 'Verbrauchsausweis' : AW.ausweis === 'bedarf' ? 'Bedarfsausweis' : '–'}` : '<span class="no">Angaben unvollständig</span>';
  const stTxt = n => { const [c, t] = nwStatus(n); return `<span class="${c}">${t}</span>`; };
  const nwZ = (t, n, d, e) => `<tr><td>${t}</td><td class="z">${n && ok(num(n.wert)) ? W(num(n.wert), d) : '–'}</td><td>${e}</td><td>${esc((n && n.quelle) || '–')}</td><td>${stTxt(n)}</td></tr>`;
  const grund = `<div class="block"><table><thead><tr><th>Grunddaten</th><th class="z">Wert</th><th>Einheit</th><th>Quelle</th><th>Status</th></tr></thead><tbody>
    <tr><td>Gebäudeart</td><td class="z">${E.art === 'wohn' ? 'Wohngebäude' : 'Nichtwohngebäude'}</td><td></td><td></td><td></td></tr>
    <tr><td>Ausweisart</td><td class="z">${awTxt}</td><td></td><td>${esc(AW.quelle || '–')}</td><td>${AW.quelle ? '<span class="pr">prüfen</span>' : ''}</td></tr>
    <tr><td>${E.art === 'wohn' ? 'Gebäudenutzfläche A<sub>N</sub>' : 'Bezugsfläche (Nettogrundfläche)'}</td><td class="z">${ok(K.A) ? W(K.A, 2) : '–'}</td><td>m²</td><td>${esc(E.flaecheQuelle || '–')}</td><td></td></tr>
    ${tr ? nwZ(`Primärenergiefaktor f<sub>p</sub> (${esc(tr.name || '?')})`, tr.fp, 2, '–') : '<tr><td>Energieträger</td><td colspan="4"><span class="no">nicht gewählt</span></td></tr>'}</tbody></table></div>`;
  const per = E.perioden.map((p, i) => { const R = V.perioden[i]; const d = x => (x ? x.split('-').reverse().join('.') : '–');
    return `<tr><td>${i + 1}</td><td>${d(p.von)} – ${d(p.bis)}</td><td class="z">${ok(num(p.kwh)) ? W(num(p.kwh), 0) : '–'}</td><td class="z">${ok(num(p.ww)) ? W(num(p.ww), 0) : '–'}</td><td class="z">${ok(num(p.kf)) ? W(num(p.kf), 2) : '–'}</td><td>${esc(p.kfQuelle || '–')}</td><td class="z">${ok(R.bereinigt) ? W(R.bereinigt, 0) : '–'}</td></tr>`; }).join('');
  const fehl = (f, was) => `<p class="no" style="font-size:8pt">${was} unvollständig: ${esc(f.map(x => x.text).join('; '))}</p>`;
  const kw = (t, x) => `<div>${t}<b>${ok(x) ? W(x, 1) + ' kWh/(m²·a)' : '–'}</b></div>`;
  const vLeer = E.perioden.every(p => ['von', 'bis', 'kwh', 'ww', 'kf', 'kfQuelle', 'strom'].every(k => !String(p[k] || '').trim()));
  const verbrauch = vLeer ? `<h3 class="rw-raum">Verbrauchskennwert</h3>
    <p style="font-size:8pt">Keine Verbrauchsdaten eingetragen (z. B. Neubau ohne Abrechnungen) – nur der Bedarf wird ausgewiesen.</p>` : `<h3 class="rw-raum">Verbrauchskennwert</h3>
    <div class="block"><table><thead><tr><th>#</th><th>Abrechnungszeitraum</th><th class="z">Verbrauch Hzg. + WW in kWh</th><th class="z">davon WW in kWh</th><th class="z">Klimafaktor</th><th>Quelle Klimafaktor</th><th class="z">bereinigt in kWh</th></tr></thead><tbody>${per}</tbody></table></div>
    ${V.vollstaendig ? `<div class="ergebnis">${kw('Endenergie e<sub>End</sub>', V.eEnd)}${kw('Primärenergie e<sub>P</sub>', V.ePrim)}${ok(V.eStrom) ? kw('Strom', V.eStrom) : ''}${V.klasse ? `<div>Effizienzklasse<b>${esc(V.klasse)}</b></div>` : ''}</div>
      ${E.art === 'wohn' ? energieSkala(V.eEnd, E.art, K.vergleich) : energieAnteile(V.eEnd, verbrauchWW(K), K.vergleich)}
      <p style="font-size:7.8pt">e<sub>End</sub> = Σ (Heizanteil · Klimafaktor + Warmwasser) / (${V.n} Jahre · ${W(K.A, 2)} m²) = ${W(V.eEnd, 1)} kWh/(m²·a); e<sub>P</sub> = e<sub>End</sub> · f<sub>p</sub> = ${W(V.eEnd, 1)} · ${W(K.fp, 2)} = ${W(V.ePrim, 1)} kWh/(m²·a).${ok(K.vergleich) ? ` Vergleichswert ${W(K.vergleich, 0)} kWh/(m²·a) (${esc(E.vergleich.quelle || '–')}).` : ''}</p>` : fehl(V.fehlt, 'Verbrauchskennwert')}`;
  const bedarf = `<h3 class="rw-raum">Bedarf – vereinfacht aus der Heizlast (Lernwert, kein Bedarfsausweis nach DIN V 18599)</h3>
    <div class="block"><table><thead><tr><th>Eingabe</th><th class="z">Wert</th><th>Einheit</th><th>Quelle</th><th>Status</th></tr></thead><tbody>
      ${nwZ('Gradtagzahl G<sub>t20/15</sub>', E.bedarf.gt, 0, 'Kd/a')}${nwZ('Anlagenaufwandszahl e<sub>g</sub>', E.bedarf.eg, 2, '–')}${nwZ('Warmwasserbedarf q<sub>w</sub>', E.bedarf.qww, 1, 'kWh/(m²·a)')}</tbody></table></div>
    ${B.vollstaendig ? `<div class="ergebnis"><div>H<b>${W(B.H, 0)} W/K</b></div><div>Q<sub>h</sub><b>${W(B.Qh, 0)} kWh/a</b></div>${kw('Endenergie', B.eEnd)}${kw('Primärenergie', B.ePrim)}${B.klasse ? `<div>Effizienzklasse<b>${esc(B.klasse)}</b></div>` : ''}</div>
      ${E.art === 'wohn' ? energieSkala(B.eEnd, E.art, K.vergleich) : energieAnteile(B.eEnd, num(E.bedarf.qww.wert), K.vergleich)}
      <p style="font-size:7.8pt">H = (Φ<sub>HL,Geb</sub> − Σ Φ<sub>RH</sub>) / (20 °C − θ<sub>e</sub>) = (${W(G.geb.phiHL, 0)} − ${W(B.phiRH, 0)}) W / ${W(20 - energieG().te, 1)} K = ${W(B.H, 0)} W/K; Q<sub>h</sub> = H · G<sub>t</sub> · 24 h / 1000 = ${W(B.Qh, 0)} kWh/a; Endenergie = Q<sub>h</sub> / A · e<sub>g</sub> + q<sub>w</sub> = ${W(B.qh, 1)} · ${W(num(E.bedarf.eg.wert), 2)} + ${W(num(E.bedarf.qww.wert), 1)} = ${W(B.eEnd, 1)} kWh/(m²·a). Ohne solare und innere Gewinne.</p>` : fehl(B.fehlt, 'Bedarf')}`;
  const kl = E.art === 'wohn' ? `<p style="font-size:7.8pt">Effizienzklassen: ${esc(ENERGIEKLASSEN_QUELLE.text)}${ENERGIEKLASSEN_QUELLE.geprueft ? '' : ' – noch gegen den Gesetzestext zu prüfen'}.</p>` : '';
  return `<h2><span class="nr">6</span>Energiekennwerte (Lern- und Vorplanungswerkzeug, kein Energieausweis)</h2>
    ${grund}${K.flaecheWarnung ? `<p class="warn" style="font-size:8pt">${esc(K.flaecheWarnung)}</p>` : ''}${AW.ausweis === 'bedarf' ? '' : verbrauch}${AW.ausweis === 'verbrauch' ? '' : bedarf}${kl}
    <p style="font-size:7.8pt;color:#5b6470">Kein amtlicher Energieausweis: Ausstellen dürfen nur Berechtigte. Ab 2027 ändert das GModG Form und Inhalt des Energieausweises.</p>`;
}
// Live-Aktualisierung im Tab „Energieausweis“ (ohne Neuaufbau, damit der Cursor im Feld bleibt)
function aktualisiereEnergie() {
  const K = energieK(), o = k => document.querySelector(`[data-o="${k}"]`);
  const set = (k, h) => { const el = o(k); if (el) el.innerHTML = h; };
  set('e-verbrauch', energieVerbrauchHtml(K));
  set('e-bedarf', energieBedarfHtml(K));
  S.energie.perioden.forEach((p, i) => { const R = K.verbrauch.perioden[i]; set('ep:' + p.id, ok(R.bereinigt) ? W(R.bereinigt, 0) : '–'); });
  document.querySelectorAll('#tab-energie [data-o^="nws:"]').forEach(el => { el.innerHTML = badge(hole(el.dataset.o.slice(4))); });
}
function bauteilNachweiseHtml() {
  const ws = S.bauteile.filter(b => b.herkunft === 'waermeschutz' && !(b.art === 'Fenster' || b.art === 'Außentür'));
  if (!ws.length) return '';
  const v = (x, d) => (ok(x) ? W(x, d) : '–');
  const ja = (okk, t) => `<span class="${okk ? 'ok' : 'no'}">${okk ? '✓' : '✗'} ${t}</span>`;
  const zeilen = ws.map(b => {
    const n = b.nachweis;
    if (!n) return `<tr><td>${esc(b.name)}</td><td colspan="4"><i>Nachweise nicht übergeben – Bauteil im Tab „Wärmeschutz“ berechnen und neu übergeben.</i></td></tr>`;
    const m = n.min, g = n.gmodg, s = n.schimmel, gl = n.glaser;
    const minT = m ? `R = ${v(m.Rvorh, 2)} ≥ R<sub>min</sub> = ${v(m.rmin, 2)}<br>${ja(m.ok, m.ok ? 'erfüllt' : 'nicht erfüllt')}${m.geprueft ? '' : '<br><span class="no">R<sub>min</sub> ungeprüft</span>'}` : '–';
    const gT = !g ? '–' : g.fall === 'nwg' ? `${g.faktor === 0.5 ? `U · 0,5 = ${v(g.Ur, 2)} · 0,5 = ${v(g.Uw, 3)}` : `U = ${v(g.Ur, 2)}`} ≤ Ū<sub>max</sub> = ${v(g.umax, 2)}<br><span style="font-size:7pt">§ 19, Anl. 3 Nr. ${esc(g.nr)}, Zone ${esc(g.zone)}</span><br>${ja(g.ok, g.ok ? 'eingehalten' : 'überschritten')}`
      : g.fall === 'neubau' ?`U = ${v(g.Ur, 2)} / U<sub>Ref</sub> = ${v(g.umax, 2)}<br>${ja(g.ok, g.ok ? 'Referenz erreicht' : 'Referenz verfehlt')}`
      : g.keine ? `Anl. 7 Nr. ${esc(g.nr)}: keine Anforderung` : `U = ${v(g.Ur, 2)} ≤ U<sub>max</sub> = ${v(g.umax, 2)} (Anl. 7 Nr. ${esc(g.nr)})<br>${ja(g.ok, g.ok ? 'erfüllt' : 'nicht erfüllt')}`;
    const sT = s ? `θ<sub>si</sub> = ${v(s.thetaSi, 1)} ≥ ${v(s.thetaMin, 1)} °C, f<sub>Rsi</sub> = ${v(s.fRsi, 2)}<br>${ja(s.ok, s.ok ? 'kein Schimmel' : 'Schimmelgefahr')}` : '–';
    const glT = !gl ? '–' : gl.muFehlt ? `μ fehlt: ${esc(gl.muFehlt.join(', '))}`
      : !gl.tauwasser ? `kein Tauwasser<br>${ja(true, 'erfüllt')}`
      : `M<sub>c</sub> = ${v(gl.mc, 3)} ≤ ${v(gl.mcGrenze, 3)} kg/m²<br>M<sub>ev</sub> = ${v(gl.mev, 3)} ≥ M<sub>c</sub><br>${ja(gl.ok, gl.ok ? 'zulässig' : 'unzulässig')}`;
    const AS = { luft: 'Außenluft', erdreich: 'Erdreich', innen: 'R_se = R_si (unbeheizter Raum oder belüftete Luftschicht)' };
    const rb = n.rb ? `<div class="aufbau-kurz">θ<sub>i</sub> ${v(n.rb.ti, 1)} °C / θ<sub>e</sub> ${v(n.rb.te, 1)} °C${m && m.din ? ` · DIN 4108-2:${esc(m.din)}` : ''}${n.rb.aussenseite ? ` · außen: ${esc(AS[n.rb.aussenseite] || n.rb.aussenseite)}${ok(n.rb.rse) ? ` (R<sub>se</sub> ${v(n.rb.rse, 2)})` : ''}` : ''}</div>` : '';
    return `<tr><td>${esc(b.name)}${rb}</td><td>${minT}</td><td>${gT}</td><td>${sT}</td><td>${glT}</td></tr>`;
  }).join('');
  return `<h3 class="rw-raum">Wärmeschutznachweise der Bauteile (aus Tab „Wärmeschutz“)</h3>
  <table class="nachweise"><thead><tr><th>Bauteil</th><th>Mindestwärmeschutz DIN 4108-2<br>R in m²K/W</th><th>GModG<br>U in W/(m²·K)</th><th>Schimmel (Fläche)</th><th>Tauwasser Glaser DIN 4108-3</th></tr></thead><tbody>${zeilen}</tbody></table>
  ${ws.some(b => b.nachweis && b.nachweis.gmodg && b.nachweis.gmodg.fall === 'nwg') ? `<p style="font-size:7.8pt">GModG Nichtwohngebäude (§ 19 mit Anlage 3): Der Höchstwert gilt für den flächengewichteten Mittelwert Ū der opaken Außenbauteile je Temperaturzone (≥ 19 °C: 0,28; 12 bis < 19 °C: 0,50 W/(m²·K)); Bauteile gegen Erdreich oder unbeheizte Räume zählen mit dem Faktor 0,5. Hält jedes Bauteil den Höchstwert ein, ist auch der Mittelwert eingehalten.</p>` : ''}
  <p style="font-size:7.8pt;color:#5b6470">Ausführliche Rechnung (Temperaturverlauf, Glaser-Diagramm) im Ausdruck der Wärmeschutz-App. Schimmelnachweis für die ungestörte Fläche (θ<sub>i</sub> 20 °C, φ<sub>i</sub> 50 %, θ<sub>e</sub> −5 °C).</p>`;
}
// Kurzform für die Vorzeigeseite
function aufbauKurz(b) {
  if (b.herkunft !== 'waermeschutz') return esc(b.aufbau || '');
  return (b.schichten || []).map(s => `${ok(s.d) ? W(s.d, 1) + ' cm ' : ''}${esc(s.name)}`).join(' · ');
}
function ucText(b) { const u = num(b.U) + num(b.dUWB); return ok(u) ? W(u, 3) : '<span class="status no">fehlt</span>'; }

// ── 3 Normwerte ───────────────────────────────────────────────────────────
function rNormwerte() {
  const N = S.normwerte;
  const kopf = (extra = '') => `<tr>${extra}<th>Größe</th><th>Zeichen</th><th>Wert</th><th>Einheit</th><th>Quelle (Norm, Tabelle, Seite) ${info('quelle')}</th><th>geprüft ${info('geprueft')}</th><th>Status</th></tr>`;
  const weg = (art, id) => `<button class="btn-icon no-print" data-a="nw-weg" data-art="${art}" data-id="${id}" title="Zeile löschen">×</button>`;
  const st = N.standorte.map(s => {
    const b = `normwerte.standorte.#${s.id}`, pf = `nw.st.${s.id}`;
    return `<tr class="gruppe"><td colspan="8"><div style="display:flex;gap:8px;align-items:center">Standort ${info('standort')} ${inp(b + '.name', '', 'n', 'placeholder="Ort / PLZ"')}${weg('standorte', s.id)}</div></td></tr>
      ${nwZeile('Norm-Außentemperatur', 'θ<sub>e</sub>', '°C', b + '.te', pf + '.te', '<td></td>', 'theta_e')}
      ${nwZeile('Jahresmittel der Außentemperatur', 'θ<sub>m,e</sub>', '°C', b + '.tme', pf + '.tme', '<td></td>', 'theta_me')}`;
  }).join('');
  const ra = N.raumarten.map(r => {
    const b = `normwerte.raumarten.#${r.id}`, pf = `nw.ra.${r.id}`;
    return `<tr class="gruppe"><td colspan="8"><div style="display:flex;gap:8px;align-items:center">Raumart ${info('raumart')} ${inp(b + '.name', '', 'n', 'placeholder="z. B. Gruppenraum"')}${weg('raumarten', r.id)}</div></td></tr>
      ${nwZeile('Norm-Innentemperatur', 'θ<sub>int</sub>', '°C', b + '.tint', pf + '.tint', '<td></td>', 'theta_int')}
      ${nwZeile('Mindestluftwechsel (Verfahren DIN 2003 und DIN/TS)', 'n<sub>min</sub>', '1/h', b + '.nmin', pf + '.nmin', '<td></td>', 'nmin')}`;
  }).join('');
  const liste = (art, sym, titel, pfk) => N[art].map(x => {
    const b = `normwerte.${art}.#${x.id}`;
    return nwZeile(`${titel} ${info(pfk)} ${inp(b + '.klasse', '', 'n', 'placeholder="Klasse / Bedingung"')} ${info('klasse')}`, sym, '–', b + '.w', `nw.${pfk}.${x.id}.w`, `<td>${weg(art, x.id)}</td>`);
  }).join('');
  return `<div class="karte"><h2>Normwert-Tabellen</h2>
    <p class="hinweis">Die App enthält keine Normwerte. Trage jeden Wert selbst aus der Norm ein, mit Quelle (Norm, Tabelle, Seite), und setze den Haken „geprüft“. Nur geprüfte Werte gehen in die Rechnung ein.</p></div>
  <div class="karte"><h3>Standort: θ<sub>e</sub> und θ<sub>m,e</sub></h3><div class="tabwrap"><table class="tab">${kopf('<th></th>')}${st}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="nw-neu" data-art="standorte">+ Standort</button></div>
  <div class="karte"><h3>Raumarten: θ<sub>int</sub> und Mindestluftwechsel</h3><div class="tabwrap"><table class="tab">${kopf('<th></th>')}${ra}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="nw-neu" data-art="raumarten">+ Raumart</button></div>
  <div class="karte"><h3>Erdreich und Luft</h3><div class="tabwrap"><table class="tab">${kopf()}
    ${nwZeile('Korrekturfaktor jährliche Temperaturschwankung', 'f<sub>g1</sub>', '–', 'normwerte.fg1', 'nw.fg1', '', 'fg1')}
    ${nwZeile('Korrekturfaktor Grundwasser', 'G<sub>w</sub>', '–', 'normwerte.Gw', 'nw.Gw', '', 'Gw')}
    ${nwZeile('Wärmekapazität der Luft', 'ρ·c<sub>p</sub>', 'Wh/(m³·K)', 'normwerte.rhocp', 'nw.rhocp', '', 'rhocp')}</table></div></div>
  <div class="karte"><h3>Lüftung über die Hüllfläche (nur Verfahren DIN/TS 12831-1:2020)</h3>
    <p class="hinweis klein">f<sub>env</sub> und f<sub>Geb</sub> stammen aus dem wbs-Musterbeispiel (rückgerechnet). Erst mit DIN EN 12831-1 Tab. B.8 / B.2.14 und DIN/TS 12831-1 sind sie normgeprüft.</p>
    <div class="tabwrap"><table class="tab">${kopf()}
    ${nwZeile('Luftdurchlässigkeit der Hülle bei 50 Pa', 'q<sub>env,50</sub>', 'm³/(h·m²)', 'normwerte.qenv50', 'nw.qenv50', '', 'qenv50')}
    ${nwZeile('Faktor Leckage-Volumenstrom', 'f<sub>env</sub>', '–', 'normwerte.fenv', 'nw.fenv', '', 'fenv')}
    ${nwZeile('Gebäude-Anteil der Leckage', 'f<sub>Geb</sub>', '–', 'normwerte.fGeb', 'nw.fGeb', '', 'fGeb')}</table></div></div>
  <div class="karte"><h3>Abschirmungskoeffizient e ${info('e')}</h3><div class="tabwrap"><table class="tab">${kopf('<th></th>')}${liste('e', 'e', 'e', 'e')}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="nw-neu" data-art="e">+ Zeile e</button></div>
  <div class="karte"><h3>Höhenkorrekturfaktor ε ${info('eps')}</h3><div class="tabwrap"><table class="tab">${kopf('<th></th>')}${liste('eps', 'ε', 'ε', 'eps')}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="nw-neu" data-art="eps">+ Zeile ε</button></div>`;
}

// ── 4 Raum eingeben ───────────────────────────────────────────────────────
const raumListenName = r => [r.nr, r.name].map(x => String(x || '').trim()).filter(Boolean).join(' ') || '(ohne Namen)';
function raumSummeHtml() {
  const s = G.summe, g = G.geb, n = G.raeume.filter(R => R.vollstaendig).length;
  return `<div>Σ Φ<sub>HL</sub> <b>${s ? W(s.phiHL) + ' W' : '–'}</b></div>
    <div>Φ<sub>HL,Geb</sub> <b>${g ? W(g.phiHL / 1000, 2) + ' kW' : '–'}</b></div>
    <div class="hinweis klein">${n} von ${S.raeume.length} Räumen vollständig</div>`;
}
// linke Spalte im Tab „Räume“; auf schmalen Bildschirmen statt der Liste eine Auswahl
function raumListeHtml() {
  const zeilen = S.raeume.map((r, i) => {
    const R = G.raeume[i];
    return `<button type="button" class="rl-zeile${r.id === S.raumAuswahl ? ' aktiv' : ''}" data-a="raum-waehlen" data-id="${r.id}" aria-current="${r.id === S.raumAuswahl}">
      <span class="rl-punkt ${R.vollstaendig ? 'ok' : 'no'}" data-o="rp:${r.id}" title="${R.vollstaendig ? 'vollständig' : 'unvollständig'}"></span>
      <span class="rl-name" data-o="rn:${r.id}">${esc(raumListenName(r))}</span><span class="rl-w" data-o="rl:${r.id}">${R.vollstaendig ? W(R.phiHL) : '–'}</span></button>`;
  }).join('');
  const auswahl = S.raeume.length ? `<label class="feld rl-auswahl">Raum ${sel('raumAuswahl', '', S.raeume.map(r => [r.id, raumListenName(r)]))}</label>` : '';
  return `<aside class="karte raumliste"><h2>Räume <span class="einh">Φ<sub>HL</sub> in W</span></h2>
    ${auswahl}<div class="rl-liste">${zeilen || '<p class="hinweis klein">Noch keine Räume.</p>'}</div>
    <button class="btn btn-primaer rl-neu" data-a="raum-neu">+ Neuer Raum</button>
    <div class="rl-summe" data-o="rl-summe">${raumSummeHtml()}</div></aside>`;
}
function rRaum() {
  const liste = raumListeHtml(), r = gewaehlt();
  if (!r) return `<div class="raeume-layout">${liste}<div class="raum-form"><div class="karte"><h2>Kein Raum gewählt</h2>
    <p class="hinweis">Mit „+ Neuer Raum“ einen Raum anlegen. Jede Eingabe wird sofort gespeichert – es gibt kein „Übernehmen“ mehr.</p></div></div></div>`;
  return `<div class="raeume-layout">${liste}<div class="raum-form">${raumFormHtml(r)}</div></div>`;
}
function raumFormHtml(r) {
  const N = S.normwerte, e = `raeume.#${r.id}`;
  const raOpts = [['', '— Raumart wählen —']].concat(N.raumarten.map(x => [x.id, `${x.name || '(ohne Namen)'} – θ_int ${nwText(x.tint, 1, '°C')}`]));
  const btOpts = [['', '— Bauteil —']].concat(S.bauteile.map(b => [b.id, `${b.name || '(ohne Namen)'} (U_c ${ok(num(b.U) + num(b.dUWB)) ? W(num(b.U) + num(b.dUWB), 3) : '?'})`]));
  const anOpts = [['', '—']].concat(Object.entries(ANGRENZUNG));
  const eOpts = [['', '— wählen —']].concat(N.e.map(x => [x.id, `${x.klasse || '(ohne Klasse)'}: ${nwText(x.w, 3, '')}`]));
  const epsOpts = [['', '— wählen —']].concat(N.eps.map(x => [x.id, `${x.klasse || '(ohne Klasse)'}: ${nwText(x.w, 2, '')}`]));
  const ts = S.optionen.verfahren === 'dints2020';
  const din = S.optionen.verfahren === 'din2003' || ts;
  const fl = r.flaechen.map((f, i) => {
    const b = `${e}.flaechen.#${f.id}`, pf = `raum.fl.${f.id}`;
    const tx = f.an === 'unbeheizt' || f.an === 'beheizt';
    const zusatz = tx ? inp(b + '.thetaX', pf + '.thetaX', 'z', `placeholder="${f.an === 'unbeheizt' ? 'θ_u' : 'θ_j'}"`)
      : f.an === 'unbeheiztBu' ? `${inp(b + '.thetaX', pf + '.thetaX', 'z', 'placeholder="b_u"')} ${inp(b + '.buQuelle', pf + '.buQuelle', 'q', 'placeholder="Quelle b_u (Tabelle)"')}`
      : f.an === 'erdreich' && din ? `${inp(b + '.Uequiv', pf + '.Uequiv', 'z', 'placeholder="U_equiv"')} ${inp(b + '.UequivQuelle', pf + '.UequivQuelle', 'q', 'placeholder="Quelle U_equiv (Tabelle)"')}` : '';
    return `<tr><td>${i + 1}</td>
      <td>${sel(b + '.bauteilId', pf + '.bauteilId', btOpts, false)}</td>
      <td>${sel(b + '.ausrichtung', '', AUSRICHTUNG.map(a => [a, a || '–']), false)}</td>
      <td class="lh">${inp(b + '.fL', pf + '.fL', 'z', 'placeholder="L"')}<span>×</span>${inp(b + '.fH', pf + '.fH', 'z', 'placeholder="H"')}</td>
      <td>${inp(b + '.Ab', pf + '.Ab', 'z', String(f.fL || f.fH || '').trim() ? 'readonly title="aus Länge × Höhe"' : '')}</td><td>${inp(b + '.Az', pf + '.Az')}</td>
      <td class="zahl" data-o="an:${f.id}">–</td>
      <td>${sel(b + '.an', pf + '.an', anOpts)}</td>
      <td>${zusatz}</td>
      <td class="zahl" data-o="phi:${f.id}">–</td>
      <td><button class="btn-icon" data-a="fl-weg" data-id="${f.id}" title="Fläche entfernen">×</button></td></tr>`;
  }).join('');
  const lu = `${e}.lueftung`;
  return `<div class="karte"><div class="raum-kopf"><h2>Raum <span data-o="rkopf">${esc(raumListenName(r))}</span></h2>
      <div class="knoepfe"><button class="btn btn-klein" data-a="raum-dup">Duplizieren</button><button class="btn btn-klein" data-a="raum-weg">Löschen</button></div></div>
    <div class="reihe vier">${feld('Nr.', e + '.nr', 'raum.nr', '', 't')}${feld('Raumname', e + '.name', 'raum.name', '', 't')}${feld('Geschoss', e + '.geschoss', '', '', 't')}
      <div><label class="feld">Raumart ${info('raumart')} → θ<sub>int</sub> ${info('theta_int')}${sel(e + '.raumartId', 'raum.raumartId', raOpts)}</label>
        <button type="button" class="fb-link klein" data-a="nw-dialog" data-art="raumarten" data-raum="${r.id}">+ neue Raumart anlegen</button></div></div>
    <div class="radio"><label><input type="radio" name="amodus" data-b="${e}.amodus" data-r="1" value="LB" ${r.amodus !== 'A' && r.amodus !== 'TF' ? 'checked' : ''}> Fläche aus Länge × Breite</label>
      <label><input type="radio" name="amodus" data-b="${e}.amodus" data-r="1" value="TF" ${r.amodus === 'TF' ? 'checked' : ''}> aus mehreren Teilflächen ${info('teilflaeche')}</label>
      <label><input type="radio" name="amodus" data-b="${e}.amodus" data-r="1" value="A" ${r.amodus === 'A' ? 'checked' : ''}> Fläche A direkt</label></div>
    ${r.amodus === 'TF' ? teilflaechenHtml(r) : ''}
    <div class="reihe vier">
      ${r.amodus === 'A' ? feld('Fläche A ' + info('A'), e + '.A', 'raum.A', 'm²', 'z') : r.amodus === 'TF' ? '' : feld('Länge L ' + info('L'), e + '.L', 'raum.L', 'm', 'z') + feld('Breite B ' + info('B'), e + '.B', 'raum.B', 'm', 'z')}
      ${feld('lichte Höhe h<sub>i</sub> ' + info('hi'), e + '.hi', 'raum.hi', 'm', 'z')}
      <div><span class="hinweis klein">A ${info('A')} in m² · V<sub>i</sub> ${info('Vi')} in m³</span><span class="ausgabe" data-o="AV">–</span></div>
    </div>
  </div>
  <div class="karte"><h2>Hüllflächen</h2>
    <label class="haken" style="margin-bottom:8px" data-pf="raum.flaechen"><input type="checkbox" data-b="${e}.innenliegend" data-r="1" ${r.innenliegend ? 'checked' : ''}> innenliegend, keine Transmission (alle Nachbarräume mit gleicher Temperatur) ${info('innenliegend')}</label>
    ${r.innenliegend && !r.flaechen.length ? '<p class="hinweis">Φ<sub>T</sub> = 0 W. Grenzt der Raum an Nachbarräume mit anderer Temperatur, an Erdreich oder an Unbeheiztes, den Haken entfernen und diese Flächen eintragen.</p>' : `<div class="tabwrap"><table class="tab"><tr><th>#</th><th>Bauteil ${info('Uc')}</th><th>Ausrichtung ${info('ausrichtung')}</th><th class="zahl">L × H ${info('LH')}<br>m</th><th class="zahl">A brutto ${info('Ab')}<br>m²</th><th class="zahl">Abzug Öffn. ${info('Az')}<br>m²</th><th class="zahl">A netto ${info('An')}<br>m²</th><th>angrenzend an ${info('angrenzend')}</th><th>θ<sub>u</sub> ${info('theta_u')} / θ<sub>j</sub> ${info('theta_j')} in °C · b<sub>u</sub> ${info('buTab')}${din ? ' · U<sub>equiv</sub> ' + info('Uequiv') : ''}</th><th class="zahl">Φ<sub>T</sub> ${info('PhiT')}<br>W</th><th></th></tr>
    ${fl || '<tr><td colspan="11" class="hinweis" data-pf="raum.flaechen">Noch keine Fläche.</td></tr>'}</table></div>
    <button class="btn btn-klein" style="margin-top:8px" data-a="fl-neu">+ Hüllfläche</button>`}
    ${S.bauteile.length ? '' : '<p class="hinweis klein">Zuerst Bauteile im Tab „Wärmeschutz“ berechnen oder im Tab „Bauteile“ anlegen.</p>'}
  </div>
  <div class="karte"><h2>Lüftung</h2>
    <div class="reihe drei">${feld('Zuluftvolumenstrom V̇<sub>su</sub> ' + info('Vsu'), lu + '.Vsu', 'raum.lu.Vsu', 'm³/h', 'z')}
      <div><span class="hinweis klein">Zulufttemperatur über</span><div class="radio">
        <label><input type="radio" name="sumodus" data-b="${lu}.suModus" data-r="1" value="eta" ${r.lueftung.suModus !== 'theta' ? 'checked' : ''}> <span>η<sub>WRG</sub></span> ${info('eta')}</label>
        <label><input type="radio" name="sumodus" data-b="${lu}.suModus" data-r="1" value="theta" ${r.lueftung.suModus === 'theta' ? 'checked' : ''}> <span>θ<sub>su</sub> direkt</span> ${info('theta_su')}</label></div></div>
      ${r.lueftung.suModus === 'theta' ? feld('Zulufttemperatur θ<sub>su</sub> ' + info('theta_su'), lu + '.thetaSu', 'raum.lu.thetaSu', '°C', 'z') : feld('Rückwärmzahl η<sub>WRG</sub> ' + info('eta'), lu + '.eta', 'raum.lu.eta', '–', 'z')}
    </div>
    ${ts ? `<div class="reihe drei">${feld('Abluftvolumenstrom V̇<sub>ex</sub> ' + info('Vex'), lu + '.Vex', 'raum.lu.Vex', 'm³/h', 'z')}${feld('Überströmluft V̇<sub>tr</sub> ' + info('Vtr'), lu + '.Vtr', 'raum.lu.Vtr', 'm³/h', 'z')}${feld('Temperatur Überströmluft θ<sub>tr</sub> ' + info('theta_tr'), lu + '.thetaTr', 'raum.lu.thetaTr', '°C', 'z')}</div>
    <div class="reihe drei">${feld('n<sub>min</sub> für diesen Raum ' + info('nminRaum') + ' <span class="einh">(leer = aus Raumart)</span>', lu + '.nminRaum', 'raum.lu.nminRaum', '1/h', 'z')}${feld('Quelle / Begründung n<sub>min</sub>', lu + '.nminQuelle', 'raum.lu.nminQuelle', '', 't', 'placeholder="z. B. Mindestluft über Lüftungsanlage gedeckt"')}
      <div><span class="hinweis klein">A<sub>env</sub> ${info('Aenv')} in m² · θ<sub>su</sub> in °C · q in m³/h</span><span class="ausgabe" data-o="lu">–</span></div></div>`
    : `<div class="reihe drei">${feld('Abluftvolumenstrom V̇<sub>ex</sub> ' + info('Vex') + (din ? '' : ' <span class="einh">(nur Info)</span>'), lu + '.Vex', 'raum.lu.Vex', 'm³/h', 'z')}${feld('Luftwechsel bei 50 Pa n<sub>50</sub> ' + info('n50'), lu + '.n50', 'raum.lu.n50', '1/h', 'z')}
      <div><span class="hinweis klein">θ<sub>su</sub> in °C · V̇ ${info('Vinf')} ${info('Vtherm')} in m³/h</span><span class="ausgabe" data-o="lu">–</span></div></div>
    <div class="reihe"><label class="feld">Abschirmungskoeffizient e ${info('e')} ${sel(lu + '.eId', 'raum.lu.eId', eOpts)}</label><label class="feld">Höhenkorrekturfaktor ε ${info('eps')} ${sel(lu + '.epsId', 'raum.lu.epsId', epsOpts)}</label></div>`}
  </div>
  <div class="karte"><h2>Aufheizzuschlag ${info('PhiRH')}</h2>
    <div class="radio">${[['', 'kein Aufheizzuschlag'], ['direkt', 'Φ<sub>RH</sub> direkt in W'], ['fRH', 'Φ<sub>RH</sub> = A<sub>R</sub> · f<sub>RH</sub>']].map(([v, t]) =>
      `<label><input type="radio" name="rhmodus" data-b="${e}.rhModus" data-r="1" value="${v}" ${rhModusVon(r) === v ? 'checked' : ''}> <span>${t}</span></label>`).join('')} ${info('fRH')}</div>
    ${rhModusVon(r) === 'direkt' ? `<div class="reihe">${feld('Φ<sub>RH</sub>', e + '.phiRH', 'raum.phiRH', 'W', 'z')}</div>` : ''}
    ${rhModusVon(r) === 'fRH' ? `<div class="reihe">${feld('Wiederaufheizfaktor f<sub>RH</sub>', e + '.fRH', 'raum.fRH', 'W/m²', 'z')}${feld('Quelle f<sub>RH</sub>', e + '.fRHQuelle', 'raum.fRHQuelle', '', 't', 'placeholder="z. B. Laasch, Haustechnik, Tab. 8.47"')}</div>` : ''}
    <p class="hinweis klein">Nur ansetzen, wenn eine Heizunterbrechung mit dem Bauherrn vereinbart ist.</p>
  </div>
  <div class="karte"><h2>Ergebnis des Raums</h2><div data-o="raumerg"></div>
    <details class="auf rw-auf"><summary>Rechenweg anzeigen</summary><div data-o="raumrw"></div></details>
    <p class="hinweis klein">Jede Eingabe wird sofort gespeichert.</p>
  </div>`;
}
function teilflaechenHtml(r) {
  const tf = r.teilflaechen || (r.teilflaechen = []);
  const z = tf.map((t, i) => {
    const b = `raeume.#${r.id}.teilflaechen.#${t.id}`, pf = `raum.tf.${t.id}`;
    return `<tr><td>${i + 1}</td><td>${inp(b + '.bez', '', 'n', 'placeholder="z. B. Hauptteil"')}</td>
      <td>${inp(b + '.L', pf + '.L')}</td><td>${inp(b + '.B', pf + '.B')}</td>
      <td><label class="haken"><input type="checkbox" data-b="${b}.minus" ${t.minus ? 'checked' : ''}> abziehen</label></td>
      <td class="zahl" data-o="tf:${t.id}">–</td>
      <td><button class="btn-icon" data-a="tf-weg" data-id="${t.id}" title="Teilfläche entfernen">×</button></td></tr>`;
  }).join('');
  return `<div class="tabwrap"><table class="tab"><tr><th>#</th><th>Bezeichnung</th><th class="zahl">Länge L<br>m</th><th class="zahl">Breite B<br>m</th><th>Aussparung</th><th class="zahl">A<sub>i</sub> ${info('teilflaeche')}<br>m²</th><th></th></tr>
    ${z || '<tr><td colspan="7" class="hinweis" data-pf="raum.teilflaechen">Noch keine Teilfläche.</td></tr>'}</table></div>
    <button class="btn btn-klein" style="margin:8px 0 12px" data-a="tf-neu">+ Teilfläche</button>
    <p class="hinweis klein">Grundfläche A = Σ (± L<sub>i</sub> · B<sub>i</sub>). „abziehen“ für Aussparungen, z. B. Treppenloch oder Schacht.</p>`;
}
function raumErgebnisHtml(R) {
  const hw = R.hinweise.map(h => `<div class="hinweisbox">${idx(esc(h))}</div>`).join('');
  if (!R.vollstaendig) return fehlHtml(R) + hw;
  return `<div class="ergebnis"><div>Φ<sub>T</sub> ${info('PhiT')}<b>${W(R.phiT)} W</b></div><div>Φ<sub>V</sub> ${info('PhiV')}<b>${W(R.phiV)} W</b></div><div>Φ<sub>RH</sub> ${info('PhiRH')}<b>${R.rhGesetzt ? W(R.phiRH) + ' W' : '–'}</b></div>
    <div class="haupt">Φ<sub>HL</sub> ${info('PhiHL')}<b>${W(R.phiHL)} W</b></div><div>φ ${info('phi')}<b>${W(R.phiSpez, 1)} W/m²</b></div></div>${hw}`;
}
function fehlHtml(R) {
  return `<div class="fehlliste"><h3>Raum unvollständig – kein Ergebnis</h3><ul>${R.fehlt.map(x => `<li>${idx(esc(x.text))}</li>`).join('')}</ul></div>`;
}

// ── 5 Raumtabelle ─────────────────────────────────────────────────────────
function rTabelle() {
  if (!S.raeume.length) return '<div class="karte"><h2>Ergebnis</h2><p class="hinweis">Noch keine Räume. Im Tab „Räume“ mit „+ Neuer Raum“ einen Raum anlegen.</p></div>';
  const z = G.raeume.map((R, i) => {
    const r = S.raeume[i], o = offen.has(r.id), v = R.vollstaendig;
    return `<tr class="${v ? '' : 'unvoll'}"><td><button class="btn-icon" style="color:var(--text)" data-a="auf" data-id="${r.id}" aria-expanded="${o}" title="Rechenweg">${o ? '▾' : '▸'}</button></td>
      <td>${esc(r.nr)}</td><td>${esc(r.name)}</td><td class="zahl">${W(R.w.A, 2)}</td><td class="zahl">${W(R.w.V, 1)}</td><td class="zahl">${W(R.w.tint, 1)}</td>
      <td class="zahl">${W(R.phiT)}</td><td class="zahl">${W(R.phiV)}</td><td class="zahl">${v ? (R.rhGesetzt ? W(R.phiRH) : '–') : '–'}</td><td class="zahl"><b>${W(R.phiHL)}</b></td><td class="zahl">${W(R.phiSpez, 1)}</td>
      <td>${v ? '<span class="status ok">vollständig</span>' : '<span class="status no">unvollständig</span>'}</td>
      <td class="no-print" style="white-space:nowrap"><button class="btn btn-klein" data-a="raum-aendern" data-id="${r.id}">Ändern</button>
        </td></tr>
      ${o ? `<tr><td></td><td colspan="12">${v ? rwTabelle(R, false) : ''}${raumErgebnisHtml(R)}</td></tr>` : ''}`;
  }).join('');
  const s = G.summe, nV = G.raeume.filter(R => R.vollstaendig).length, nw = G.nachweis;
  const kopf = `<div class="karte ergebnis-kopf"><h2>Ergebnis</h2><div class="ergebnis">
      <div class="haupt">Gebäudeheizlast ${G.geb && (G.geb.ts || G.geb.din03) ? 'Φ<sub>HL,Geb</sub>' : 'Σ Φ<sub>HL</sub>'} ${info('PhiGeb')}<b>${G.geb ? W(G.geb.phiHL / 1000, 2) + ' kW' : '–'}</b></div>
      <div>Nachweis Wärmeerzeuger ${info('eta_nw')}<b>${nw ? `η = ${W(nw.eta, 3)} ${nw.erfuellt ? '<span class="status ok">erfüllt</span>' : '<span class="status no">nicht erfüllt</span>'}` : `<span style="font-size:.85rem;font-weight:400">${esc(nachweisText())}</span>`}</b></div>
      <div>Räume<b>${nV} von ${S.raeume.length} vollständig</b></div></div>
    <p class="hinweis klein">Rechenweg eines Raums über ▸ aufklappen. „Ändern“ öffnet den Raum im Tab „Räume“. Druckfertig im Tab „Ausdruck“.</p></div>`;
  return `${kopf}${verlusteHtml()}<div class="karte"><h2>Raumtabelle</h2><div class="tabwrap"><table class="tab">
    <tr><th></th><th>Nr.</th><th>Raum</th><th class="zahl">A ${info('A')}<br>m²</th><th class="zahl">V ${info('Vi')}<br>m³</th><th class="zahl">θ<sub>int</sub> ${info('theta_int')}<br>°C</th><th class="zahl">Φ<sub>T</sub> ${info('PhiT')}<br>W</th><th class="zahl">Φ<sub>V</sub> ${info('PhiV')}<br>W</th><th class="zahl">Φ<sub>RH</sub> ${info('PhiRH')}<br>W</th><th class="zahl">Φ<sub>HL</sub> ${info('PhiHL')}<br>W</th><th class="zahl">φ ${info('phi')}<br>W/m²</th><th>Status</th><th></th></tr>
    ${z}
    <tr class="summe"><td></td><td></td><td>Summe</td><td class="zahl">${s ? W(s.A, 2) : '–'}</td><td class="zahl">${s ? W(s.V, 1) : '–'}</td><td></td><td class="zahl">${s ? W(s.phiT) : '–'}</td><td class="zahl">${s ? W(s.phiV) : '–'}</td><td class="zahl">${s ? W(s.phiRH) : '–'}</td><td class="zahl">${s ? W(s.phiHL) : '–'}</td><td class="zahl">${s ? W(s.phiSpez, 1) : '–'}</td><td colspan="2">${s ? '' : '<span class="status no">Räume unvollständig</span>'}</td></tr>
    </table></div>
    ${gebHinweis()}</div>`;
}
// „Wohin geht die Wärme?“ – Summe der Raumheizlasten nach Bauteil und Lüftung (nur vollständige Räume)
function verlusteHtml() {
  const vR = G.raeume.filter(R => R.vollstaendig);
  if (!vR.length) return '';
  const m = new Map();
  vR.forEach(R => R.zeilen.forEach(z => { if (ok(z.phi) && z.phi > 0) { const b = S.bauteile.find(x => x.id === z.btId); const k = b ? b.name || 'Bauteil' : 'Bauteil ?'; m.set(k, (m.get(k) || 0) + z.phi); } }));
  const lueft = vR.reduce((a, R) => a + (ok(R.phiV) ? R.phiV : 0), 0);
  const posten = [...m.entries()].map(([n, w]) => ({ n, w, l: false })).concat(lueft > 0 ? [{ n: 'Lüftung (Leckage, Zuluft, Mindestluft)', w: lueft, l: true }] : []).sort((a, b) => b.w - a.w);
  const sum = posten.reduce((a, p) => a + p.w, 0), max = posten.length ? posten[0].w : 1;
  return `<div class="karte"><h2>Wohin geht die Wärme?</h2>
    <div class="verluste">${posten.map(p => `<div class="vl-zeile"><span class="vl-name" title="${esc(p.n)}">${esc(p.n)}</span><span class="vl-balken"><i class="${p.l ? 'lueft' : ''}" style="width:${(p.w / max * 100).toFixed(1)}%"></i></span><span class="vl-wert">${W(p.w)} W · ${W(p.w / sum * 100, 0)} %</span></div>`).join('')}</div>
    <p class="hinweis klein">Summe der Raumheizlasten${vR.length < G.raeume.length ? ` (${vR.length} von ${G.raeume.length} Räumen vollständig)` : ''}: ${W(sum)} W. Wärmegewinne aus wärmeren Nachbarräumen sind nicht abgezogen.</p></div>`;
}
// Ampel je Tab: grün = fertig, rot = es fehlt etwas, nichts = noch nicht begonnen
function tabStatus() {
  const st = {};
  const P = S.projekt;
  st.projekt = P.standortId && S.optionen.verfahren && ok(num(P.phiWE)) ? 'ok' : 'no';
  const ws = S.bauteile.filter(b => b.nachweis && b.nachweis.glaser);
  st.glaser = ws.length ? (ws.every(b => b.nachweis.glaser.ok !== false && !b.nachweis.glaser.muFehlt) ? 'ok' : 'no') : '';
  st.bauteile = S.bauteile.length ? (S.bauteile.every(b => ok(num(b.U)) && ok(num(b.dUWB)) && String(b.quelle || '').trim()) ? 'ok' : 'no') : '';
  const nwFehlt = G.raeume.some((R, i) => raumHatEingaben(S.raeume[i]) && R.fehlt.some(x => x.pfad.startsWith('nw.')));
  st.normwerte = S.raeume.length ? (nwFehlt ? 'no' : 'ok') : '';
  st.raum = S.raeume.length ? (G.raeume.every(R => R.vollstaendig) ? 'ok' : 'no') : '';
  st.tabelle = G.nachweis ? (G.nachweis.erfuellt ? 'ok' : 'no') : (S.raeume.length ? 'no' : '');
  if (S.energie.art || S.energie.anlass) st.energie = energieFehlt().length ? 'no' : 'ok';
  return st;
}
function zeigeTabStatus() {
  const st = tabStatus();
  document.querySelectorAll('#tabs button').forEach(b => {
    let s = b.querySelector('.tab-st');
    if (!s) { s = document.createElement('span'); s.className = 'tab-st'; b.appendChild(s); }
    const w = st[b.dataset.tab] || '';
    s.className = 'tab-st ' + w; s.title = w === 'ok' ? 'fertig' : w === 'no' ? 'es fehlt noch etwas' : '';
  });
  fuelleTabwahl(st);
}
// ── Navigation, Startseite, Fehlliste, Ansicht ───────────────────────────
const TABS = [
  { t: 'start', n: 'Start', g: '' },
  { t: 'projekt', n: 'Projekt', g: 'Eingabe' }, { t: 'normwerte', n: 'Normwerte', g: 'Eingabe' },
  { t: 'bauteile', n: 'Bauteile', g: 'Eingabe' }, { t: 'raum', n: 'Räume', g: 'Eingabe' },
  { t: 'waerme', n: 'Wärmeschutz', g: 'Werkzeuge' }, { t: 'glaser', n: 'Glaser', g: 'Werkzeuge' },
  { t: 'tabelle', n: 'Ergebnis', g: 'Auswertung' }, { t: 'energie', n: 'Energieausweis', g: 'Auswertung' }, { t: 'vorzeige', n: 'Ausdruck', g: 'Auswertung' }
];
// Arbeitsreihenfolge für „weiter“ (die Werkzeuge gehören zu den Bauteilen)
const FOLGE = ['start', 'projekt', 'normwerte', 'bauteile', 'raum', 'tabelle', 'energie', 'vorzeige'];
const tabName = t => (TABS.find(x => x.t === t) || {}).n || t;
// kurze Anleitung oben in jedem Bereich (nur Ansicht „Einsteiger“)
const TAB_HILFE = {
  projekt: 'Titel eintragen, Standort wählen (oder mit „+ neuen Standort anlegen“ direkt erfassen) und das Rechenverfahren festlegen. Die Leistung des Wärmeerzeugers trägst du ein, sobald die Heizlast feststeht.',
  normwerte: 'Alle Normwerte an einem Ort: Standort (θ_e), Raumarten (θ_int, Mindestluftwechsel), Erdreich- und Lüftungswerte. Jeder Wert braucht eine Quelle und den Haken „geprüft“, sonst rechnet die App nicht.',
  bauteile: 'Jedes Bauteil der Hülle mit U-Wert und Wärmebrückenzuschlag ΔU_WB anlegen. Den U-Wert selbst eintragen (mit Quelle) oder im Werkzeug „Wärmeschutz“ aus den Schichten berechnen und übergeben.',
  raum: 'Raum für Raum: Raumart, Maße und alle Flächen (Wand, Fenster, Boden, Decke) mit Bauteil und Nachbarseite. Die Heizlast des Raums erscheint, sobald nichts mehr fehlt.',
  glaser: 'Tauwassernachweis (Glaser) der Bauteile, die aus dem Werkzeug „Wärmeschutz“ kommen – zur Kontrolle.',
  tabelle: 'Raumtabelle und Gebäudeheizlast. Für den Nachweis die Leistung des Wärmeerzeugers im Bereich „Projekt“ eintragen.',
  energie: 'Optional: Energiekennwerte für einen Energieausweis (Lernwert) aus Verbrauch oder Bedarf.',
  vorzeige: 'Den fertigen Ausdruck ansehen, Räume für den Rechenweg auswählen und als PDF drucken.'
};
const ANSICHT = 'fh21.ansicht';   // gemeinsam mit der Wärmeschutz-App
const einsteiger = () => document.body.classList.contains('einsteiger');
function setzeAnsicht(a) {
  try { localStorage.setItem(ANSICHT, a); } catch (e) { /* nur Komfort */ }
  document.body.classList.toggle('einsteiger', a !== 'profi');
  $('ansicht-knopf').textContent = a === 'profi' ? 'Ansicht: Profi' : 'Ansicht: Einsteiger';
  const f = $('ws-rahmen'); if (f && f.contentWindow) f.contentWindow.postMessage({ typ: 'fh21.ansicht', wert: a }, '*');
}
// alle fehlenden Angaben mit Ziel: Bereich, Feld (data-pf) und ggf. Raum
function fehltEintraege() {
  const L = [], da = new Set();
  const add = (tab, text, pf, raum, ort) => {
    const k = tab + '|' + (pf || text) + '|' + (raum || '');
    if (!da.has(k)) { da.add(k); L.push({ tab, text, pf: pf || '', raum: raum || '', ort: ort || '' }); }
  };
  const P = S.projekt;
  if (!S.normwerte.standorte.some(s => s.id === P.standortId)) add('projekt', 'Standort wählen oder anlegen', 'projekt.standortId');
  if (!VERFAHREN[S.optionen.verfahren]) add('projekt', 'Rechenverfahren wählen', 'projekt.verfahren');
  S.bauteile.forEach(b => {
    const n = `Bauteil „${b.name || 'ohne Namen'}“`;
    if (!ok(num(b.U))) add('bauteile', n + ': U-Wert ' + (mehrdeutig(b.U) ? mehrdeutigText(b.U) : 'fehlt'), `bt.${b.id}.U`);
    if (!ok(num(b.dUWB))) add('bauteile', n + ': ΔU_WB ' + (mehrdeutig(b.dUWB) ? mehrdeutigText(b.dUWB) : 'fehlt'), `bt.${b.id}.dUWB`);
    if (!String(b.quelle || '').trim()) add('bauteile', n + ': Quelle des U-Werts fehlt', `bt.${b.id}.quelle`);
  });
  G.raeume.forEach((R, i) => {
    const r = S.raeume[i]; if (!raumHatEingaben(r)) return;
    R.fehlt.forEach(x => {
      if (x.pfad.startsWith('raum.')) add('raum', x.text, x.pfad, r.id, 'Raum ' + raumListenName(r));
      else if (x.pfad.startsWith('nw.')) add('normwerte', x.text, x.pfad);
      else if (x.pfad !== 'projekt.standortId' && x.pfad !== 'projekt.verfahren') add('projekt', x.text, x.pfad);
    });
  });
  if (S.raeume.length && G.fehltWE) add('projekt', 'Leistung des Wärmeerzeugers Φ_WE fehlt (für den Nachweis)', 'projekt.phiWE');
  if (G.nachweis && !G.nachweis.erfuellt) add('projekt', 'Wärmeerzeuger zu klein: Φ_HL,Geb > Φ_WE', 'projekt.phiWE');
  S.bauteile.filter(b => b.nachweis && b.nachweis.glaser).forEach(b => {
    const g = b.nachweis.glaser;
    if (g.muFehlt) add('glaser', `Bauteil „${b.name}“: μ-Wert fehlt (${g.muFehlt.join(', ')})`);
    else if (g.ok === false) add('glaser', `Bauteil „${b.name}“: Tauwasser unzulässig`);
  });
  if (S.energie.art || S.energie.anlass) energieFehlt().forEach(x => add('energie', x.text, x.pfad));
  return L;
}
const fbLink = (x, mitOrt) => `<button type="button" class="fb-link" data-a="geh-zu" data-tab="${x.tab}" data-ziel="${esc(x.pf)}" data-raum="${esc(x.raum)}">${idx(esc(mitOrt && x.ort ? x.ort + ': ' + x.text : x.text))}</button>`;
let fehltAuf = false;
// Kasten oben in jedem Bereich: kurze Anleitung (Einsteiger) und klickbare Liste der fehlenden Angaben
function fehltBoxInhalt(t) {
  const hilfe = TAB_HILFE[t] ? `<p class="fb-hilfe einst"><b>Was mache ich hier?</b> ${idx(esc(TAB_HILFE[t]))}</p>` : '';
  let L = fehltEintraege().filter(x => x.tab === t), andere = '';
  if (t === 'raum') {
    const ids = [...new Set(L.filter(x => x.raum !== S.raumAuswahl).map(x => x.raum))];
    L = L.filter(x => x.raum === S.raumAuswahl);
    if (ids.length) andere = `<div class="fb-andere">Weitere unvollständige Räume: ${ids.slice(0, 12).map(id => `<button type="button" class="fb-link" data-a="geh-zu" data-tab="raum" data-raum="${id}">${esc(raumListenName(S.raeume.find(r => r.id === id)))}</button>`).join(' · ')}${ids.length > 12 ? ` · … (${ids.length - 12} weitere)` : ''}</div>`;
    if (!L.length && !andere) return hilfe;
  } else if (!L.length) return hilfe;
  const zeig = fehltAuf ? L : L.slice(0, 6);
  const kopf = L.length ? `<b>${t === 'raum' ? 'In diesem Raum' : 'Hier'} ${L.length === 1 ? 'fehlt noch 1 Angabe' : `fehlen noch ${L.length} Angaben`}</b> <span class="klein">– antippen springt zum Feld</span>`
    : '<b>Dieser Raum ist vollständig.</b>';
  return `${hilfe}<div class="fehltbox${L.length ? '' : ' fertig'}">${kopf}
    ${L.length ? `<ul>${zeig.map(x => `<li>${fbLink(x, false)}</li>`).join('')}</ul>` : ''}
    ${L.length > 6 ? `<button type="button" class="fb-link" data-a="fb-mehr">${fehltAuf ? 'weniger anzeigen' : `alle ${L.length} anzeigen`}</button>` : ''}${andere}</div>`;
}
function aktualisiereFehltBox() { const b = $('fb'); if (b) b.innerHTML = fehltBoxInhalt(tab); }
// Feld zu einem Fehlt-Eintrag suchen, sichtbar machen und markieren
function springeZuFeld(pf) {
  let el = null, p = pf;
  while (p && !el) {
    el = document.querySelector(`#tab-${tab} [data-pf="${CSS.escape(p)}"]`) || document.querySelector(`#tab-${tab} [data-pf^="${CSS.escape(p)}."]`);
    p = p.split('.').length > 2 ? p.slice(0, p.lastIndexOf('.')) : '';
  }
  if (!el) return;
  const det = el.closest('details'); if (det) det.open = true;
  el.scrollIntoView({ block: 'center' });
  const f = el.matches('input,select,textarea') ? el : el.querySelector('input,select,textarea');
  if (f) f.focus({ preventScroll: true });
  el.classList.add('blinkt'); setTimeout(() => el.classList.remove('blinkt'), 2200);
}
// „zurück / weiter“ am Ende jedes Bereichs
function navFuss(t) {
  const i = FOLGE.indexOf(t);
  const v = i > 0 ? FOLGE[i - 1] : (i < 0 ? 'bauteile' : ''), n = i >= 0 && i < FOLGE.length - 1 ? FOLGE[i + 1] : '';
  const k = (z, txt, cls) => `<button type="button" class="btn ${cls}" data-a="tab" data-tab="${z}">${txt}</button>`;
  return `<div class="nav-fuss no-print">${v ? k(v, '‹ ' + (i < 0 ? 'zurück zu ' : '') + tabName(v), '') : '<span></span>'}${n ? k(n, 'weiter: ' + tabName(n) + ' ›', 'btn-primaer') : ''}</div>`;
}
function fuelleTabwahl(st) {
  const s = $('tabwahl-sel'); if (!s) return;
  const opt = x => `<option value="${x.t}"${x.t === tab ? ' selected' : ''}>${x.n}${st[x.t] === 'ok' ? ' ✓' : st[x.t] === 'no' ? ' – fehlt noch etwas' : ''}</option>`;
  s.innerHTML = ['', 'Eingabe', 'Werkzeuge', 'Auswertung'].map(g => {
    const o = TABS.filter(x => x.g === g).map(opt).join('');
    return g ? `<optgroup label="${g}">${o}</optgroup>` : o;
  }).join('');
}

// ── Start ────────────────────────────────────────────────────────────────
function schritte() {
  const st = tabStatus(), F = fehltEintraege(), P = S.projekt;
  const n = t => F.filter(x => x.tab === t);
  const nv = G.raeume.filter(R => R.vollstaendig).length;
  const projOk = S.normwerte.standorte.some(s => s.id === P.standortId) && VERFAHREN[S.optionen.verfahren];
  return [
    { t: 'projekt', titel: 'Projekt anlegen', text: 'Titel, Standort und Rechenverfahren festlegen.',
      st: projOk ? 'ok' : (P.projekt || P.standortId || S.optionen.verfahren ? 'no' : ''), fehlt: n('projekt').filter(x => x.pf !== 'projekt.phiWE') },
    { t: 'normwerte', titel: 'Normwerte eintragen', text: 'θ_e des Standorts, θ_int und n_min je Raumart, Erdreich- und Lüftungswerte – jeweils mit Quelle und Haken „geprüft“. Geprüft wird, sobald Räume angelegt sind.',
      st: st.normwerte || '', fehlt: n('normwerte') },
    { t: 'bauteile', titel: 'Bauteile anlegen', text: 'Wände, Fenster, Dach und Boden mit U-Wert. Den U-Wert selbst eintragen oder im Werkzeug „Wärmeschutz“ aus den Schichten berechnen.',
      st: st.bauteile || '', fehlt: n('bauteile'), extra: S.bauteile.length ? `${S.bauteile.length} Bauteil(e)` : '' },
    { t: 'raum', titel: 'Räume erfassen', text: 'Je Raum Raumart, Maße und alle Flächen mit Bauteil und Nachbarseite.',
      st: st.raum || '', fehlt: n('raum'), extra: S.raeume.length ? `${nv} von ${S.raeume.length} Räumen vollständig` : '' },
    { t: 'tabelle', titel: 'Ergebnis und Nachweis', text: 'Gebäudeheizlast ansehen und mit der Leistung des Wärmeerzeugers (Bereich „Projekt“) nachweisen.',
      st: st.tabelle || '', fehlt: F.filter(x => x.pf === 'projekt.phiWE'), extra: G.geb && ok(G.geb.phiHL) && nv === S.raeume.length ? `Φ_HL,Geb = ${W(G.geb.phiHL / 1000, 2)} kW` : '' },
    { t: 'energie', titel: 'Energieausweis (optional)', text: 'Energiekennwerte aus Verbrauch oder Bedarf – nur wenn gebraucht.', st: st.energie || '', fehlt: n('energie'), optional: true },
    { t: 'vorzeige', titel: 'Ausdrucken', text: 'Ausdruck mit Rechenweg ansehen und als PDF drucken.', st: '', fehlt: [] }
  ];
}
function rStart() {
  const sch = schritte();
  const naechst = sch.find(s => s.st !== 'ok' && !s.optional && s.t !== 'vorzeige') || sch[sch.length - 1];
  const leer = !S.raeume.length && !S.bauteile.length && !S.normwerte.standorte.length && !S.projekt.projekt;
  const zeile = (s, i) => `<li class="schritt${s === naechst ? ' aktiv' : ''}">
      <span class="sr-nr ${s.st}" title="${s.st === 'ok' ? 'fertig' : s.st === 'no' ? 'es fehlt noch etwas' : 'noch nicht begonnen'}">${s.st === 'ok' ? '✓' : i + 1}</span>
      <div class="sr-text"><b>${esc(s.titel)}</b>${s.extra ? ` <span class="klein">· ${idx(esc(s.extra))}</span>` : ''}<br><span class="klein">${idx(esc(s.text))}</span>
        ${s.fehlt.length ? `<div class="sr-fehlt">${s.fehlt.length === 1 ? 'Es fehlt noch 1 Angabe' : `Es fehlen noch ${s.fehlt.length} Angaben`}: ${s.fehlt.slice(0, 3).map(x => fbLink(x, true)).join(' · ')}${s.fehlt.length > 3 ? ' …' : ''}</div>` : ''}</div>
      <button type="button" class="btn ${s === naechst ? 'btn-primaer' : 'btn-klein'}" data-a="tab" data-tab="${s.t}">${s === naechst ? 'Hier weitermachen' : 'Öffnen'}</button></li>`;
  return `<div class="karte"><h2>Heizlast Schritt für Schritt</h2>
    <p>Die App rechnet die raumweise Norm-Heizlast nach DIN EN 12831-1. Sie enthält <b>keine fertigen Normwerte</b>: Du trägst jeden Wert selbst mit Quelle ein und setzt den Haken „geprüft“. Die Liste führt dich der Reihe nach durch das Projekt; ein Klick auf eine fehlende Angabe springt direkt zum Feld.</p>
    ${leer ? '<p class="hinweis">Zum Kennenlernen erst das Beispielprojekt laden und darin herumklicken – danach mit „Neues leeres Projekt“ selbst anfangen.</p>' : ''}
    <div class="knoepfe">
      <button type="button" class="btn ${leer ? 'btn-primaer' : ''}" data-a="beispiel">Beispielprojekt laden (EFH wbs)</button>
      <button type="button" class="btn" data-a="json-import">Projekt-Datei öffnen</button>
      <button type="button" class="btn" data-a="json-export">Projekt speichern</button>
      <button type="button" class="btn" data-a="neu">Neues leeres Projekt</button>
    </div>
    <div class="ansicht-wahl"><b>Ansicht</b>
      <label class="haken"><input type="radio" name="ansicht" value="einsteiger" ${einsteiger() ? 'checked' : ''}> Einsteiger – kurze Anleitungen, Formeln und Fachdetails ausgeblendet</label>
      <label class="haken"><input type="radio" name="ansicht" value="profi" ${einsteiger() ? '' : 'checked'}> Profi – alles sichtbar</label></div>
  </div>
  <div class="karte"><h2>${S.projekt.projekt ? esc(S.projekt.projekt) : 'Dein Projekt'}</h2>
    <ol class="schritte">${sch.map(zeile).join('')}</ol>
    <p class="hinweis klein">Die Werkzeuge „Wärmeschutz“ und „Glaser“ brauchst du nur, wenn du U-Werte aus Schichten berechnen und nachweisen willst (Schritt 3).</p></div>`;
}
// neuen Standort bzw. neue Raumart direkt dort anlegen, wo er gebraucht wird
function nwDialog(art, raumId) {
  const ST = art === 'standorte';
  const gr = ST ? [['te', 'Norm-Außentemperatur θ_e', '°C'], ['tme', 'Jahresmittel der Außentemperatur θ_m,e', '°C']]
    : [['tint', 'Norm-Innentemperatur θ_int', '°C'], ['nmin', 'Mindestluftwechsel n_min', '1/h']];
  const d = $('dlg');
  d.innerHTML = `<h2>${ST ? 'Neuen Standort anlegen' : 'Neue Raumart anlegen'}</h2>
    <p class="hinweis klein">Werte aus der Norm mit Quelle (Norm, Tabelle, Seite). Den Haken „geprüft“ erst setzen, wenn du den Wert nachgeschlagen hast. Ändern kannst du alles später im Bereich „Normwerte“.</p>
    <label class="feld">${ST ? 'Ort / PLZ' : 'Name der Raumart (z. B. Gruppenraum)'}<input type="text" id="nd-name"></label>
    ${gr.map(([k, t, e]) => `<fieldset class="nd-gr"><legend>${idx(esc(t))} in ${e}</legend>
      <div class="nd-reihe"><label class="feld">Wert<input type="text" inputmode="decimal" id="nd-${k}-w"></label>
      <label class="feld nd-q">Quelle<input type="text" id="nd-${k}-q" placeholder="Norm, Tabelle, Seite"></label>
      <label class="haken"><input type="checkbox" id="nd-${k}-g"> geprüft</label></div></fieldset>`).join('')}
    ${ST ? '' : `<p class="hinweis klein">${idx('n_min brauchen nur die Verfahren DIN EN 12831:2003 und DIN/TS 12831-1:2020.')}</p>`}
    <div class="knoepfe" style="margin-top:12px"><button type="button" class="btn btn-primaer" id="nd-ok">Anlegen und auswählen</button><button type="button" class="btn" id="nd-zu">Abbrechen</button></div>`;
  d.showModal(); $('nd-name').focus();
  $('nd-zu').onclick = () => d.close();
  $('nd-ok').onclick = () => {
    const name = $('nd-name').value.trim();
    if (!name) { $('nd-name').classList.add('fehlt'); $('nd-name').focus(); return; }
    const o = { id: neueId(ST ? 'st' : 'ra'), name };
    gr.forEach(([k]) => { o[k] = { wert: $(`nd-${k}-w`).value.trim(), quelle: $(`nd-${k}-q`).value.trim(), geprueft: $(`nd-${k}-g`).checked }; });
    S.normwerte[art].push(o);
    if (ST) S.projekt.standortId = o.id;
    else { const r = S.raeume.find(x => x.id === raumId); if (r) r.raumartId = o.id; }
    d.close(); speichern(); render(); toast(ST ? `Standort „${name}“ angelegt.` : `Raumart „${name}“ angelegt.`);
  };
}
// Herleitung der Gebäudeheizlast (Verfahren DIN/TS: Formblatt G 2 des wbs-Musterbeispiels)
function gebHinweis() {
  const g = G.geb;
  if (g && g.din03) return `<p class="hinweis klein">Φ<sub>HL,Geb</sub> = Σ Φ<sub>T,e</sub> + Σ Φ<sub>V</sub> + Σ Φ<sub>RH</sub> = ${W(g.phiTe)} + ${W(g.phiV)} + ${W(G.summe.phiRH)} = <b>${W(g.phiHL)} W</b> (DIN EN 12831:2003, Abschn. 9).
    Nicht enthalten: Wärmeströme zwischen beheizten Räumen (${fmtV(g.phiTb, 0)} W). <span class="pruefen" style="display:inline">Abminderung der Infiltration auf Gebäudeebene nicht abgebildet – prüfbedürftig, Ergebnis eher zu hoch.</span> Die Summe der Raumheizlasten (${W(G.summe.phiHL)} W) gilt für die Heizflächen je Raum.</p>`;
  if (!g || !g.ts) return '<p class="hinweis klein">Gebäudeheizlast als Summe der Raumheizlasten ohne Abminderungen (Excel-Ansatz).</p>';
  return `<p class="hinweis klein">Φ<sub>HL,Geb</sub> = Σ Φ<sub>T,e</sub> + f<sub>Geb</sub> · Σ Φ<sub>V,env/min</sub> + Σ Φ<sub>V,su</sub> + Σ Φ<sub>V,tr</sub> + Σ Φ<sub>RH</sub>
    = ${W(g.phiTe)} + ${W(g.fGeb, 2)} · ${W(g.PhiVenv)} + ${W(g.PhiVsu)} + ${fmtV(g.PhiVtr, 0)} + ${W(G.summe.phiRH)} = <b>${W(g.phiHL)} W</b>.
    Nicht enthalten: Wärmeströme zwischen beheizten Räumen (${fmtV(g.phiTb, 0)} W). Die Summe der Raumheizlasten (${W(G.summe.phiHL)} W) gilt für die Heizflächen je Raum.</p>`;
}
// Rechenweg-Tabelle wie Folienwerte F2_Rechenweg
function rwTabelle(R, papier) {
  const c = papier ? 'z' : 'zahl';
  const zr = (a, bz, ei, kw, fa, dt, phi, cls = '') => `<tr class="${cls}"><td>${a}</td><td class="${c}">${bz}</td><td>${ei}</td><td class="${c}">${kw}</td><td class="${c}">${fa}</td><td class="${c}">${dt}</td><td class="${c}">${phi}</td></tr>`;
  let h = '';
  R.zeilen.forEach(z => { h += zr(`${esc(z.label)} <small>(${esc(ANGRENZUNG[z.an])}${z.ukName === 'U_equiv' ? ', U_equiv' : ''})</small>`, W(z.bezug, 2), 'm²', W(z.Uk, 3), W(z.f, 3), W(z.dth, 1), `<span class="${z.gewinn ? 'gewinn' : ''}">${W(z.phi)}</span>`); });
  if (R.innenliegend) h += zr('innenliegend – Nachbarräume mit gleicher Temperatur, keine Transmission', '', '', '', '', '', '0');
  h += zr('<b>Σ Transmission Φ<sub>T</sub></b>', '', '', '', '', '', `<b>${W(R.phiT)}</b>`, papier ? 'zw' : 'summe');
  const w = R.w;
  if (R.verfahren === 'dints2020') {
    h += zr(`Leckage q<sub>V,env</sub> = f<sub>env</sub> · q<sub>env,50</sub> · A<sub>env</sub> (A<sub>env</sub> = ${W(w.Aenv, 2)} m²)`, W(w.qenv, 2), 'm³/h', '', '', '', '');
    h += zr(`Mindestluft q<sub>V,min</sub> − q<sub>V,techn</sub> = ${W(w.Vmin, 1)} − ${W(w.qtechn, 1)}${w.Vmin - w.qtechn <= 0 ? ' – von der Anlage gedeckt' : ''}`, W(w.Vmin - w.qtechn, 1), 'm³/h', '', '', '', '');
    h += zr(`q<sub>V,env/min</sub> = max(…)${w.minMassgebend ? ' – Mindestluft maßgebend' : ''}`, W(w.qenvmin, 2), 'm³/h', W(w.rhocp, 2), '1', W(w.dth, 1), W(R.PhiVenv));
    if (w.Vsu > 0) h += zr('Zuluft V̇<sub>su</sub>' + (w.suModus === 'eta' ? ' (WRG)' : '') + ` mit θ<sub>su</sub> = ${W(w.tsu, 1)} °C`, W(w.Vsu, 0), 'm³/h', W(w.rhocp, 2), '1', W(w.tint - w.tsu, 1), W(R.PhiVsu));
    if (w.Vtr > 0) h += zr(`Überströmluft V̇<sub>tr</sub> mit θ<sub>tr</sub> = ${W(w.ttr, 1)} °C`, W(w.Vtr, 0), 'm³/h', W(w.rhocp, 2), '1', W(w.tint - w.ttr, 1), W(R.PhiVtr));
  } else if (R.verfahren === 'din2003') {
    h += zr('Infiltration V̇<sub>inf</sub>', W(w.Vinf, 2), 'm³/h', '', '1', '', '');
    if (w.Vsu > 0) h += zr('Zuluft V̇<sub>su</sub> · f<sub>V,su</sub>' + (w.suModus === 'eta' ? ' (WRG)' : ''), W(w.Vsu, 0), 'm³/h', '', W(w.fsu, 3), '', '');
    if (w.Vmech > 0) h += zr('Abluftüberschuss V̇<sub>mech,inf</sub>', W(w.Vmech, 1), 'm³/h', '', '1', '', '');
    h += zr('Mindestluftwechsel V̇<sub>min</sub> = n<sub>min</sub> · V<sub>i</sub>', W(w.Vmin, 1), 'm³/h', '', '', '', '');
    h += zr(`thermisch wirksam V̇<sub>therm</sub> = max(…)${w.minMassgebend ? ' – V̇<sub>min</sub> maßgebend' : ''}`, W(w.Vtherm, 1), 'm³/h', W(w.rhocp, 2), '1', W(w.dth, 1), W(R.phiV));
  } else {
    if (w.Vsu > 0) h += zr('Lüftung Zuluft' + (w.suModus === 'eta' ? ' mit WRG' : ''), W(w.Vsu, 0), 'm³/h', W(w.rhocp, 2), W(w.fsu, 3), W(w.dth, 1), W(R.PhiVsu));
    h += zr('Infiltration', W(w.Vinf, 1), 'm³/h', W(w.rhocp, 2), '1', W(w.dth, 1), W(R.PhiVinf));
  }
  h += zr('<b>Σ Lüftung Φ<sub>V</sub></b>', '', '', '', '', '', `<b>${W(R.phiV)}</b>`, papier ? 'zw' : 'summe');
  if (R.rhGesetzt) h += w.rhModus === 'fRH' ? zr('Aufheizzuschlag Φ<sub>RH</sub> = A<sub>R</sub> · f<sub>RH</sub>', W(w.A, 2), 'm²', W(w.fRH, 1), '', '', W(R.phiRH)) : zr('Aufheizzuschlag Φ<sub>RH</sub>', '', '', '', '', '', W(R.phiRH));
  h += zr('<b>Norm-Heizlast Φ<sub>HL</sub></b>', '', '', '', '', '', `<b>${W(R.phiHL)}</b>`, papier ? 'ges' : 'summe');
  return `<div class="tabwrap"><table class="tab"><thead><tr><th>Anteil</th><th class="${c}">Bezugsgröße</th><th>Einheit</th><th class="${c}">Kennwert${papier ? '' : ' ' + info('kennwert')}</th><th class="${c}">Faktor${papier ? '' : ' ' + info('f')}</th><th class="${c}">Δθ in K${papier ? '' : ' ' + info('dtheta')}</th><th class="${c}">Φ in W</th></tr></thead><tbody>${h}</tbody></table></div>
    <p class="hinweis klein" style="margin:2px 0 6px">Kennwert: U<sub>c</sub> / U / U<sub>equiv</sub> in W/(m²·K), ρ·c<sub>p</sub> in Wh/(m³·K), f<sub>RH</sub> in W/m². Φ = Bezugsgröße · Kennwert · Faktor · Δθ.</p>`;
}
// Formel → Werte → Ergebnis
function fwZeilen(R) {
  const w = R.w, Z = [];
  const z = (formel, werte, erg) => Z.push([formel, werte, erg]);
  const gr = t => Z.push([t]);
  gr('Grundwerte');
  z('Δθ = θ_int − θ_e', `= ${fmtV(w.tint, 1)} − ${fmtV(w.te, 1)}`, `= ${W(w.dth, 1)} K`);
  if (ok(w.L)) z('A = L · B', `= ${W(w.L, 3)} · ${W(w.B, 3)}`, `= ${W(w.A, 2)} m²`);
  if (w.teile) z(`A = Σ (± L_i · B_i)  (${w.teile.length} Teilflächen)`, '= ' + w.teile.map((t, i) => `${i ? (t.minus ? '− ' : '+ ') : (t.minus ? '− ' : '')}${W(t.L, 3)} · ${W(t.B, 3)}`).join(' '), `= ${W(w.A, 2)} m²`);
  z('V_i = A · h_i', `= ${W(w.A, 2)} · ${W(w.hi, 2)}`, `= ${W(w.V, 2)} m³`);
  gr('Transmission');
  R.zeilen.forEach((t, i) => {
    const k = i + 1;
    if (t.ukName === 'U_c') z(`U_c,${k} = U + ΔU_WB`, `= ${W(t.U, 3)} + ${W(t.dU, 3)}`, `= ${W(t.Uk, 3)} W/(m²·K)`);
    if (t.masz) z(`A_brutto,${k} = L · H`, `= ${W(t.fL, 2)} · ${W(t.fH, 2)}`, `= ${W(t.Ab, 2)} m²`);
    if (t.Az > 0) z(`A_${k} = A_brutto − A_Öffn.`, `= ${W(t.Ab, 2)} − ${W(t.Az, 2)}`, `= ${W(t.bezug, 2)} m²`);
    if (t.fWerte) z(`f_${k} (${ANGRENZUNG[t.an]}): ${t.fText}`, t.fWerte, `= ${W(t.f, 3)}`);
    z(`Φ_T,${k} = A · ${t.ukName} · f · Δθ  (${t.label})`, `= ${W(t.bezug, 2)} · ${W(t.Uk, 3)} · ${W(t.f, 3)} · ${W(t.dth, 1)}`, `= ${W(t.phi, 1)} W`);
  });
  if (R.innenliegend) z('Φ_T (innenliegend, Nachbarräume gleiche Temperatur)', '= 0', '= 0,0 W');
  else z('Φ_T = Σ Φ_T,k', '= ' + R.zeilen.map(t => fmtV(t.phi, 1)).join(' + '), `= ${W(R.phiT, 1)} W`);
  gr('Lüftung');
  if (w.Vsu > 0 && w.suModus === 'eta') z('θ_su = θ_e + η_WRG · (θ_int − θ_e)', `= ${fmtV(w.te, 1)} + ${W(w.eta, 2)} · ${W(w.dth, 1)}`, `= ${W(w.tsu, 2)} °C`);
  if (R.verfahren === 'dints2020') {
    const ae = R.zeilen.filter(t => t.an === 'aussen' || t.an === 'erdreich');
    z('A_env,i = Σ A_k (außen, Erdreich)', '= ' + ae.map(t => W(t.bezug, 2)).join(' + '), `= ${W(w.Aenv, 2)} m²`);
    z('q_V,env,i = f_env · q_env,50 · A_env,i', `= ${W(w.fenv, 3)} · ${W(w.qenv50, 2)} · ${W(w.Aenv, 2)}`, `= ${W(w.qenv, 2)} m³/h`);
    z('q_V,min,i = n_min · V_i' + (w.nminEigen ? '  (n_min raumweise: ' + w.nminQuelle + ')' : ''), `= ${W(w.nmin, 2)} · ${W(w.V, 2)}`, `= ${W(w.Vmin, 2)} m³/h`);
    z('q_V,techn,i = max(V̇_su ; V̇_ex)', `= max(${W(w.Vsu, 0)} ; ${W(w.Vex, 0)})`, `= ${W(w.qtechn, 1)} m³/h`);
    z('q_V,env/min,i = max(q_V,env,i ; q_V,min,i − q_V,techn,i)', `= max(${W(w.qenv, 2)} ; ${W(w.Vmin, 2)} − ${W(w.qtechn, 1)})`, `= ${W(w.qenvmin, 2)} m³/h`);
    z('Φ_V,env = ρ·c_p · q_V,env/min,i · (θ_int − θ_e)', `= ${W(w.rhocp, 2)} · ${W(w.qenvmin, 2)} · ${W(w.dth, 1)}`, `= ${W(R.PhiVenv, 1)} W`);
    z('Φ_V,su = ρ·c_p · V̇_su · (θ_int − θ_su)', w.Vsu > 0 ? `= ${W(w.rhocp, 2)} · ${W(w.Vsu, 0)} · (${fmtV(w.tint, 1)} − ${fmtV(w.tsu, 2)})` : '= 0 (keine Zuluft)', `= ${W(R.PhiVsu, 1)} W`);
    z('Φ_V,tr = ρ·c_p · V̇_tr · (θ_int − θ_tr)', w.Vtr > 0 ? `= ${W(w.rhocp, 2)} · ${W(w.Vtr, 0)} · (${fmtV(w.tint, 1)} − ${fmtV(w.ttr, 1)})` : '= 0 (keine Überströmluft)', `= ${W(R.PhiVtr, 1)} W`);
    z('Φ_V = Φ_V,env + Φ_V,su + Φ_V,tr', `= ${W(R.PhiVenv, 1)} + ${W(R.PhiVsu, 1)} + ${fmtV(R.PhiVtr, 1)}`, `= ${W(R.phiV, 1)} W`);
  } else z('V̇_inf = 2 · V_i · n_50 · e · ε', `= 2 · ${W(w.V, 2)} · ${W(w.n50, 2)} · ${W(w.e, 3)} · ${W(w.eps, 2)}`, `= ${W(w.Vinf, 2)} m³/h`);
  if (R.verfahren === 'dints2020') { /* oben */ } else if (R.verfahren === 'din2003') {
    if (w.Vsu > 0) z('f_V,su = (θ_int − θ_su) / (θ_int − θ_e)', `= (${fmtV(w.tint, 1)} − ${fmtV(w.tsu, 2)}) / ${W(w.dth, 1)}`, `= ${W(w.fsu, 3)}`);
    z('V̇_mech,inf = V̇_ex − V̇_su  (nur Überschuss)', `= max(${W(w.Vex, 0)} − ${W(w.Vsu, 0)} ; 0)`, `= ${W(w.Vmech, 2)} m³/h`);
    z('V̇_min = n_min · V_i', `= ${W(w.nmin, 2)} · ${W(w.V, 2)}`, `= ${W(w.Vmin, 2)} m³/h`);
    z('V̇_therm = max(V̇_inf + V̇_su · f_V,su + V̇_mech,inf ; V̇_min)', `= max(${W(w.Vinf, 2)} + ${W(w.Vsu, 0)} · ${W(w.fsu, 3)} + ${W(w.Vmech, 2)} ; ${W(w.Vmin, 2)})`, `= ${W(w.Vtherm, 2)} m³/h`);
    z('Φ_V = ρ·c_p · V̇_therm · Δθ', `= ${W(w.rhocp, 2)} · ${W(w.Vtherm, 2)} · ${W(w.dth, 1)}`, `= ${W(R.phiV, 1)} W`);
  } else {
    z('Φ_V = ρ·c_p · [V̇_inf · Δθ + V̇_su · (θ_int − θ_su)]', w.Vsu > 0 ? `= ${W(w.rhocp, 2)} · [${W(w.Vinf, 2)} · ${W(w.dth, 1)} + ${W(w.Vsu, 0)} · (${fmtV(w.tint, 1)} − ${fmtV(w.tsu, 2)})]` : `= ${W(w.rhocp, 2)} · [${W(w.Vinf, 2)} · ${W(w.dth, 1)} + 0]`, `= ${W(R.phiV, 1)} W`);
  }
  if (w.rhModus === 'fRH') { gr('Aufheizzuschlag'); z('Φ_RH = A_R · f_RH', `= ${W(w.A, 2)} · ${W(w.fRH, 1)}`, `= ${W(R.phiRH, 1)} W`); }
  gr('Ergebnis');
  z('Φ_HL = Σ Φ_T + Φ_V + Φ_RH', `= ${W(R.phiT, 1)} + ${W(R.phiV, 1)} + ${R.rhGesetzt ? W(R.phiRH, 1) : '0'}`, `= ${W(R.phiHL, 1)} W = ${W(R.phiHL / 1000, 2)} kW`);
  z('φ = Φ_HL / A', `= ${W(R.phiHL, 1)} / ${W(w.A, 2)}`, `= ${W(R.phiSpez, 1)} W/m²`);
  return Z;
}

// ── 6 Vorzeigeseite ───────────────────────────────────────────────────────
function rVorzeige() {
  const gew = vorzeigeAuswahl();
  const liste = S.raeume.map(r => `<label class="haken"><input type="checkbox" data-a="vz-raum" data-id="${r.id}" ${gew.includes(r.id) ? 'checked' : ''}> ${esc(r.nr)} ${esc(r.name)}</label>`).join('');
  return `<div class="karte vorzeige-steuerung no-print">
      <h2>Ausdruck</h2>
      <div class="knoepfe" style="margin-bottom:10px"><button class="btn btn-primaer" data-a="drucken">Drucken / als PDF speichern</button><button class="btn" data-a="png">Als PNG speichern</button></div>
      <p class="hinweis klein">Druck: A4 hoch, Ränder „Standard“, Kopf- und Fußzeilen des Browsers ausschalten (Seitenzahlen setzt die Seite selbst). Unten siehst du das Blatt so, wie es gedruckt wird.</p>
      <details class="auf"${vzAuf ? ' open' : ''}><summary>Rechenweg (Abschnitt 4) für ${gew.length} von ${S.raeume.length} Räumen – Räume wählen</summary>
        <div class="vz-raeume">${liste || '<span class="klein">Noch keine Räume angelegt.</span>'}</div>
        <div class="knoepfe" style="margin:8px 0 4px"><button class="btn btn-klein" data-a="vz-alle">Alle Räume</button><button class="btn btn-klein" data-a="vz-keine">Keinen Raum</button></div></details></div>
  <div class="blattwrap"><article class="blatt" id="blatt">${blattHtml()}</article></div>`;
}
// Auswahl der Räume für den Rechenweg; alte Projekte mit einem Raum (vorzeigeRaum) werden übernommen
function vorzeigeAuswahl() {
  if (!Array.isArray(S.vorzeigeRaeume)) {
    if (!S.raeume.length) return [];
    S.vorzeigeRaeume = S.raeume.some(r => r.id === S.vorzeigeRaum) ? [S.vorzeigeRaum] : [S.raeume[0].id];
    delete S.vorzeigeRaum;
  }
  const ids = new Set(S.raeume.map(r => r.id));
  S.vorzeigeRaeume = S.vorzeigeRaeume.filter(id => ids.has(id));
  return S.vorzeigeRaeume;
}
function blattHtml() {
  const P = S.projekt, st = S.normwerte.standorte.find(s => s.id === P.standortId);
  const sum = G.summe, N = S.normwerte;
  const gew = vorzeigeAuswahl();
  const stTxt = n => { const [c, t] = nwStatus(n); return `<span class="${c}">${t}</span>`; };
  const v = (x, d) => (ok(x) ? W(x, d) : '–');
  // verwendete Normwerte
  const tsV = S.optionen.verfahren === 'dints2020';
  const genutzt = { ra: new Set(), e: new Set(), eps: new Set() };
  S.raeume.forEach(r => { genutzt.ra.add(r.raumartId); if (!tsV) { genutzt.e.add(r.lueftung.eId); genutzt.eps.add(r.lueftung.epsId); } });
  const erd = S.raeume.some(r => r.flaechen.some(f => f.an === 'erdreich'));
  const rb = [];
  if (st) { rb.push(['Norm-Außentemperatur θ_e', st.te, 1, '°C', st.name]); if (erd) rb.push(['Jahresmittel Außentemperatur θ_m,e', st.tme, 1, '°C', st.name]); }
  N.raumarten.filter(r => genutzt.ra.has(r.id)).forEach(r => { rb.push([`Norm-Innentemperatur θ_int (${r.name})`, r.tint, 1, '°C']); if (S.optionen.verfahren === 'din2003' || tsV) rb.push([`Mindestluftwechsel n_min (${r.name})`, r.nmin, 2, '1/h']); });
  if (erd) { rb.push(['Korrekturfaktor f_g1', N.fg1, 2, '–']); rb.push(['Korrekturfaktor Grundwasser G_w', N.Gw, 2, '–']); }
  rb.push(['Wärmekapazität Luft ρ·c_p', N.rhocp, 2, 'Wh/(m³·K)']);
  if (tsV) { rb.push(['Luftdurchlässigkeit der Hülle q_env,50', N.qenv50, 2, 'm³/(h·m²)']); rb.push(['Faktor Leckage f_env', N.fenv, 3, '–']); rb.push(['Gebäude-Anteil Leckage f_Geb', N.fGeb, 2, '–']); }
  N.e.filter(x => genutzt.e.has(x.id)).forEach(x => rb.push([`Abschirmungskoeffizient e (${x.klasse})`, x.w, 3, '–']));
  N.eps.filter(x => genutzt.eps.has(x.id)).forEach(x => rb.push([`Höhenkorrekturfaktor ε (${x.klasse})`, x.w, 2, '–']));
  const rbHtml = rb.map(([t, n, d, e]) => `<tr><td>${idx(esc(t))}</td><td class="z">${ok(num(n.wert)) ? W(num(n.wert), d) : '–'}</td><td>${e}</td><td>${esc(n.quelle) || '–'}</td><td>${stTxt(n)}</td></tr>`).join('');
  const vf = VERFAHREN[S.optionen.verfahren];
  const varTxt = vf ? `<li><b>${esc(vf.titel)}</b>: ${idx(esc(vf.text))}</li><li>Nicht abgebildet: ${idx(esc(HINWEIS_2017))}</li>` : '<li><span class="no">Kein Rechenverfahren gewählt.</span></li>';
  const raeumeHtml = G.raeume.map((R, i) => { const r = S.raeume[i]; return `<tr><td>${esc(r.nr)}</td><td>${esc(r.name)}</td><td class="z">${v(R.w.A, 2)}</td><td class="z">${v(R.w.V, 1)}</td><td class="z">${v(R.w.tint, 1)}</td><td class="z">${v(R.phiT, 0)}</td><td class="z">${v(R.phiV, 0)}</td><td class="z">${R.vollstaendig && R.rhGesetzt ? v(R.phiRH, 0) : '–'}</td><td class="z"><b>${v(R.phiHL, 0)}</b></td><td class="z">${v(R.phiSpez, 1)}</td><td>${R.vollstaendig ? '<span class="ok">vollst.</span>' : '<span class="no">unvollst.</span>'}</td></tr>`; }).join('');
  const btHtml = S.bauteile.map(b => { const u = num(b.U), d = num(b.dUWB), ak = aufbauKurz(b); return `<tr><td>${esc(b.name)}${ak ? `<div class="aufbau-kurz">${ak}</div>` : ''}</td><td>${esc(b.art)}</td><td class="z">${v(u, 3)}</td><td class="z">${v(d, 3)}</td><td class="z"><b>${v(u + d, 3)}</b></td><td>${esc(b.quelle)}${b.dUWBQuelle ? '; ΔU_WB: ' + esc(b.dUWBQuelle) : ''}</td></tr>`; }).join('');
  const rwH2 = '<h2><span class="nr">4</span>Rechenweg (Formel → Werte → Ergebnis)</h2>';
  // Reihenfolge wie in der Raumtabelle; h2 steht im ersten Block, damit er nicht allein am Seitenende bleibt
  const rwTeile = S.raeume.map((rv, i) => [rv, G.raeume[i]]).filter(([rv]) => gew.includes(rv.id)).map(([rv, RV], k) => {
    const kopf = (k ? '' : rwH2) + `<h3 class="rw-raum">Raum ${esc(rv.nr)} – ${esc(rv.name)}${rv.geschoss ? ', ' + esc(rv.geschoss) : ''}${RV.vollstaendig ? '; Raumart ' + esc(RV.w.raumart) : ''}</h3>`;
    return RV.vollstaendig
      ? `<div class="block">${kopf}${rwTabelle(RV, true).replace(/class="tab"/, '')}</div>
         <table class="fw">${fwZeilen(RV).map(z => z.length === 1 ? `<tr class="gr"><td colspan="3">${esc(z[0])}</td></tr>` : `<tr><td>${idx(esc(z[0]))}</td><td>${idx(esc(z[1]))}</td><td class="erg">${idx(esc(z[2]))}</td></tr>`).join('')}</table>`
      : `<div class="block">${kopf}<div class="warn"><b>Raum ${esc(rv.nr)} ist unvollständig – kein Rechenweg.</b><ul>${RV.fehlt.map(x => `<li>${idx(esc(x.text))}</li>`).join('')}</ul></div></div>`;
  });
  const rw = rwTeile.length ? rwTeile.join('') : rwH2 + '<p>Kein Raum gewählt.</p>';
  const nw = G.nachweis;
  const quellen = [];
  NORMSTAND.forEach(n => quellen.push(`<li>${esc(n.norm)} – <span class="${normBadge(n)[0]}">${normBadge(n)[1]}</span>: ${esc(n.text)}</li>`));
  if (tsV) quellen.push(`<li>Rechenweg DIN/TS 12831-1:2020 (Lüftung, Gebäudeheizlast): ${esc(QUELLE_WBS)}. Rückgerechnet, nicht gegen den Normtext geprüft.</li>`);
  quellen.push(`<li>Rechenweg DIN EN 12831:2003${tsV ? ' (Transmission)' : ''}: ${esc(QUELLE_LAASCH)}</li>`);
  const btQ = S.bauteile.map(b => `<li>${esc(b.name)}: ${esc(b.quelle) || '<span class="no">Quelle fehlt</span>'}</li>`).join('');
  const unvoll = G.raeume.filter(r => !r.vollstaendig).length;
  return `
  <div class="titelblock">
    <div class="kopf"><b>Norm-Heizlast – raumweise</b><span>${vf ? 'Rechenweg: ' + esc(vf.titel) : 'Rechenverfahren nicht gewählt'}</span></div>
    <div class="pos"><small>Position</small><b>${esc(P.position) || '–'}</b></div>
    <div class="felder">
      <div class="breit"><small>Projekt</small>${esc(P.projekt) || '–'}</div><div class="breit"><small>Bauvorhaben</small>${esc(P.bauvorhaben) || '–'}</div>
      <div class="breit"><small>Bearbeiter</small>${esc(P.bearbeiter) || '–'}</div><div><small>Datum</small>${esc(datumDE(P.datum)) || '–'}</div><div><small>Seite</small><span class="seitenzahl">siehe Kopfzeile</span></div>
    </div>
  </div>
  ${unvoll ? `<div class="warn">${unvoll} von ${G.raeume.length} Räumen unvollständig – ohne Ergebnis. Gebäudeheizlast und Nachweis entfallen, bis alle Angaben vorliegen.</div>` : ''}
  <h2><span class="nr">1</span>Kurzbeschreibung, Regelwerk, Randbedingungen</h2>
  ${beschreibungHtml(P.beschreibung)}
  ${S.gebaeude.geschosse.length ? `<div class="block schnitt-block"><p style="margin:4px 0 2px"><b>Gebäudeschnitt (schematisch, ohne Maßstab)</b> – rot: Stelle ohne benanntes Bauteil</p>${schnittSvg(S.gebaeude, S.bauteile)}</div>` : ''}
  <p><b>Regelwerk:</b> geltend DIN EN 12831-1:2017-09 (<span class="${normBadge(NORMSTAND[0])[0]}">${normBadge(NORMSTAND[0])[1]}</span>) mit DIN/TS 12831-1:2020-04 (<span class="${normBadge(NORMSTAND[1])[0]}">${normBadge(NORMSTAND[1])[1]}</span>). Gerechnet wird raumweise nach dem unten genannten Rechenweg. Standort: ${st ? esc(st.name) : '–'}.</p>
  <p><b>Rechenansatz:</b></p><ul>${varTxt}</ul>
  <div class="rb-tab"><table><thead><tr><th>Randbedingung</th><th class="z">Wert</th><th>Einheit</th><th>Quelle</th><th>Status</th></tr></thead><tbody>${rbHtml || '<tr><td colspan="5">–</td></tr>'}</tbody></table></div>
  <h2><span class="nr">2</span>Bauteilkatalog</h2>
  <table><thead><tr><th>Bauteil</th><th>Art</th><th class="z">U</th><th class="z">ΔU<sub>WB</sub></th><th class="z">U<sub>c</sub></th><th>Quelle</th></tr></thead><tbody>${btHtml || '<tr><td colspan="6">–</td></tr>'}</tbody></table>
  <p style="font-size:7.8pt;color:#5b6470">U, ΔU<sub>WB</sub>, U<sub>c</sub> in W/(m²·K); U<sub>c</sub> = U + ΔU<sub>WB</sub>.</p>
  ${bauteilNachweiseHtml()}
  <h2><span class="nr">3</span>Raumtabelle</h2>
  <table><thead><tr><th>Nr.</th><th>Raum</th><th class="z">A in m²</th><th class="z">V in m³</th><th class="z">θ<sub>int</sub> in °C</th><th class="z">Φ<sub>T</sub> in W</th><th class="z">Φ<sub>V</sub> in W</th><th class="z">Φ<sub>RH</sub> in W</th><th class="z">Φ<sub>HL</sub> in W</th><th class="z">φ in W/m²</th><th>Status</th></tr></thead>
  <tbody>${raeumeHtml || '<tr><td colspan="11">–</td></tr>'}
  <tr class="summe"><td></td><td>Summe</td><td class="z">${sum ? W(sum.A, 2) : '–'}</td><td class="z">${sum ? W(sum.V, 1) : '–'}</td><td></td><td class="z">${sum ? W(sum.phiT) : '–'}</td><td class="z">${sum ? W(sum.phiV) : '–'}</td><td class="z">${sum ? W(sum.phiRH) : '–'}</td><td class="z">${sum ? W(sum.phiHL) : '–'}</td><td class="z">${sum ? W(sum.phiSpez, 1) : '–'}</td><td></td></tr>
  <tr class="ges"><td></td><td colspan="7">${G.geb && (G.geb.ts || G.geb.din03) ? 'Norm-Gebäudeheizlast Φ<sub>HL,Geb</sub> (siehe unten)' : 'Gebäudeheizlast Σ Φ<sub>HL</sub> (ohne Abminderungen)'}</td><td class="z" colspan="2">${G.geb ? W(G.geb.phiHL / 1000, 2) + ' kW' : '–'}</td><td></td></tr></tbody></table>
  ${G.geb && (G.geb.ts || G.geb.din03) ? gebHinweis().replace('class="hinweis klein"', 'style="font-size:7.8pt"') : ''}
  ${rw}
  <h2><span class="nr">5</span>Nachweis</h2>
  <div class="block"><table><thead><tr><th>Nachweis</th><th class="z">E<sub>d</sub> in kW</th><th class="z">R<sub>d</sub> in kW</th><th class="z">η = E<sub>d</sub> / R<sub>d</sub></th><th>erfüllt (η ≤ 1,0)</th></tr></thead>
  <tbody><tr><td>Wärmeerzeuger bei θ<sub>e</sub>: ${G.geb && (G.geb.ts || G.geb.din03) ? 'Φ<sub>HL,Geb</sub>' : 'Σ Φ<sub>HL</sub>'} ≤ Φ<sub>WE</sub></td><td class="z">${G.geb ? W(G.geb.phiHL / 1000, 2) : '–'}</td><td class="z">${ok(num(P.phiWE)) ? W(num(P.phiWE), 2) : '–'}</td><td class="z">${nw ? W(nw.eta, 3) : '–'}</td><td>${nw ? (nw.erfuellt ? '<span class="ok">ja</span>' : '<span class="no">nein</span>') : '–'}</td></tr></tbody></table></div>
  ${energieBlattHtml()}
  <h2><span class="nr">${S.energie.art ? 7 : 6}</span>Quellen und geprüfte Normwerte</h2>
  <ul>${quellen.join('')}</ul>
  <p><b>Normwerte:</b> Alle in der Rechnung verwendeten Normwerte stehen mit Quelle und Prüfstatus in Abschnitt 1 (Randbedingungen). Einträge der Normwert-Tabelle, die kein Raum verwendet, werden nicht gedruckt.</p>
  <p><b>Bauteile:</b></p><ul>${btQ || '<li>–</li>'}</ul>
  <p>Excel-Vorlage: TGA_Kita_Wesel_Berechnung, Blatt „Heizlast“ und „Folienwerte“ (F2_Rechenweg) – Rechenweg und Tabellenaufbau.</p>
  <div class="fuss"><span>Lern- und Vorplanungswerkzeug auf Technikerniveau – ersetzt keine TGA-Fachplanung. Nicht enthalten: Rohrnetz, Heizflächenauslegung, Kühllast.</span><span>${esc(P.bearbeiter)}</span></div>`;
}
function druckstil() {
  const P = S.projekt, q = s => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
  const kopf = `${P.projekt || 'Norm-Heizlast'}${P.position ? ' · Pos. ' + P.position : ''}`;
  const font = 'font: 7.5pt Arial, sans-serif; color: #5b6470;';
  $('druckstil').textContent = `@page { size: A4 portrait; margin: 17mm 14mm 15mm 16mm;
    @top-left { content: "${q(kopf)}"; ${font} }
    @top-right { content: "Seite " counter(page) " von " counter(pages); ${font} }
    @bottom-left { content: "Norm-Heizlast · ${q((VERFAHREN[S.optionen.verfahren] || {}).kurz || 'Verfahren nicht gewählt')} · ersetzt keine TGA-Fachplanung"; ${font} }
    @bottom-right { content: "${q(P.bearbeiter)}${P.datum ? ' · ' + q(datumDE(P.datum)) : ''}"; ${font} } }`;
}

// ── Live-Aktualisierung ohne Neuaufbau ────────────────────────────────────
function markiere() {
  const glob = new Set(), raum = new Set();
  // leere, neu angelegte Räume färben keine Projekt- oder Normwertfelder rot
  G.raeume.forEach((R, i) => { if (raumHatEingaben(S.raeume[i])) R.fehlt.forEach(x => { if (!x.pfad.startsWith('raum.')) glob.add(x.pfad); }); });
  // neuer, noch leerer Raum nicht rot färben – erst ab der ersten Eingabe
  if (RE && raumHatEingaben(gewaehlt())) RE.fehlt.forEach(x => (x.pfad.startsWith('raum.') ? raum : glob).add(x.pfad));
  if (G.fehltWE && S.raeume.length) glob.add('projekt.phiWE');
  // Energieausweis: fehlende Felder erst rot, wenn die Gebäudeart gewählt ist
  if (tab === 'energie' && (S.energie.art || S.energie.anlass)) energieFehlt().forEach(x => glob.add(x.pfad));
  document.querySelectorAll('[data-pf]').forEach(el => {
    const pf = el.dataset.pf;
    el.classList.toggle('fehlt', (pf.startsWith('raum.') ? raum : glob).has(pf));
  });
  zahlHinweise();
  if (tab === 'raum') aktualisiereRaum();
}
// Mehrdeutige Zahl („1.267“) in irgendeinem Zahlenfeld: Feld rot und Klartext darunter
function zahlHinweise() {
  document.querySelectorAll('input[inputmode="decimal"][data-b]').forEach(el => {
    const m = mehrdeutig(el.value), nx = el.nextElementSibling, da = nx && nx.classList.contains('zahl-hinweis') ? nx : null;
    el.classList.toggle('mehrdeutig', m);
    if (!m) { if (da) da.remove(); return; }
    const h = da || el.insertAdjacentElement('afterend', Object.assign(document.createElement('span'), { className: 'zahl-hinweis' }));
    h.textContent = mehrdeutigText(el.value);
  });
}
function aktualisiereRaum() {
  const o = k => document.querySelector(`[data-o="${k}"]`);
  const set = (k, h) => { const el = o(k); if (el) el.innerHTML = h; };
  // Raumliste links live nachführen (Name, Φ_HL, Status, Summe)
  S.raeume.forEach((r, i) => {
    const Ri = G.raeume[i];
    set('rn:' + r.id, esc(raumListenName(r)));
    set('rl:' + r.id, Ri.vollstaendig ? W(Ri.phiHL) : '–');
    const p = o('rp:' + r.id); if (p) p.className = 'rl-punkt ' + (Ri.vollstaendig ? 'ok' : 'no');
  });
  set('rl-summe', raumSummeHtml());
  const R = RE;
  if (!R) return;
  set('rkopf', esc(raumListenName(gewaehlt())));
  const opt = document.querySelector(`.rl-auswahl option[value="${S.raumAuswahl}"]`); if (opt) opt.textContent = raumListenName(gewaehlt());
  const w = R.w;
  set('AV', `A = ${W(w.A, 2)} · V<sub>i</sub> = ${W(w.V, 2)}`);
  (w.teile || []).forEach(t => set('tf:' + t.id, (t.minus ? '− ' : '') + W(t.A, 2)));
  R.zeilen.forEach(z => {
    // A brutto aus L × H: Feld sperren und den gerechneten Wert zeigen
    const ab = document.querySelector(`input[data-b="raeume.#${S.raumAuswahl}.flaechen.#${z.flId}.Ab"]`);
    if (ab && ab !== document.activeElement) {
      ab.readOnly = z.masz; ab.title = z.masz ? 'aus Länge × Höhe' : '';
      ab.value = z.masz ? (ok(z.Ab) ? W(z.Ab, 2) : '') : hole(ab.dataset.b);
    }
  });
  R.zeilen.forEach(z => { set('an:' + z.flId, W(z.bezug, 2)); set('phi:' + z.flId, `<span class="${z.gewinn ? 'gewinn' : ''}">${W(z.phi)}</span>`); });
  set('lu', R.verfahren === 'dints2020'
    ? `A<sub>env</sub> = ${W(w.Aenv, 2)} · θ<sub>su</sub> = ${w.Vsu > 0 ? W(w.tsu, 2) : '–'} · q<sub>V,env</sub> = ${W(w.qenv, 2)} · q<sub>V,min</sub> = ${W(w.Vmin, 2)} · q<sub>V,env/min</sub> = ${W(w.qenvmin, 2)}`
    : `θ<sub>su</sub> = ${w.Vsu > 0 ? W(w.tsu, 2) : '–'} · V̇<sub>inf</sub> = ${W(w.Vinf, 2)}${R.verfahren === 'din2003' ? ` · V̇<sub>min</sub> = ${W(w.Vmin, 2)} · V̇<sub>therm</sub> = ${W(w.Vtherm, 2)}` : ''}`);
  set('raumerg', raumErgebnisHtml(R));
  set('raumrw', R.vollstaendig ? rwTabelle(R, false) : '<p class="hinweis klein">Rechenweg erscheint, sobald der Raum vollständig ist.</p>');
}
function nachEingabe(el) {
  traegerAnlegen(el);
  vorschlagAnwenden();
  rechne();
  if (el && el.dataset.r) { render(); return; }
  markiere();
  if (tab === 'bauteile') S.bauteile.forEach(b => { const x = document.querySelector(`[data-o="uc:${b.id}"]`); if (x) x.innerHTML = ucText(b); });
  if (tab === 'normwerte' && el) { const b = el.dataset.b.replace(/\.(wert|quelle|geprueft)$/, ''); const x = document.querySelector(`[data-o="nws:${b}"]`); if (x) x.innerHTML = badge(hole(b)); }
  if (tab === 'energie') aktualisiereEnergie();
  aktualisiereFehltBox();
  if (tab === 'projekt') {
    const x = document.querySelector('[data-o="nachweis"]'); if (x) x.textContent = nachweisText();
    const sk = document.querySelector('[data-o="schnitt"]'); if (sk) sk.innerHTML = schnittSvg(S.gebaeude, S.bauteile);
  }
  $('z-bauteile').textContent = S.bauteile.length; $('z-raeume').textContent = S.raeume.length;
  zeigeTabStatus();
}

// ── Aktionen ──────────────────────────────────────────────────────────────
const AKTION = {
  'vz-raum'(d) { vzAuf = true; const g = vorzeigeAuswahl(); S.vorzeigeRaeume = g.includes(d.id) ? g.filter(x => x !== d.id) : g.concat(d.id); },
  'vz-alle'() { vzAuf = true; S.vorzeigeRaeume = S.raeume.map(r => r.id); },
  'vz-keine'() { vzAuf = true; S.vorzeigeRaeume = []; },
  'bt-neu'() { S.bauteile.push({ id: neueId('bt'), name: '', art: '', U: '', dUWB: '', quelle: '', dUWBQuelle: '', herkunft: 'manuell' }); },
  'bt-weg'(d) {
    const benutzt = S.raeume.filter(r => r.flaechen.some(f => f.bauteilId === d.id));
    const b = S.bauteile.find(x => x.id === d.id);
    if (!confirm(`Bauteil „${b.name || '?'}“ löschen?${benutzt.length ? `\nEs wird in ${benutzt.length} Raum/Räumen verwendet – diese werden unvollständig.` : ''}`)) return false;
    S.bauteile = S.bauteile.filter(x => x.id !== d.id);
  },
  'nw-neu'(d) {
    const L = { standorte: () => ({ id: neueId('st'), name: '', te: leerNW2(), tme: leerNW2() }), raumarten: () => ({ id: neueId('ra'), name: '', tint: leerNW2(), nmin: leerNW2() }),
      e: () => ({ id: neueId('e'), klasse: '', w: leerNW2() }), eps: () => ({ id: neueId('ep'), klasse: '', w: leerNW2() }),
      traeger: () => ({ id: neueId('tr'), name: '', fp: leerNW2() }) };
    S.normwerte[d.art].push(L[d.art]());
  },
  'nw-weg'(d) { if (!confirm('Zeile löschen? Räume, die sie verwenden, werden unvollständig.')) return false; S.normwerte[d.art] = S.normwerte[d.art].filter(x => x.id !== d.id); },
  'fl-neu'() { gewaehlt().flaechen.push(leereFlaeche()); },
  'tf-neu'() { const r = gewaehlt(); (r.teilflaechen || (r.teilflaechen = [])).push(leereTeilflaeche()); },
  'tf-weg'(d) { const r = gewaehlt(); r.teilflaechen = r.teilflaechen.filter(t => t.id !== d.id); },
  'fl-weg'(d) { const r = gewaehlt(); r.flaechen = r.flaechen.filter(f => f.id !== d.id); },
  'raum-waehlen'(d) { S.raumAuswahl = d.id; },
  'raum-neu'() { S.raumAuswahl = neuerRaum(S); if (tab !== 'raum') { speichern(); zeigeTab('raum'); return false; } },
  // aus Tab „Ergebnis“: Raum im Tab „Räume“ öffnen
  'raum-aendern'(d) { S.raumAuswahl = d.id; speichern(); zeigeTab('raum'); return false; },
  'raum-dup'(d) {
    const id = raumDuplizieren(S, d.id || S.raumAuswahl);
    if (id && tab === 'raum') S.raumAuswahl = id;
    toast('Raum dupliziert.');
  },
  'raum-weg'(d) {
    const id = d.id || S.raumAuswahl, r = S.raeume.find(x => x.id === id);
    if (!r || !confirm(`Raum ${r.nr || ''} „${r.name || ''}“ löschen?`)) return false;
    const n = raumLoeschen(S, id);
    if (S.raumAuswahl === id) S.raumAuswahl = n;
  },
  'auf'(d) { offen.has(d.id) ? offen.delete(d.id) : offen.add(d.id); },
  'ws-import'() { wsDialog(); return false; },
  'tab'(d) { zeigeTab(d.tab); return false; },
  'geh-zu'(d) { if (d.raum) S.raumAuswahl = d.raum; speichern(); zeigeTab(d.tab); if (d.ziel) springeZuFeld(d.ziel); return false; },
  'fb-mehr'() { fehltAuf = !fehltAuf; aktualisiereFehltBox(); return false; },
  'nw-dialog'(d) { nwDialog(d.art, d.raum); return false; },
  'beispiel'() {
    if (typeof BEISPIEL_WBS === 'undefined') { toast('Beispielprojekt nicht eingebaut.'); return false; }
    if ((S.raeume.length || S.bauteile.length) && !confirm('Beispielprojekt laden? Dein aktuelles Projekt wird im Browser ersetzt – vorher mit „Projekt speichern“ sichern.')) return false;
    S = ergaenze(JSON.parse(JSON.stringify(BEISPIEL_WBS)));
    toast('Beispiel geladen: EFH-Musterbeispiel wbs (Soll Φ_HL,Geb 5 696 W).');
  },
  'zu-waerme'() { zeigeTab('waerme'); return false; },
  // Gebäudeschnitt
  'gs-oben'() { S.gebaeude.geschosse.unshift({ id: neueId('gs'), name: '', beheizt: true, keller: false }); },
  'gs-unten'() { S.gebaeude.geschosse.push({ id: neueId('gs'), name: '', beheizt: false, keller: true }); },
  'gs-weg'(d) { S.gebaeude.geschosse = S.gebaeude.geschosse.filter(g => g.id !== d.id); },
  'gs-hoch'(d) { const a = S.gebaeude.geschosse, i = a.findIndex(g => g.id === d.id); if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; },
  'gs-runter'(d) { const a = S.gebaeude.geschosse, i = a.findIndex(g => g.id === d.id); if (i >= 0 && i < a.length - 1) [a[i + 1], a[i]] = [a[i], a[i + 1]]; },
  'gs-raeume'() {
    const da = new Set(S.gebaeude.geschosse.map(g => g.name.trim().toLowerCase()));
    [...new Set(S.raeume.map(r => (r.geschoss || '').trim()).filter(Boolean))].forEach(n => {
      if (!da.has(n.toLowerCase())) S.gebaeude.geschosse.push({ id: neueId('gs'), name: n, beheizt: true, keller: /^(kg|ug|keller)/i.test(n) });
    });
  },
  'ws-glaser'(d) { return AKTION['ws-bearbeiten'](d, 'glaser'); },
  'ws-bearbeiten'(d, ziel) {
    const b = S.bauteile.find(x => x.id === d.id);
    if (!b || !b.wsZustand) return false;
    zeigeTab('waerme');
    const f = $('ws-rahmen'), nachricht = { typ: 'fh21.bauteil-laden', name: b.name, zustand: b.wsZustand, ziel: ziel || '' };
    const senden = () => f.contentWindow.postMessage(nachricht, '*');
    if (f.dataset.geladen) senden(); else f.addEventListener('load', senden, { once: true });
    return false;
  },
  'json-import'() { $('datei').value = ''; $('datei').click(); return false; },
  'json-export'() { const n = (S.projekt.projekt || 'projekt').replace(/[^\wäöüÄÖÜß-]+/g, '_'); laden_(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }), `heizlast_${n}.json`); return false; },
  'xlsx'() { exportXlsx(); return false; },
  'neu'() { if (!confirm('Neues leeres Projekt anlegen? Das aktuelle Projekt wird im Browser überschrieben (vorher als JSON speichern).')) return false; S = ergaenze(leeresProjekt()); toast('Neues Projekt angelegt.'); },
  'drucken'() { druckstil(); window.print(); return false; },
  'png'() { png(); return false; }
};
const leerNW2 = () => ({ wert: '', quelle: '', geprueft: false });
function laden_(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// Übernahme aus der Wärmeschutz-App
function uebernimmBauteile(liste, ausRahmen = false) {
  let neu = 0, akt = 0, ungeprueft = 0;
  liste.forEach(x => {
    const b = bauteilAusWaermeschutz(x); if (!b) return;
    if (b.ungeprueft.length) ungeprueft++;
    const alt = S.bauteile.find(y => y.herkunft === 'waermeschutz' && y.name === b.name);
    if (alt) { Object.assign(alt, { U: b.U, quelle: b.quelle, art: b.art, wsId: b.wsId, ungeprueft: b.ungeprueft, schichtenGeprueft: false, schichten: b.schichten, RT: b.RT, dU: b.dU, wsZustand: b.wsZustand, nachweis: b.nachweis }); akt++; }
    else { S.bauteile.push(b); neu++; }
  });
  speichern();
  if (!ausRahmen) render(); else { $('z-bauteile').textContent = S.bauteile.length; }
  const was = neu + akt === 1 ? `„${liste[0].name}“ ${neu ? 'in den Katalog übernommen' : 'im Katalog aktualisiert'}` : `${neu} Bauteil(e) übernommen${akt ? `, ${akt} aktualisiert` : ''}`;
  toast(`${was}. ΔU_WB im Tab „Bauteile“ eintragen${ungeprueft ? ' und Schichtwerte prüfen' : ''}.`);
}
function wsDialog() {
  let liste = [];
  try { liste = JSON.parse(localStorage.getItem(FH21_BAUTEILE_KEY) || '[]'); } catch (e) { liste = []; }
  const d = $('dlg');
  d.innerHTML = `<h2>Aus Wärmeschutz-App übernehmen</h2>
    ${liste.length ? `<p class="hinweis">Gespeichert unter dem Schlüssel „${FH21_BAUTEILE_KEY}“:</p>
      <div style="max-height:50vh;overflow:auto">${liste.map((b, i) => `<label class="haken" style="display:flex"><input type="checkbox" value="${i}" checked> ${esc(b.name)} – U = ${esc(String(b.U).replace('.', ','))} W/(m²·K) <span class="hinweis klein">(${esc(b.art || '')})</span></label>`).join('')}</div>`
      : `<p>Keine Bauteile gefunden. Der gemeinsame Speicher funktioniert nur, wenn beide Apps unter derselben Adresse laufen (z. B. beide auf GitHub Pages).</p><p class="hinweis">Sonst in der Wärmeschutz-App „An Heizlast-App übergeben“ drücken und die heruntergeladene JSON-Datei hier importieren.</p>`}
    <div class="knoepfe" style="margin-top:12px">${liste.length ? '<button class="btn btn-primaer" id="dlg-ok">Übernehmen</button>' : ''}<button class="btn" id="dlg-datei">JSON-Datei wählen</button><button class="btn" id="dlg-zu">Schließen</button></div>`;
  d.showModal();
  $('dlg-zu').onclick = () => d.close();
  $('dlg-datei').onclick = () => { d.close(); AKTION['json-import'](); };
  if ($('dlg-ok')) $('dlg-ok').onclick = () => { const w = [...d.querySelectorAll('input:checked')].map(c => liste[+c.value]); d.close(); uebernimmBauteile(w); };
}
function dateiGelesen(text) {
  let o; try { o = JSON.parse(text); } catch (e) { toast('Datei ist kein gültiges JSON.'); return; }
  const bt = leseBauteilDatei(o);
  if (bt) { uebernimmBauteile(bt); return; }
  if (o && o.format === 'fh21.heizlast') {
    if (!confirm('Projekt laden? Das aktuelle Projekt wird ersetzt.')) return;
    S = ergaenze(o); speichern(); zeigeTab('start'); toast('Projekt geladen.'); return;
  }
  toast('Unbekanntes Format (erwartet: Heizlast-Projekt oder fh21.bauteile).');
}

// ── PNG ───────────────────────────────────────────────────────────────────
function png() {
  const b = $('blatt'); if (!b || typeof html2canvas !== 'function') { toast('PNG-Export nicht verfügbar.'); return; }
  b.classList.add('png-modus');
  html2canvas(b, { scale: 2, backgroundColor: '#ffffff', scrollX: -window.scrollX, scrollY: -window.scrollY }).then(c => {
    b.classList.remove('png-modus');
    c.toBlob(bl => laden_(bl, `heizlast_${(S.projekt.position || 'pos')}_${(S.projekt.projekt || 'projekt').replace(/[^\wäöüÄÖÜß-]+/g, '_')}.png`), 'image/png');
  }).catch(e => { b.classList.remove('png-modus'); toast('PNG-Export fehlgeschlagen: ' + e.message); });
}

// ── XLSX mit Formeln ──────────────────────────────────────────────────────
function exportXlsx() {
  if (typeof XLSX === 'undefined') { toast('xlsx-Export nicht verfügbar.'); return; }
  const wb = XLSX.utils.book_new();
  const N = S.normwerte, st = N.standorte.find(s => s.id === S.projekt.standortId);
  const zelle = (ws, ref, v) => {
    if (v === undefined || v === null || v === '') return;
    if (typeof v === 'object' && v.f) ws[ref] = { t: typeof v.v === 'string' ? 's' : 'n', f: v.f, v: ok(v.v) || typeof v.v === 'string' ? v.v : undefined };
    else if (typeof v === 'number') { if (ok(v)) ws[ref] = { t: 'n', v }; }
    else ws[ref] = { t: 's', v: String(v) };
  };
  const blatt = (rows, cols) => {
    const ws = {}; let maxC = 0;
    rows.forEach((r, i) => r.forEach((v, j) => { zelle(ws, XLSX.utils.encode_cell({ r: i, c: j }), v); maxC = Math.max(maxC, j); }));
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: maxC } });
    ws['!cols'] = cols.map(w => ({ wch: w }));
    return ws;
  };
  const n = v => { const x = num(v); return ok(x) ? x : ''; };
  const kopfz = ['Heizlast – Rechenweg: ' + ((VERFAHREN[S.optionen.verfahren] || {}).titel || 'nicht gewählt') + ' – ' + (S.projekt.projekt || ''), `Bearbeiter: ${S.projekt.bearbeiter} · Datum: ${datumDE(S.projekt.datum)} · Pos. ${S.projekt.position}`];
  // Normwerte
  const nr = [[kopfz[0]], [kopfz[1]], [], ['Größe', 'Zeichen', 'Wert', 'Einheit', 'Quelle', 'geprüft']];
  const NR = {};
  const nwz = (key, t, z, nwv, e) => { nr.push([t, z, n(nwv.wert), e, nwv.quelle, nwv.geprueft ? 'ja' : 'nein']); NR[key] = `Normwerte!$C$${nr.length}`; };
  if (st) { nwz('te', `Norm-Außentemperatur (${st.name})`, 'θ_e', st.te, '°C'); nwz('tme', `Jahresmittel Außentemperatur (${st.name})`, 'θ_m,e', st.tme, '°C'); }
  N.raumarten.forEach(r => { nwz('tint' + r.id, `Norm-Innentemperatur (${r.name})`, 'θ_int', r.tint, '°C'); nwz('nmin' + r.id, `Mindestluftwechsel (${r.name})`, 'n_min', r.nmin, '1/h'); });
  nwz('fg1', 'Korrekturfaktor jährl. Temperaturschwankung', 'f_g1', N.fg1, '–'); nwz('Gw', 'Korrekturfaktor Grundwasser', 'G_w', N.Gw, '–'); nwz('rhocp', 'Wärmekapazität Luft', 'ρ·c_p', N.rhocp, 'Wh/(m³·K)');
  if (S.optionen.verfahren === 'dints2020') { nwz('qenv50', 'Luftdurchlässigkeit der Hülle bei 50 Pa', 'q_env,50', N.qenv50, 'm³/(h·m²)'); nwz('fenv', 'Faktor Leckage-Volumenstrom', 'f_env', N.fenv, '–'); nwz('fGeb', 'Gebäude-Anteil der Leckage', 'f_Geb', N.fGeb, '–'); }
  N.e.forEach(x => nwz('e' + x.id, `Abschirmungskoeffizient (${x.klasse})`, 'e', x.w, '–')); N.eps.forEach(x => nwz('eps' + x.id, `Höhenkorrekturfaktor (${x.klasse})`, 'ε', x.w, '–'));
  // Bauteile
  const br = [[kopfz[0]], [kopfz[1]], [], ['Bauteil', 'Art', 'U in W/(m²·K)', 'ΔU_WB in W/(m²·K)', 'U_c in W/(m²·K)', 'Quelle']];
  const BR = {};
  const BU = {};
  S.bauteile.forEach(b => { const z = br.length + 1; br.push([b.name, b.art, n(b.U), n(b.dUWB), { f: `C${z}+D${z}`, v: num(b.U) + num(b.dUWB) }, b.quelle]); BR[b.id] = `Bauteile!$E$${z}`; BU[b.id] = `Bauteile!$C$${z}`; });
  // Räume und Hüllflächen
  const hr = [[kopfz[0]], [kopfz[1]], [], ['Raum-Nr.', 'Bauteil', 'Ausrichtung', 'angrenzend an', 'A brutto in m²', 'Abzug in m²', 'A netto in m²', 'U_k (U_c / U / U_equiv) in W/(m²·K)', 'θ_u / θ_j in °C bzw. b_u', 'f in –', 'Δθ in K', 'Φ_T in W']];
  const rr = [[kopfz[0]], [kopfz[1]], [], ['Nr.', 'Raum', 'Geschoss', 'Raumart', 'L in m', 'B in m', 'A in m²', 'h_i in m', 'V in m³', 'θ_int in °C', 'Δθ in K', 'Φ_T in W', 'V̇_su in m³/h', 'η_WRG', 'θ_su in °C', 'n_50 in 1/h', 'e', 'ε', 'V̇_inf in m³/h', 'V̇_min in m³/h', 'V̇_therm bzw. V̇_inf in m³/h', 'Φ_V in W', 'Φ_RH in W', 'Φ_HL in W', 'φ in W/m²', 'Status', 'V̇_ex in m³/h', 'f_RH in W/m²']];
  const tsX = S.optionen.verfahren === 'dints2020';
  if (tsX) {
    // Lüftungsspalten P–V beim Verfahren DIN/TS anders belegt, dazu AC–AH
    const k = rr[3];
    k.splice(15, 7, 'A_env (außen + Erdreich) in m²', 'q_V,env = f_env · q_env,50 · A_env in m³/h', 'q_V,techn = max(V̇_su ; V̇_ex) in m³/h', 'q_V,min = n_min · V in m³/h',
      'q_V,min − q_V,techn in m³/h', 'q_V,env/min = max(q_V,env ; q_V,min − q_V,techn) in m³/h', 'Φ_V = Φ_V,env + Φ_V,su + Φ_V,tr in W');
    k.push('V̇_tr in m³/h', 'θ_tr in °C', 'Φ_V,env = ρc_p · q_V,env/min · Δθ in W', 'Φ_V,su = ρc_p · V̇_su · (θ_int − θ_su) in W', 'Φ_V,tr = ρc_p · V̇_tr · (θ_int − θ_tr) in W', 'Φ_T,e (ohne beheizte Nachbarräume) in W');
  }
  const R0 = rr.length + 1;
  G.raeume.forEach((R, i) => {
    const r = S.raeume[i], z = R0 + i, v = R.vollstaendig, w = R.w;
    const h0 = hr.length + 1;
    r.flaechen.forEach((f, k) => {
      const h = hr.length + 1, zr = R.zeilen[k] || {};
      const fF = !v ? '' : f.an === 'aussen' ? 1 : f.an === 'unbeheiztBu' ? { f: `I${h}`, v: zr.f }
        : f.an === 'erdreich' ? { f: `${NR.fg1}*((Räume!J${z}-${NR.tme})/(Räume!J${z}-${NR.te}))*${NR.Gw}`, v: zr.f } : { f: `(Räume!J${z}-I${h})/(Räume!J${z}-${NR.te})`, v: zr.f };
      const uk = !v ? '' : zr.ukName === 'U_equiv' ? n(f.Uequiv) : zr.ukName === 'U' ? { f: BU[f.bauteilId], v: zr.Uk } : { f: BR[f.bauteilId], v: zr.Uk };
      hr.push([r.nr, (S.bauteile.find(b => b.id === f.bauteilId) || {}).name || '', f.ausrichtung, ANGRENZUNG[f.an] || '',
        zr.masz ? (ok(zr.Ab) ? { f: `${zr.fL}*${zr.fH}`, v: zr.Ab } : '') : n(f.Ab), n(f.Az), { f: `E${h}-F${h}`, v: zr.bezug }, uk,
        ['unbeheizt', 'beheizt', 'unbeheiztBu'].includes(f.an) ? n(f.thetaX) : '', fF, v ? { f: `Räume!K${z}`, v: w.dth } : '', v ? { f: `G${h}*H${h}*J${h}*K${h}`, v: zr.phi } : '']);
    });
    const h1 = hr.length;
    const eta = r.lueftung.suModus === 'eta';
    const ra = r.raumartId, din = R.verfahren === 'din2003', ts = R.verfahren === 'dints2020', rhm = w.rhModus;
    const vth = w.Vsu > 0 ? `S${z}+M${z}*(J${z}-O${z})/K${z}+MAX(AA${z}-M${z},0)` : `S${z}+MAX(AA${z}-M${z},0)`;
    rr.push([r.nr, r.name, r.geschoss, w.raumart,
      r.amodus === 'LB' ? n(r.L) : '', r.amodus === 'LB' ? n(r.B) : '',
      r.amodus === 'A' ? n(r.A) : r.amodus === 'TF' ? (w.teile && w.teile.length && w.teile.every(t => ok(t.A)) ? { f: w.teile.map((t, i) => `${t.minus ? '-' : (i ? '+' : '')}${t.L}*${t.B}`).join(''), v: w.A } : '') : { f: `E${z}*F${z}`, v: w.A },
      n(r.hi), { f: `G${z}*H${z}`, v: w.V },
      v ? { f: NR['tint' + ra], v: w.tint } : '', v ? { f: `J${z}-${NR.te}`, v: w.dth } : '',
      v ? { f: h1 >= h0 ? `SUM(Hüllflächen!L${h0}:L${h1})` : '0', v: R.phiT } : '',
      n(r.lueftung.Vsu), eta ? n(r.lueftung.eta) : '',
      v ? (w.Vsu > 0 ? (eta ? { f: `${NR.te}+N${z}*(J${z}-${NR.te})`, v: w.tsu } : n(r.lueftung.thetaSu)) : '') : '',
      ...(ts
        // DIN/TS: P A_env, Q q_V,env, R q_V,techn, S q_V,min, T S−R, U q_V,env/min, V Φ_V (= AE + AF + AG)
        ? (() => {
          const hb = (krit) => h1 >= h0 ? `SUMIF(Hüllflächen!D${h0}:D${h1},"${krit}",Hüllflächen!G${h0}:G${h1})` : '0';
          const nminF = w.nminEigen ? `${n(r.lueftung.nminRaum)}*I${z}` : `${NR['nmin' + ra]}*I${z}`;
          return v ? [{ f: `${hb(ANGRENZUNG.aussen)}+${hb(ANGRENZUNG.erdreich)}`, v: w.Aenv }, { f: `${NR.fenv}*${NR.qenv50}*P${z}`, v: w.qenv },
            { f: `MAX(M${z},AA${z})`, v: w.qtechn }, { f: nminF, v: w.Vmin }, { f: `S${z}-R${z}`, v: w.Vmin - w.qtechn },
            { f: `MAX(Q${z},T${z})`, v: w.qenvmin }, { f: `AE${z}+AF${z}+AG${z}`, v: R.phiV }] : ['', '', '', '', '', '', ''];
        })()
        : [n(r.lueftung.n50), v ? { f: NR['e' + r.lueftung.eId], v: w.e } : '', v ? { f: NR['eps' + r.lueftung.epsId], v: w.eps } : '',
      v ? { f: `2*I${z}*P${z}*Q${z}*R${z}`, v: w.Vinf } : '',
      v && din ? { f: `${NR['nmin' + ra]}*I${z}`, v: w.Vmin } : '',
      v ? (din ? { f: `MAX(${vth},T${z})`, v: w.Vtherm } : { f: `S${z}`, v: w.Vinf }) : '',
      v ? { f: din ? `${NR.rhocp}*U${z}*K${z}` : w.Vsu > 0 ? `${NR.rhocp}*(U${z}*K${z}+M${z}*(J${z}-O${z}))` : `${NR.rhocp}*U${z}*K${z}`, v: R.phiV } : '']),
      v ? (rhm === 'fRH' ? { f: `G${z}*AB${z}`, v: R.phiRH } : rhm === 'direkt' ? n(r.phiRH) : 0) : '',
      v ? { f: `L${z}+V${z}+W${z}`, v: R.phiHL } : '', v ? { f: `X${z}/G${z}`, v: R.phiSpez } : '', v ? 'vollständig' : 'unvollständig',
      n(r.lueftung.Vex), rhm === 'fRH' ? n(r.fRH) : '',
      ...(ts ? [n(r.lueftung.Vtr), w.Vtr > 0 ? n(r.lueftung.thetaTr) : '',
        v ? { f: `${NR.rhocp}*U${z}*K${z}`, v: R.PhiVenv } : '',
        v ? { f: w.Vsu > 0 ? `${NR.rhocp}*M${z}*(J${z}-O${z})` : `${NR.rhocp}*M${z}`, v: R.PhiVsu } : '',
        v ? { f: w.Vtr > 0 ? `${NR.rhocp}*AC${z}*(J${z}-AD${z})` : `${NR.rhocp}*AC${z}`, v: R.PhiVtr } : '',
        v ? { f: h1 >= h0 ? `L${z}-SUMIF(Hüllflächen!D${h0}:D${h1},"${ANGRENZUNG.beheizt}",Hüllflächen!L${h0}:L${h1})` : '0', v: R.phiTe } : ''] : [])]);
  });
  const zs = rr.length + 1, ze = zs - 1, s = G.summe;
  if (S.raeume.length) {
    rr.push(['', 'Summe', '', '', '', '', { f: `SUM(G${R0}:G${ze})`, v: s ? s.A : undefined }, '', { f: `SUM(I${R0}:I${ze})`, v: s ? s.V : undefined }, '', '',
      s ? { f: `SUM(L${R0}:L${ze})`, v: s.phiT } : '', '', '', '', '', '', '', '', '', '', s ? { f: `SUM(V${R0}:V${ze})`, v: s.phiV } : '', s ? { f: `SUM(W${R0}:W${ze})`, v: s.phiRH } : '',
      s ? { f: `SUM(X${R0}:X${ze})`, v: s.phiHL } : '', s ? { f: `X${zs}/G${zs}`, v: s.phiSpez } : '', s ? '' : 'Räume unvollständig – keine Summe',
      ...(tsX && G.geb ? ['', '', '', '', { f: `SUM(AE${R0}:AE${ze})`, v: G.geb.PhiVenv }, { f: `SUM(AF${R0}:AF${ze})`, v: G.geb.PhiVsu },
        { f: `SUM(AG${R0}:AG${ze})`, v: G.geb.PhiVtr }, { f: `SUM(AH${R0}:AH${ze})`, v: G.geb.phiTe }] : [])]);
    rr.push([]);
    if (G.geb && G.geb.ts) rr.push(['', 'Norm-Gebäudeheizlast Φ_HL,Geb in kW = (Σ Φ_T,e + f_Geb · Σ Φ_V,env/min + Σ Φ_V,su + Σ Φ_V,tr + Σ Φ_RH) / 1000', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
      { f: `(AH${zs}+${NR.fGeb}*AE${zs}+AF${zs}+AG${zs}+W${zs})/1000`, v: G.geb.phiHL / 1000 }]);
    else if (G.geb && G.geb.din03) rr.push(['', 'Gebäudeheizlast Φ_HL,Geb in kW = (Σ Φ_HL − Σ Φ_T zu beheizten Räumen) / 1000 (DIN EN 12831:2003 Abschn. 9; Abminderung Infiltration nicht abgebildet – prüfbedürftig)', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
      { f: `(X${zs}-SUMIF(Hüllflächen!D5:D${Math.max(hr.length, 5)},"${ANGRENZUNG.beheizt}",Hüllflächen!L5:L${Math.max(hr.length, 5)}))/1000`, v: G.geb.phiHL / 1000 }]);
    else rr.push(['', 'Gebäudeheizlast Σ Φ_HL in kW', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', s ? { f: `X${zs}/1000`, v: s.phiHL / 1000 } : '']);
    const zw = rr.length + 1;
    rr.push(['', 'Leistung Wärmeerzeuger Φ_WE in kW', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', n(S.projekt.phiWE)]);
    rr.push(['', tsX || (G.geb && G.geb.din03) ? 'Nachweis η = Φ_HL,Geb / Φ_WE ≤ 1,0' : 'Nachweis η = Σ Φ_HL / Φ_WE ≤ 1,0', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', s && G.nachweis ? { f: `X${zw - 1}/X${zw}`, v: G.nachweis.eta } : '',
      s && G.nachweis ? { f: `IF(X${zw + 1}<=1,"ja","nein")`, v: G.nachweis.erfuellt ? 'ja' : 'nein' } : '']);
  }
  XLSX.utils.book_append_sheet(wb, blatt(rr, [8, 24, 9, 16, 8, 8, 9, 8, 9, 9, 8, 10, 10, 7, 9, 8, 7, 7, 10, 10, 12, 10, 9, 10, 9, 14, 10, 10].concat(tsX ? [10, 9, 12, 12, 12, 12] : [])), 'Räume');
  XLSX.utils.book_append_sheet(wb, blatt(hr, [9, 24, 11, 22, 11, 10, 11, 16, 14, 9, 9, 11]), 'Hüllflächen');
  XLSX.utils.book_append_sheet(wb, blatt(br, [26, 16, 13, 15, 14, 50]), 'Bauteile');
  XLSX.utils.book_append_sheet(wb, blatt(nr, [44, 9, 10, 11, 50, 8]), 'Normwerte');
  wb.Workbook = { CalcPr: { fullCalcOnLoad: true } };
  XLSX.writeFile(wb, `heizlast_${(S.projekt.projekt || 'projekt').replace(/[^\wäöüÄÖÜß-]+/g, '_')}.xlsx`);
}

// ── Start ─────────────────────────────────────────────────────────────────
function start() {
  S = laden();
  let a0 = 'einsteiger'; try { a0 = localStorage.getItem(ANSICHT) || localStorage.getItem('fh21.heizlast.ansicht') || a0; } catch (e) { /* Standard */ }
  setzeAnsicht(a0);
  $('ansicht-knopf').addEventListener('click', () => { setzeAnsicht(einsteiger() ? 'profi' : 'einsteiger'); render(); });
  $('tabwahl-sel').addEventListener('change', e => zeigeTab(e.target.value));
  // passt die Tab-Leiste nicht in die Breite, stattdessen Auswahlliste mit ‹ › zeigen
  const tabBreite = () => { document.body.classList.remove('tabs-eng'); const n = $('tabs'); if (n.scrollWidth > n.clientWidth + 2) document.body.classList.add('tabs-eng'); };
  window.addEventListener('resize', tabBreite);
  document.querySelectorAll('.tw-pfeil').forEach(b => b.addEventListener('click', () => { const z = TABS[TABS.findIndex(x => x.t === tab) + Number(b.dataset.schritt)]; if (z) zeigeTab(z.t); }));
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) zeigeTab(b.dataset.tab); });
  const main = document.querySelector('main');
  const eingabe = e => {
    const el = e.target; if (!el.dataset || !el.dataset.b) return;
    if (el.type === 'radio' && !el.checked) return;
    // Wechsel der Angrenzung: θ_u/θ_j bzw. b_u gehören nicht zusammen → Wertfeld leeren
    if (/\.an$/.test(el.dataset.b) && hole(el.dataset.b) !== el.value) { setze(el.dataset.b.replace(/\.an$/, '.thetaX'), ''); setze(el.dataset.b.replace(/\.an$/, '.buQuelle'), ''); }
    setze(el.dataset.b, el.type === 'checkbox' ? el.checked : el.value);
    speichern();
    if (e.type === 'input' && el.dataset.r) return; // Neuaufbau erst bei change
    nachEingabe(el);
  };
  main.addEventListener('input', eingabe);
  main.addEventListener('change', e => { if (e.target.name === 'ansicht') { setzeAnsicht(e.target.value); render(); return; } if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox' || e.target.type === 'radio' || e.target.type === 'date' || (e.target.type === 'text' && e.target.dataset.r)) eingabe(e); });
  main.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const r = AKTION[b.dataset.a](b.dataset);
    if (r !== false) { speichern(); render(); }
  });
  document.addEventListener('click', e => {
    const i = e.target.closest('[data-info]');
    if (i) { e.preventDefault(); e.stopPropagation(); zeigeInfo(i); return; }
    if (e.target.closest('.info-zu') || !e.target.closest('#infobox')) schliesseInfo();
  }, true);
  document.addEventListener('keydown', e => {
    const i = e.target.closest && e.target.closest('[data-info]');
    if (i && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); zeigeInfo(i); }
    if (e.key === 'Escape') schliesseInfo();
  });
  window.addEventListener('scroll', schliesseInfo, { passive: true });
  window.addEventListener('resize', schliesseInfo);
  $('datei').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => dateiGelesen(rd.result); rd.readAsText(f); });
  window.addEventListener('beforeprint', () => { if (tab !== 'vorzeige') zeigeTab('vorzeige'); druckstil(); });
  const h = location.hash.slice(1);
  zeigeTab(TABS.some(x => x.t === h) ? h : 'start');
  tabBreite();
}
document.addEventListener('DOMContentLoaded', start);
