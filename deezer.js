/* Nummers van Deezer, rechtstreeks vanuit de browser (JSONP: Deezer staat gewone aanvragen van andere sites niet toe). */
(function () {
  "use strict";
  const { norm, schud } = window.Quiz;
  const GENRES = [["Hits van nu", ""], ["Jaren 60", "60s hits"], ["Jaren 70", "70s hits"], ["Jaren 80", "80s hits"], ["Jaren 90", "90s hits"], ["Jaren 2000", "2000s hits"], ["Jaren 2010", "2010s hits"], ["Top 2000", "top 2000"], ["Nederlandstalig", "nederlandstalige hits"], ["Nederpop", "nederpop"], ["Foute party", "foute party"], ["Carnaval", "carnaval"], ["Apres-ski", "apres ski"], ["Smartlappen", "smartlappen"], ["Pop", "pop hits"], ["Rock", "rock classics"], ["Classic rock", "classic rock"], ["Metal", "metal classics"], ["Punk", "punk rock"], ["Indie", "indie hits"], ["Alternative", "alternative rock"], ["Grunge", "grunge"], ["Dance", "dance hits"], ["House", "house classics"], ["Techno", "techno"], ["Trance", "trance classics"], ["Eurodance", "eurodance"], ["Disco", "disco"], ["Hardstyle", "hardstyle"], ["Hiphop", "hip hop classics"], ["Nederhop", "nederhop"], ["R&B", "r&b classics"], ["Soul", "soul classics"], ["Funk", "funk classics"], ["Motown", "motown"], ["Reggae", "reggae classics"], ["Latin", "latin hits"], ["K-pop", "k-pop"], ["Country", "country hits"], ["Blues", "blues"], ["Jazz", "jazz classics"], ["Klassiek", "classical"], ["Film", "movie soundtracks"], ["Tv-tunes", "tv theme songs"], ["Musicals", "musical theatre"], ["Disney", "disney hits"], ["Kinderliedjes", "kinderliedjes"], ["Kerst", "christmas songs"], ["Songfestival", "eurovision song contest"], ["One-hit wonders", "one hit wonders"], ["Boybands", "boy bands"], ["Love songs", "love songs"], ["Zomerhits", "summer hits"], ["Singer-songwriter", "singer songwriter"], ["Akoestisch", "acoustic covers"], ["Schlager", "schlager"], ["Franse chansons", "chanson francaise"], ["Italiaans", "italian hits"]];
  let n = 0;
  function dz(pad, par) {
    return new Promise((ok, mis) => {
      const cb = "dzcb" + (++n), s = document.createElement("script");
      const klaar = () => { clearTimeout(t); s.remove(); window[cb] = () => {}; };
      const t = setTimeout(() => { klaar(); mis(new Error("Deezer antwoordt niet. Is er internet?")); }, 12000);
      window[cb] = d => { klaar(); d && d.error ? mis(new Error("Deezer: " + (d.error.message || "fout"))) : ok(d); };
      s.onerror = () => { klaar(); mis(new Error("Deezer niet bereikbaar. Is er internet?")); };
      s.src = "https://api.deezer.com" + pad + "?" + new URLSearchParams(Object.assign({ output: "jsonp", callback: cb }, par));
      document.head.append(s);
    });
  }
  function schoon(t) {
    const u = t.replace(/\s*[([](?:\d{4}\s+)?(feat|ft|with|from|remaster|live|radio|single|album|edit|version|mono|stereo)[^)\]]*[)\]]/gi, "")
      .replace(/\s+-\s+(?:\d{4}\s+)?(remaster|live|radio|single|edit|mono|stereo|\d{4}).*$/i, "").trim();
    return u || t;
  }
  function tracks(items) {
    const uit = [], gezien = new Set();
    for (const x of items || []) {
      if (!x || !x.preview || x.readable === false) continue;
      const titel = schoon(x.title_short || x.title || ""), artiest = (x.artist || {}).name || "", k = norm(titel) + "|" + norm(artiest);
      if (!titel || gezien.has(k)) continue;
      gezien.add(k);
      const al = x.album || {};
      uit.push({ id: x.id, titel, artiest, preview: x.preview, hoes: al.cover_big || al.cover_medium || "", album: al.title || "" });
    }
    return uit;
  }
  async function lijsten(q, min, max, stop) {
    const pl = schud(((await dz("/search/playlist", { q, limit: 25 })).data || []).filter(p => (p.nb_tracks || 0) >= min), Math.random);
    let t = [];
    for (const p of pl.slice(0, max)) {
      try { t = t.concat((await dz(`/playlist/${p.id}/tracks`, { limit: 100 })).data || []); } catch (e) { /* volgende lijst */ }
      if (stop && t.length >= stop) break;
    }
    return t;
  }
  async function zoek(f, genre) {
    f = f.trim();
    if (!f) return { artiest: false, naam: "Hits van nu", t: tracks(((await dz("/chart/0/tracks", { limit: 100 })).data || []).concat(await lijsten("hits", 30, 2))) };
    if (!genre) {
      const a = ((await dz("/search/artist", { q: f, limit: 10 })).data || []).filter(x => norm(x.name) === norm(f)).sort((x, y) => (y.nb_fan || 0) - (x.nb_fan || 0));
      for (const x of a.slice(0, 2)) {
        const t = tracks((await dz(`/artist/${x.id}/top`, { limit: 100 })).data);
        if (t.length >= 4) return { artiest: true, naam: x.name, t };
      }
    }
    const l = await lijsten(f, 15, 4, 250);
    let t = tracks(l);
    if (t.length < 8) t = tracks(l.concat((await dz("/search", { q: f, limit: 100 })).data || []));
    return { artiest: false, naam: (GENRES.find(g => g[1] === f) || [f])[0], t };
  }
  /** Fragment alvast binnenhalen; de adressen verlopen, dus vers opvragen. Zet track.geluid en track.jaar. */
  async function haal(t) {
    if (t.geluid) return t;
    let url = t.preview;
    try { const v = await dz("/track/" + t.id); if (v.preview) url = v.preview; if (/^(19|20)\d\d/.test(v.release_date || "")) t.jaar = v.release_date.slice(0, 4); } catch (e) { /* oude adres proberen */ }
    const c = new AbortController(), w = setTimeout(() => c.abort(), 15000);
    try {
      const r = await fetch(url, { signal: c.signal });
      if (!r.ok) throw new Error("fragment weg");
      const b = await r.blob();
      if (b.size < 20000) throw new Error("fragment te kort");
      t.geluid = URL.createObjectURL(b);
    } finally { clearTimeout(w); }
    return t;
  }
  function weg(t) { if (t && t.geluid) { URL.revokeObjectURL(t.geluid); t.geluid = null; } }
  // al eerder gespeeld (op dit apparaat) komt achteraan
  const KEY = "fq_gespeeld";
  const gespeeld = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  function onthoud(id) { try { localStorage.setItem(KEY, JSON.stringify(gespeeld().filter(x => x !== id).concat(id).slice(-1500))); } catch (e) { /* privévenster */ } }
  function volgorde(t) { const g = new Set(gespeeld()), s = schud(t, Math.random); return s.filter(x => !g.has(x.id)).concat(s.filter(x => g.has(x.id))); }
  window.Deezer = { GENRES, zoek, haal, weg, onthoud, volgorde };
})();
