/* Spelregels van de quiz, zonder scherm of netwerk (draait op het host-apparaat; te testen met node). */
(function (root) {
  "use strict";
  const ANTWOORD_S = 30, DRINK_BIJ = 3, MAX_SPELERS = 40;
  const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  function schud(a, rnd) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /** Spelers en aanmelden: gedeeld door alle spellen. Een nieuw spel neemt de spelers van het vorige over. */
  class Basis {
    constructor(opt) {
      opt = opt || {};
      this.nu = opt.nu || (() => performance.now() / 1000);
      this.rnd = opt.rnd || Math.random;
      this.spelers = new Map();       // id -> speler
      this.fase = "lobby";            // lobby | laden | klaar | vraag | uitslag | einde
      this.potje = opt.vorig ? opt.vorig.potje : 0;
      if (opt.vorig) for (const p of opt.vorig.actief()) this.meedoen(p.id, p.naam);
      this.leeg();
    }
    leeg() { this.melding = ""; }

    // ---- spelers ----
    meedoen(id, naam) {
      let p = this.spelers.get(id);
      if (p) { p.online = true; return p; }
      naam = String(naam || "").replace(/[\u0000-\u001f<>"\\]/g, "").trim().slice(0, 20);
      if (!naam) throw new Error("Vul een naam in.");
      if (this.spelers.size >= MAX_SPELERS) throw new Error("Het spel zit vol.");
      const bezet = new Set([...this.spelers.values()].map(q => q.naam.toLowerCase()));
      const basis = naam;
      for (let n = 2; bezet.has(naam.toLowerCase()); n++) naam = basis + " " + n;
      p = { id, naam, score: 0, punten: 0, keuze: null, tijd: null, reeks: 0, plek: 0, versch: 0, online: true };
      this.spelers.set(id, p);
      return p;
    }
    offline(id) {
      const p = this.spelers.get(id);
      if (!p) return;
      p.online = false;
      if (this.fase === "lobby") this.spelers.delete(id);   // in de lobby: gewoon weg; tijdens het spel blijft de score staan
    }
    actief() { return [...this.spelers.values()].filter(p => p.online); }
    stand() { return [...this.spelers.values()].sort((a, b) => b.score - a.score || a.naam.localeCompare(b.naam)); }
    lobby(melding) {
      this.leeg(); this.fase = "lobby"; this.melding = melding || "";
      for (const p of [...this.spelers.values()]) { if (!p.online) this.spelers.delete(p.id); else Object.assign(p, { score: 0, punten: 0, keuze: null }); }
    }
    bericht() { return false; }                            // antwoord van een speler; true = er is iets veranderd
    omroep() {
      const v = this.beeld(null); v.ikken = {};
      for (const id of this.spelers.keys()) if (id !== "host") v.ikken[id] = this.beeldIk(id);
      return v;
    }
  }

  class Spel extends Basis {
    get soort() { return "muziek"; }
    bericht(id, m) { return m.t === "antwoord" && this.antwoord(id, m.potje, m.ronde, m.keuze, m.ms); }
    leeg() { this.ronde = 0; this.rondes = 10; this.pool = []; this.idx = 0; this.cur = null; this.begin = 0; this.titel = ""; this.artiestModus = false; this.drank = false; this.melding = ""; }

    // ---- verloop ----
    start(pool, rondes, titel, artiestModus, drank) {
      for (const p of [...this.spelers.values()]) if (!p.online) this.spelers.delete(p.id);
      this.leeg();
      this.potje++;
      this.pool = pool; this.titel = titel; this.artiestModus = !!artiestModus; this.drank = !!drank;
      this.rondes = Math.min(rondes, pool.length);
      for (const p of this.spelers.values()) Object.assign(p, { score: 0, punten: 0, keuze: null, tijd: null, reeks: 0, plek: 0, versch: 0, fouten: 0, drink: false });
      this.fase = "klaar";
    }
    volgende() { return this.idx < this.pool.length ? this.pool[this.idx] : null; }
    slaOver() { this.idx++; this.rondes = Math.min(this.rondes, this.ronde + this.pool.length - this.idx); }
    opties(t) {
      const lab = x => this.artiestModus ? { t: x.titel, a: "" } : { t: x.titel, a: x.artiest };
      const sleutel = x => norm(x.titel) + "|" + (this.artiestModus ? "" : norm(x.artiest));
      const uit = [t], gezien = new Set([sleutel(t)]);
      for (const x of schud(this.pool, this.rnd)) {
        if (uit.length === 4) break;
        if (!gezien.has(sleutel(x))) { gezien.add(sleutel(x)); uit.push(x); }
      }
      const door = schud(uit, this.rnd);
      return { opties: door.map(lab), goed: door.indexOf(t) };
    }
    /** De muziek speelt: de ronde begint nu echt. */
    vraag() {
      const t = this.volgende();
      this.idx++; this.ronde++;
      this.cur = Object.assign({ track: t }, this.opties(t));
      for (const p of this.spelers.values()) { p.keuze = p.tijd = null; p.punten = 0; p.drink = false; }
      this.begin = this.nu();
      this.fase = "vraag";
    }
    /** ms = tijd gemeten op het toestel van de speler zelf: netwerkvertraging telt niet mee. Nooit meer dan hier verstreken is. */
    antwoord(id, potje, ronde, keuze, ms) {
      const p = this.spelers.get(id);
      if (!p || this.fase !== "vraag" || potje !== this.potje || ronde !== this.ronde || p.keuze !== null) return false;
      if (!Number.isInteger(keuze) || keuze < 0 || keuze >= this.cur.opties.length) return false;
      const hier = this.nu() - this.begin;
      let t = Number.isFinite(ms) ? ms / 1000 : hier;
      t = Math.max(hier - 3, Math.min(hier, t), 0);          // hooguit 3 s vertraging goedmaken
      p.keuze = keuze; p.tijd = t;
      return true;
    }
    rest() { return Math.max(0, ANTWOORD_S - (this.nu() - this.begin)); }
    moetDicht() {
      if (this.fase !== "vraag") return false;
      const a = this.actief();
      return this.rest() <= 0 || (a.length > 0 && a.every(p => p.keuze !== null));
    }
    sluit() {
      const voor = new Map(this.stand().map((p, i) => [p.id, i]));
      for (const p of this.spelers.values()) {
        if (p.keuze === this.cur.goed) {
          p.punten = Math.round((1000 - 500 * Math.min(p.tijd, ANTWOORD_S) / ANTWOORD_S) / 10) * 10;
          p.score += p.punten; p.reeks++;
        } else {
          p.reeks = 0;
          if (this.drank && p.online) {                    // drankspel: elke derde fout (of geen antwoord) is drinken
            p.fouten = (p.fouten || 0) + 1;
            if (p.fouten >= DRINK_BIJ) { p.fouten = 0; p.drink = true; }
          }
        }
      }
      this.stand().forEach((p, i) => { p.versch = this.ronde > 1 ? voor.get(p.id) - i : 0; p.plek = i; });
      this.fase = "uitslag";
    }
    snelste() {
      const g = [...this.spelers.values()].filter(p => p.punten > 0).sort((a, b) => a.tijd - b.tijd);
      return this.spelers.size > 1 && g.length ? g[0] : null;
    }
    laatste() { return this.ronde >= this.rondes || !this.volgende(); }
    einde() { this.fase = "einde"; }

    beeldIk(id) { const p = this.spelers.get(id); return { naam: p.naam, score: p.score, keuze: p.keuze, punten: p.punten, reeks: p.reeks, fouten: p.fouten || 0, drink: !!p.drink, plek: this.stand().indexOf(p) + 1 }; }
    /** Wat een scherm mag weten. Het goede antwoord gaat pas mee bij de uitslag. */
    beeld(id) {
      const ik = this.spelers.get(id), f = this.fase, snel = f === "uitslag" ? this.snelste() : null;
      const v = { soort: this.soort, fase: f, potje: this.potje, ronde: this.ronde, rondes: this.rondes, titel: this.titel, melding: this.melding,
        stand: this.stand().map(p => ({ n: p.naam, s: p.score, p: f === "uitslag" ? p.punten : 0, r: p.reeks, v: f === "uitslag" ? p.versch : 0, aan: p.online, ik: p === ik })),
        aantal: this.actief().length, klaar: this.actief().filter(p => p.keuze !== null).length };
      if (ik) v.ik = this.beeldIk(id);
      if (f === "vraag" || f === "uitslag") { v.opties = this.cur.opties; v.tot = ANTWOORD_S; }
      if (f === "vraag") v.rest = this.rest();
      if (f === "uitslag") {
        const t = this.cur.track;
        Object.assign(v, { goed: this.cur.goed, lied: { t: t.titel, a: t.artiest, album: t.album || "", jaar: t.jaar || "", hoes: t.hoes || "" },
          laatste: this.laatste(), drank: this.drank, drinkt: [...this.spelers.values()].filter(p => p.drink).map(p => p.naam),
          wie: [...this.spelers.values()].filter(p => p.online || p.keuze !== null)
            .sort((a, b) => (b.punten > 0) - (a.punten > 0) || (a.tijd ?? 99) - (b.tijd ?? 99))
            .map(p => ({ n: p.naam, ok: p.punten > 0, t: p.tijd, snel: p === snel })) });
      }
      return v;
    }
    /** Eén bericht voor alle telefoons. Tijdens de vraag staat er alleen in dát iemand koos (-1), niet wat. */
    omroep() {
      const v = this.beeld(null); v.ikken = {};
      for (const id of this.spelers.keys()) if (id !== "host") { const ik = this.beeldIk(id); if (this.fase === "vraag" && ik.keuze !== null) ik.keuze = -1; v.ikken[id] = ik; }
      return v;
    }
  }

  /** Pubquiz: zelfde verloop en punten als de MusicQuiz, maar dan met vragen: { q, goed, nep: [3], feit, o: onderwerp }. */
  class PubSpel extends Spel {
    get soort() { return "pub"; }
    opties(t) {
      const door = schud([t.goed, ...t.nep], this.rnd);
      return { opties: door.map(x => ({ t: x, a: "" })), goed: door.indexOf(t.goed) };
    }
    beeld(id) {
      const v = super.beeld(id);
      if (v.fase === "vraag" || v.fase === "uitslag") { v.vraag = this.cur.track.q; v.onderwerp = this.cur.track.o; }
      if (v.fase === "uitslag") { delete v.lied; v.feit = this.cur.track.feit; }
      return v;
    }
  }
  const vraagSleutel = q => norm(q).slice(0, 48);
  /** Vragen voor een potje: eerst wat nog niet geweest is, daarna wat het langst geleden is. `geweest` = sleutels, oudste eerst. */
  function kiesVragen(bron, onderwerp, aantal, geweest, rnd) {
    const alle = [];
    for (const o in bron) if (onderwerp ? o === onderwerp : o !== "Voor kinderen") for (const r of bron[o]) alle.push({ q: r[0], goed: r[1], nep: r.slice(2, 5), feit: r[5] || "", o });
    const pos = new Map(geweest.map((k, i) => [k, i])), plek = t => pos.has(vraagSleutel(t.q)) ? pos.get(vraagSleutel(t.q)) : -1;
    return schud(schud(alle, rnd).sort((a, b) => plek(a) - plek(b)).slice(0, aantal), rnd);
  }
  root.Quiz = { Basis, Spel, PubSpel, kiesVragen, vraagSleutel, norm, schud, ANTWOORD_S };
  if (typeof module !== "undefined") module.exports = root.Quiz;
})(typeof window !== "undefined" ? window : globalThis);
