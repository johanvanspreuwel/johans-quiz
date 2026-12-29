/* Raad de Stad: satellietbeeld dat in vijf stappen uitzoomt. Spelregels (StadSpel) en kaart. */
(function (root) {
  "use strict";
  const Q = root.Quiz || require("./motor.js"), STEDEN_RIJ = root.STEDEN || require("./steden.js"), { Basis, norm, schud } = Q;
  const ZOOMS = [17, 14, 11, 9, 6], PUNTEN = [100, 80, 60, 40, 20], POGINGEN = 6, ONTHUL_S = 20, EERSTE = 10;
  const NABIJ_POT = 30, NABIJ_MAX = 20;      // de twee die er het dichtst bij zitten delen deze punten naar afstand
  const STEDEN = STEDEN_RIJ.map(([naam, ook, land, deel, lat, lon, feit]) => ({ naam, land, deel, lat, lon, feit, sleutels: new Set([naam, ...ook].map(norm)) }));
  const OP = new Map(); for (const c of STEDEN) for (const k of c.sleutels) if (!OP.has(k)) OP.set(k, c);
  const rad = x => x * Math.PI / 180;
  function km(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 12742 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function koers(a, b) {
    const p1 = rad(a.lat), p2 = rad(b.lat), dl = rad(b.lon - a.lon);
    return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * 180 / Math.PI + 360) % 360;
  }
  /** Punten voor wie er het dichtst bij zaten: omgekeerd evenredig met de afstand. [km, ...] -> [punten, ...] */
  function nabij(kms) {
    const w = kms.slice(0, 2).map(x => 1 / Math.max(1, x)), som = w.reduce((a, b) => a + b, 0);
    return w.map(x => Math.min(NABIJ_MAX, Math.max(1, Math.round(NABIJ_POT * x / som))));
  }

  class StadSpel extends Basis {
    get soort() { return "stad"; }
    leeg() { super.leeg(); this.ronde = 0; this.rijtje = []; this.stad = null; this.stapS = 20; this.t0 = 0; }
    start(aantal, stapS, gebied, gespeeld) {
      for (const p of [...this.spelers.values()]) if (!p.online) this.spelers.delete(p.id);
      this.leeg(); this.potje++; this.stapS = stapS;
      const pool = STEDEN.filter(c => gebied === "europa" ? c.deel === "Europa" : gebied === "nederland" ? c.land === "Nederland"
        : gebied === "buren" ? ["Nederland", "België", "Duitsland", "Luxemburg", "Frankrijk"].includes(c.land) : true);
      const oud = new Map((gespeeld || []).map((n, i) => [n, i]));
      const rij = l => schud(l.filter(c => !oud.has(c.naam)), this.rnd).concat(l.filter(c => oud.has(c.naam)).sort((a, b) => oud.get(a.naam) - oud.get(b.naam)));
      if (gebied === "wereld") {                           // elk werelddeel even vaak
        const d = {}; for (const c of pool) (d[c.deel.split(" / ")[0]] ||= []).push(c);
        for (const k in d) d[k] = rij(d[k]);
        while (this.rijtje.length < aantal && Object.values(d).some(x => x.length))
          for (const k of schud(Object.keys(d).filter(k => d[k].length), this.rnd)) if (this.rijtje.length < aantal) this.rijtje.push(d[k].shift());
      } else this.rijtje = rij(pool).slice(0, aantal);
      for (const p of this.spelers.values()) p.score = 0;
      this.nieuw();
    }
    nieuw() {
      this.stad = this.rijtje[this.ronde++]; this.fase = "ronde"; this.t0 = this.nu();
      for (const p of this.spelers.values()) this.klaar(p);
    }
    klaar(p) { Object.assign(p, { gokken: [], goed: false, punten: 0, best: null, fout: "", stadvan: this.potje + ":" + this.ronde }); return p; }
    van(id) { const p = this.spelers.get(id); return p && (p.stadvan === this.potje + ":" + this.ronde ? p : this.klaar(p)); }   // later meegedaan
    stap() { return Math.min(ZOOMS.length - 1, Math.floor((this.nu() - this.t0) / this.stapS)); }
    zoekEigen(tekst) { const c = OP.get(norm(tekst)); return c ? { naam: c.naam, lat: c.lat, lon: c.lon, stad: c } : null; }
    /** plaats = { naam, lat, lon, stad? } of null als de plaats niet gevonden is. */
    raad(id, plaats, tekst) {
      const p = this.van(id); if (!p || this.fase !== "ronde" || p.goed || p.gokken.length >= POGINGEN) return false;
      p.fout = "";
      if (!plaats) { p.fout = `“${String(tekst).slice(0, 40)}” ken ik niet. Probeer een andere schrijfwijze.`; return true; }
      if (p.gokken.some(g => norm(g.n) === norm(plaats.naam))) { p.fout = "Die had je al geprobeerd."; return true; }
      const c = this.stad, af = plaats.stad === c ? 0 : km(plaats, c), goed = plaats.stad === c || af < 3;
      p.gokken.push({ n: goed ? c.naam : plaats.naam, km: goed ? 0 : Math.round(af), gr: goed ? 0 : Math.round(koers(plaats, c)), lat: plaats.lat, lon: plaats.lon, goed });
      if (goed) {
        p.punten = PUNTEN[this.stap()] + ([...this.spelers.values()].some(q => q !== p && q.goed) ? 0 : EERSTE);
        p.goed = true; p.score += p.punten;
      } else p.best = Math.min(p.best ?? 1e9, af);
      return true;
    }
    onthul() {
      const mis = [...this.spelers.values()].filter(p => { this.van(p.id); return !p.goed && p.best !== null; }).sort((a, b) => a.best - b.best).slice(0, 2);
      nabij(mis.map(p => p.best)).forEach((n, i) => { mis[i].punten = n; mis[i].score += n; });
      this.fase = "onthul"; this.t0 = this.nu();
    }
    verder() {
      if (this.fase === "ronde") this.onthul();
      else if (this.fase === "onthul") this.ronde >= this.rijtje.length ? this.einde() : this.nieuw();
    }
    einde() { this.fase = "einde"; }
    tick() {
      const el = this.nu() - this.t0;
      if (this.fase === "ronde") {
        const a = this.actief().map(p => this.van(p.id)), st = this.stap();
        if (el >= this.stapS * ZOOMS.length || (a.length && a.every(p => p.goed || p.gokken.length >= POGINGEN))) { this.onthul(); return true; }
        if (st !== this.vorigeStap) { this.vorigeStap = st; return true; }
      } else if (this.fase === "onthul" && el >= ONTHUL_S) { this.verder(); return true; }
      return false;
    }
    beeldIk(id) {
      const p = this.van(id);
      return { naam: p.naam, score: p.score, plek: this.stand().indexOf(p) + 1, goed: !!p.goed, punten: p.punten, gokken: p.gokken, fout: p.fout, over: POGINGEN - p.gokken.length };
    }
    beeld(id) {
      const f = this.fase, c = this.stad, st = this.stap(), ik = this.spelers.get(id);
      const v = { soort: "stad", fase: f, potje: this.potje, ronde: this.ronde, rondes: this.rijtje.length, melding: this.melding, aantal: this.actief().length,
        stand: this.stand().map(p => { const s = f === "ronde" || f === "onthul" ? this.van(p.id) : p; return { n: p.naam, s: p.score, p: f === "onthul" ? s.punten : 0, g: !!s.goed, k: s.gokken ? s.gokken.length : 0, aan: p.online, ik: p === ik }; }) };
      if (ik) v.ik = this.beeldIk(id);
      if (f === "ronde") Object.assign(v, { stap: st, stappen: ZOOMS.length, zoom: ZOOMS[st], nu: PUNTEN[st], stapS: this.stapS, rest: Math.max(0, (st + 1) * this.stapS - (this.nu() - this.t0)), doel: [c.lat, c.lon], hint: st >= 3 ? c.deel : "" });
      if (f === "onthul") Object.assign(v, { rest: Math.max(0, ONTHUL_S - (this.nu() - this.t0)), doel: [c.lat, c.lon], stad: { n: c.naam, land: c.land, deel: c.deel, feit: c.feit },
        gokken: [...this.spelers.values()].filter(p => p.gokken && p.gokken.length).map(p => { const g = p.gokken.reduce((a, b) => b.km < a.km ? b : a); return { p: p.naam, n: g.n, lat: g.lat, lon: g.lon, km: g.km, goed: g.goed, pt: p.punten }; }) });
      return v;
    }
  }

  // ---------------------------------------------------------------- kaart: losse satelliettegels, geen bibliotheek nodig
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/", BEELD = ESRI + "World_Imagery/MapServer/tile/", NAMEN = ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/";
  function wereld(lat, lon, z) {
    const s = 256 * 2 ** z, k = Math.sin(rad(Math.max(-85, Math.min(85, lat))));
    return [(lon + 180) / 360 * s, (0.5 - Math.log((1 + k) / (1 - k)) / (4 * Math.PI)) * s];
  }
  /** Tekent op el; punten = [{lat, lon, tekst, doel}]. Met punten wordt de zoom zo gekozen dat alles past. */
  function kaart(el, lat, lon, zoom, punten) {
    const w = el.clientWidth, h = el.clientHeight; let cx, cy;
    const pt = (punten || []).map(p => ({ ...p, lon: p.lon - lon > 180 ? p.lon - 360 : p.lon - lon < -180 ? p.lon + 360 : p.lon }));
    if (pt.length) {
      for (zoom = 9; ; zoom--) {
        const xy = pt.map(p => wereld(p.lat, p.lon, zoom)), xs = xy.map(a => a[0]), ys = xy.map(a => a[1]);
        const b = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        cx = (b[0] + b[1]) / 2; cy = (b[2] + b[3]) / 2;
        if (zoom <= 1 || (b[1] - b[0] < w * .72 && b[3] - b[2] < h * .66)) break;
      }
    } else [cx, cy] = wereld(lat, lon, zoom);
    const n = 2 ** zoom, x0 = cx - w / 2, y0 = cy - h / 2, frag = document.createDocumentFragment();
    for (const laag of pt.length ? [BEELD, NAMEN] : [BEELD])
      for (let ty = Math.floor(y0 / 256); ty * 256 < y0 + h; ty++) for (let tx = Math.floor(x0 / 256); tx * 256 < x0 + w; tx++) {
        if (ty < 0 || ty >= n) continue;
        const i = new Image(256, 256); i.alt = ""; i.draggable = false; i.style.cssText = `left:${Math.round(tx * 256 - x0)}px;top:${Math.round(ty * 256 - y0)}px`;
        i.onerror = () => i.remove(); i.src = laag + `${zoom}/${ty}/${((tx % n) + n) % n}`; frag.append(i);
      }
    for (const p of pt) {
      const [x, y] = wereld(p.lat, p.lon, zoom), d = document.createElement("div");
      d.className = "punt" + (p.doel ? " doel" : "") + (x - x0 > w * .6 ? " links" : ""); d.style.cssText = `left:${x - x0}px;top:${y - y0}px`;
      const t = document.createElement("span"); t.textContent = p.tekst; d.append(t); frag.append(d);
    }
    const bron = document.createElement("small"); bron.textContent = "Beeld: Esri World Imagery"; frag.append(bron);
    el.replaceChildren(frag);
  }
  // ---- een plaats buiten de eigen lijst: OpenStreetMap, hooguit één vraag per seconde ----
  const cache = new Map(); let beurt = Promise.resolve();
  function zoekBuiten(tekst) {
    const k = norm(tekst); if (cache.has(k)) return Promise.resolve(cache.get(k));
    const p = beurt.then(async () => {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
      try {
        const r = await fetch("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ format: "jsonv2", limit: 1, "accept-language": "nl", featureType: "settlement", q: tekst }), { signal: c.signal });
        const d = (await r.json())[0], land = d && (d.display_name || "").split(",").pop().trim();
        const uit = d ? { naam: (d.name || tekst) + (land && land !== d.name ? ` (${land})` : ""), lat: +d.lat, lon: +d.lon } : null;
        cache.set(k, uit); return uit;
      } catch (e) { return null; } finally { clearTimeout(t); }
    });
    beurt = p.then(() => new Promise(r => setTimeout(r, 1100)));
    return p;
  }
  root.Stad = { StadSpel, STEDEN, kaart, zoekBuiten, nabij, km, koers, wereld };
  if (typeof module !== "undefined") module.exports = root.Stad;
})(typeof window !== "undefined" ? window : globalThis);
