/* Schermen van Raad de Stad. app.js regelt verbinding, host en deelnemers. */
window.Schermen = function (C) {
  "use strict";
  const { esc, app, inst, doe, hostKnoppen, hoekqr, confetti } = C, $ = id => document.getElementById(id), { Stad, Quiz } = window;
  let v = null, frame = "", delen = {}, kaartK = "", start = { k: "" }, eind = 0, vorig = "";
  const doorKnop = t => hostKnoppen(`<div class="rijtje"><button class="knop" data-a="door">${t}</button><button class="knop stil" style="width:auto" data-a="stop">Stoppen</button></div><br>`);
  const vraagKey = () => `s${v.potje}:${v.ronde}`;

  /** Zet het raam één keer neer en ververst daarna alleen wat verandert: zo blijven invoerveld en toetsenbord staan. */
  function zet(k, raam, d) {
    if (frame !== k) { frame = k; delen = {}; kaartK = ""; app.innerHTML = raam; }
    for (const i in d) if (delen[i] !== d[i]) { delen[i] = d[i]; $(i).innerHTML = d[i]; }
  }
  function toon(nieuw, bezig) {
    v = nieuw; const k = vraagKey();
    if (v.rest != null) eind = performance.now() + v.rest * 1000;
    start = { k };
    $("wie").textContent = v.ik ? `${v.ik.naam} · ${v.ik.score}` : "";
    stad(!!bezig);
    const f = v.fase + k;
    if (f !== vorig) {
      const ik = v.ik; if (v.fase === "einde" || (ik && v.fase === "onthul" && ik.punten)) confetti();
      if (v.fase !== "lobby") scrollTo(0, 0);
      vorig = f;
    }
  }
  const melding = () => v.melding ? `<div class="melding">${esc(v.melding)}</div>` : "";
  const balk = '<div class="tijd"><div class="balk"><div id="tijd"></div></div><div id="sec"></div></div>';

  // ================================================================ Raad de Stad
  const pijl = g => `<span class="pijl" style="transform:rotate(${g}deg)" aria-hidden="true">↑</span>`;
  const windstreek = g => ["noorden", "noordoosten", "oosten", "zuidoosten", "zuiden", "zuidwesten", "westen", "noordwesten"][Math.round(g / 45) % 8];
  const stadStand = kop => `<div class="kaart"><h2>${kop}</h2><ol>${v.stand.map((p, i) => `<li class="${p.ik ? "ik" : ""}${p.aan ? "" : " weg"}"><span class="pl">${i + 1}</span><span class="n">${esc(p.n)}${p.g ? " ✓" : ""}</span>${v.fase === "ronde" && p.k && !p.g ? `<span class="dim">${p.k}× geraden</span>` : ""}${p.p ? `<span class="d">+${p.p}</span>` : ""}<span class="s">${p.s}</span></li>`).join("")}</ol></div>`;
  function stad(bezig) {
    const f = v.fase, ik = v.ik;
    if (f === "ronde") {
      zet(start.k + (ik ? "" : "-"), `<div class="twee"><div><div class="kaart kaartvak"><div id="kaart"></div><div id="d-kop"></div>${balk}</div></div>
        <div>${ik ? `<div class="kaart"><form id="raad"><label class="veld" for="gok" style="margin-top:0">Welke stad is dit?</label><div class="rijtje gokrij"><input type="text" id="gok" maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><button class="knop" id="gokknop">Raad</button></div><div id="tips" class="chips"></div></form><div id="d-ik" aria-live="polite"></div></div>` : ""}<div id="d-stand"></div>${hoekqr()}${doorKnop("Toon antwoord")}</div></div>`, {
        "d-kop": `<p class="dim">Stad ${v.ronde} van ${v.rondes}. Nu goed: <b>${v.nu} punten</b>${v.hint ? `<br>Hint: ${esc(v.hint)}` : ""}</p>`,
        "d-stand": stadStand("Stand"),
        ...(ik ? { "d-ik": (ik.goed ? `<p class="punten">Goed! +${ik.punten}</p>` : ik.over ? `<p class="dim">${bezig ? "Even kijken…" : `Nog ${ik.over} ${ik.over === 1 ? "poging" : "pogingen"}`}</p>` : '<p class="dim">Je pogingen zijn op. Wie er het dichtst bij zit, krijgt nog punten.</p>')
          + (ik.fout ? `<div class="melding">${esc(ik.fout)}</div>` : "")
          + [...ik.gokken].reverse().map(g => `<div class="gok${g.goed ? " goed" : ""}"><b>${esc(g.n)}</b><span>${g.goed ? "✓" : `${g.km.toLocaleString("nl-NL")} km naar het ${windstreek(g.gr)} ${pijl(g.gr)}`}</span></div>`).join("") } : {}) });
      if (ik) { const dicht = ik.goed || !ik.over; $("raad").hidden = dicht; $("gokknop").disabled = bezig; }
      const kk = start.k + v.stap + $("kaart").clientWidth; if (kaartK !== kk) { kaartK = kk; Stad.kaart($("kaart"), v.doel[0], v.doel[1], v.zoom); }
    } else if (f === "onthul") {
      const s = v.stad, tekst = !ik ? "" : ik.goed ? `Jij had hem! +${ik.punten}` : ik.punten ? `Dichtbij! +${ik.punten}` : ik.gokken.length ? "Helaas, niet dichtbij genoeg" : "Niet geraden";
      const g = [...v.gokken].sort((a, b) => a.km - b.km);
      zet("onthul" + start.k, `<div class="twee"><div><div class="kaart kaartvak"><div id="kaart"></div><p class="groot">${esc(s.n)}</p><p class="dim">${esc(s.land)}</p><p>${esc(s.feit)}</p><p class="punten">${tekst}</p></div>${doorKnop(v.ronde >= v.rondes ? "Naar de eindstand" : "Volgende stad")}</div>
        <div><div class="kaart"><h2>Beste gok</h2>${g.map(x => `<div class="gok${x.goed ? " goed" : ""}"><b>${esc(x.p)}</b><span>${x.goed ? "✓" : `${esc(x.n)}, ${x.km.toLocaleString("nl-NL")} km`}${x.pt ? ` <b class="plus">+${x.pt}</b>` : ""}</span></div>`).join("") || '<p class="dim">Niemand heeft geraden.</p>'}</div><div id="d-stand"></div></div></div>`, { "d-stand": stadStand(`Stand na ${v.ronde} van ${v.rondes}`) });
      const kk = "o" + start.k + $("kaart").clientWidth; if (kaartK !== kk) { kaartK = kk; Stad.kaart($("kaart"), v.doel[0], v.doel[1], 6, [...g.filter(x => !x.goed).map(x => ({ lat: x.lat, lon: x.lon, tekst: x.p })), { lat: v.doel[0], lon: v.doel[1], tekst: s.n, doel: true }]); }
    } else if (f === "einde") {
      const w = v.stand[0], top = v.stand.filter(p => p.s === w.s).map(p => esc(p.n)); zet("einde" + JSON.stringify(v.stand), slot(w && w.s ? top.join(" en ") + (top.length > 1 ? " winnen!" : " wint!") : "Niemand had punten", ik ? `Jij werd ${ik.plek}e met ${ik.score} punten` : "") + stadStand("Eindstand"), {});
    } else wachtkamer();
  }
  const slot = (kop, sub) => `<div class="kaart midden"><span class="emoji">🏆</span><p class="groot">${kop}</p>${sub ? `<p class="dim">${sub}</p>` : ""}${C.isHost() ? '<button class="knop" data-a="opnieuw">Nog een keer</button>' : '<p class="dim">De host kan een nieuw spel starten.</p>'}</div>`;

  // ================================================================ wachtkamer
  function wachtkamer() {
    const namen = `<div class="namen">${v.stand.map(p => `<span>${esc(p.n)}</span>`).join("") || '<span style="background:none;border:0;padding:0" class="dim">Nog niemand</span>'}</div>`;
    if (C.isHost()) zet("lobby-host" + C.kamer(), `<div id="d-m"></div><div class="lobby"><div class="kaart midden"><p class="dim">Scan om mee te doen, of vul de code in</p>${C.qr()}<div class="kode">${C.kamer()}</div><button class="knop stil" data-a="deel">Deel de link</button></div><div><div class="kaart" id="d-sp"></div><div class="kaart" id="d-inst"></div></div></div>`, {
      "d-m": melding(), "d-sp": `<h2>Spelers (${v.aantal})</h2>${namen}<button class="knop" data-a="start" ${v.aantal ? "" : "disabled"}>Start het spel</button>`, "d-inst": C.samenvatting() + '<button class="knop stil" data-a="wijzig">Wijzigen</button>' });
    else zet("lobby-gast", '<div id="d-m"></div><div class="kaart midden"><span class="emoji">🎉</span><p class="groot">Je doet mee!</p><p class="dim">De host start het spel zo.</p></div><div class="kaart" id="d-sp"></div>', { "d-m": melding(), "d-sp": `<h2>Spelers (${v.aantal})</h2>${namen}` });
  }

  // ================================================================ bediening en tijd
  function klik(b) {
    const s = b.dataset.s; if (!v) return;
    if (s === "tip") { $("gok").value = b.textContent; gok(); }
  }
  function gok() {
    const t = $("gok").value.trim(); if (!t || !v || v.fase !== "ronde") return;
    doe({ t: "raad", tekst: t, potje: v.potje, ronde: v.ronde }, start.k); $("gok").value = ""; $("tips").innerHTML = "";
  }
  function typ() {
    const el = $("tips"); if (!el) return;
    const t = Quiz.norm($("gok").value), l = [];
    if (t.length >= 2) for (const c of Stad.STEDEN) { const n = Quiz.norm(c.naam); if (n.startsWith(t)) l.push(c.naam); if (l.length >= 5) break; }
    el.innerHTML = l.map(n => `<button type="button" class="chip" data-s="tip">${esc(n)}</button>`).join("");
  }
  function tijd() {
    const b = $("tijd"); if (!b || !v || v.fase !== "ronde") return;
    const tot = v.stapS, r = Math.max(0, Math.min(tot, (eind - performance.now()) / 1000));
    b.style.transform = `scaleX(${r / tot})`; b.classList.toggle("laag", r < 5);
    const t = String(Math.ceil(r)); if ($("sec").textContent !== t) $("sec").textContent = t;
  }
  return { toon, klik, verstuur: gok, typ, tijd, wis: () => { frame = ""; vorig = ""; } };
};
