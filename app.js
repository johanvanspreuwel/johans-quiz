/* Johans Quiz zonder server: de host houdt het spel bij, de andere telefoons praten ermee via lijn.js. */
(function () {
  "use strict";
  const { Spel, PubSpel, kiesVragen, vraagSleutel } = window.Quiz, VRAGEN = window.PUBVRAGEN || {}, D = window.Deezer;
  const KLAS = { muziek: Spel, pub: PubSpel, stad: window.Stad.StadSpel };
  const $ = id => document.getElementById(id), app = $("app");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lees = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const bewaar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* privévenster */ } };
  const wacht = ms => new Promise(r => setTimeout(r, ms));
  const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const willekeurig = (n, uit) => [...crypto.getRandomValues(new Uint32Array(n))].map(x => uit[x % uit.length]).join("");
  const komma = x => x.toFixed(1).replace(".", ",");

  let rol = null, S = null, sleutel = "", rondeStart = { k: "", t: 0 }, scherm = "", vorigeFase = "";
  let lijn = null, kamer = "", wakker = null;
  const naamNu = () => lees("fq_naam") || "";

  const MEERKEUZE = s => s === "muziek" || s === "pub";      // zelfde schermen en verloop
  const SPELLEN = { muziek: "🎵 MusicQuiz", pub: "🍻 Pubquiz", stad: "🛰️ Raad de Stad" };
  const kop = s => { $("titel").textContent = SPELLEN[s] || "🎉 Johans Quiz"; };
  const lijst = k => { try { return JSON.parse(lees(k)) || []; } catch (e) { return []; } };
  const onthoud = (k, x, max) => bewaar(k, JSON.stringify(lijst(k).filter(y => y !== x).concat(x).slice(-max)));

  function net(t) { $("net").hidden = !t; $("net").textContent = t || ""; }
  async function blijfWakker() {
    try { if (navigator.wakeLock && document.visibilityState === "visible" && (!wakker || wakker.released)) wakker = await navigator.wakeLock.request("screen"); } catch (e) { /* niet ondersteund of spaarstand */ }
  }
  function confetti() {
    for (let i = 0; i < 70; i++) {
      const p = document.createElement("i");
      p.style.cssText = `left:${Math.random() * 100}%;background:${["#ffd93d", "#ff5fa2", "#3ea6ff", "#2fd47a", "#fff"][i % 5]};animation-duration:${1.8 + Math.random() * 2}s`;
      $("confetti").append(p); setTimeout(() => p.remove(), 4200);
    }
  }
  const link = () => location.origin + location.pathname + "#" + kamer;
  function qr() { const q = qrcode(0, "M"); q.addData(link()); q.make(); return `<div class="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div>`; }

  // ================================================================ beginschermen
  function begin(fout) {
    rol = null; S = null; scherm = "begin"; kop(); document.documentElement.classList.remove("scherm"); $("wie").textContent = "";
    app.innerHTML = `${fout ? `<div class="melding">${esc(fout)}</div>` : ""}
      <button class="knop geel keus" data-a="host">Host<small>Start een spel op dit apparaat</small></button>
      <button class="knop keus" data-a="deelnemen">Deelnemen<small>Doe mee met een spel dat al klaarstaat</small></button>`;
  }
  function deelnemen(fout) {
    scherm = "deelnemen";
    const c = (location.hash.slice(1).toUpperCase().match(/^[A-Z]{5}$/) || [""])[0];
    app.innerHTML = `<form class="kaart" id="mee"><p class="groot">Deelnemen</p>
      ${fout ? `<div class="melding">${esc(fout)}</div>` : ""}
      <label class="veld" for="code">Code van de host</label><input type="text" id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${c}" required>
      <label class="veld" for="naam">Je naam</label><input type="text" id="naam" maxlength="20" autocomplete="nickname" value="${esc(naamNu())}" required>
      <button class="knop">Deelnemen</button></form><button class="knop stil" data-a="terug">Terug</button>`;
    (c ? $("naam") : $("code")).focus();
  }
  const inst = { genre: "", artiest: "", rondes: 10, drank: false, onderwerp: "", vragen: 10, mee: lees("fq_mee") !== "nee",
    spel: SPELLEN[lees("fq_spel")] ? lees("fq_spel") : "muziek", gebied: "wereld", steden: 10, stap: 20 };
  const GEBIED = [["wereld", "Hele wereld"], ["europa", "Europa"], ["buren", "Nederland en buren"], ["nederland", "Nederland"]];
  const chips = (naam, l, aan) => `<div class="chips">${l.map(([w, t]) => `<button type="button" class="chip" data-i="${naam}" data-w="${esc(w)}" aria-pressed="${aan(w)}">${esc(t)}</button>`).join("")}</div>`;
  const keuze = (naam, l) => chips(naam, l.map(x => Array.isArray(x) ? x : [x, x]), w => inst[naam] === w);
  function opzet() {
    if (inst.spel === "stad") return `<label class="veld">Gebied</label>${keuze("gebied", GEBIED)}<label class="veld">Aantal steden</label>${keuze("steden", [5, 10, 15, 20])}<label class="veld">Seconden per zoomstap</label>${keuze("stap", [12, 20, 30])}`;
    const drank = `<label class="schakel"><input type="checkbox" id="hdrank" ${inst.drank ? "checked" : ""}><span>🍺 Drankspel<br><small class="dim">Bij elke 3 fouten moet je drinken</small></span></label>`;
    if (inst.spel === "pub") return `${drank}<label class="veld">Onderwerp</label>${keuze("onderwerp", [["", "Van alles wat"], ...Object.keys(VRAGEN)])}<label class="veld">Aantal vragen</label>${keuze("vragen", [5, 10, 15, 20, 30])}`;
    return `${drank}
      <label class="veld">Muziek</label><div class="chips lang" id="genres">${D.GENRES.map(([l, q], i) => `<button type="button" class="chip" data-g="${i}" aria-pressed="${!inst.artiest && q === inst.genre}">${esc(l)}</button>`).join("")}</div>
      <label class="veld" for="artiest">Of een artiest</label><input type="text" id="artiest" maxlength="60" autocomplete="off" placeholder="bijv. ABBA" value="${esc(inst.artiest)}">
      <label class="veld">Aantal nummers</label><div class="chips" id="rondes">${[5, 10, 15, 20, 30].map(n => `<button type="button" class="chip" data-r="${n}" aria-pressed="${n === inst.rondes}">${n}</button>`).join("")}</div>`;
  }
  const samenvatting = () => `<b>${esc(GEBIED.find(g => g[0] === inst.gebied)[1])}</b>, ${inst.steden} steden`;
  function hostInstellen(fout) {
    scherm = "instellen"; kop(); A.wis(); document.documentElement.classList.remove("scherm");
    app.innerHTML = `<form class="kaart" id="opzet"><p class="groot">Host</p>
      ${fout ? `<div class="melding">${esc(fout)}</div>` : ""}
      <label class="veld">Welk spel?</label>${chips("spel", Object.entries(SPELLEN), w => w === inst.spel)}
      <label class="schakel"><input type="checkbox" id="hmee" ${inst.mee ? "checked" : ""}>Ik speel zelf ook mee</label>
      <div id="hnaam" ${inst.mee ? "" : "hidden"}><label class="veld" for="naam">Je naam</label><input type="text" id="naam" maxlength="20" autocomplete="nickname" value="${esc(naamNu())}"></div>
      ${opzet()}
      <button class="knop">${H.spel ? "Klaar" : "Maak spel"}</button></form>${H.spel ? "" : '<button class="knop stil" data-a="terug">Terug</button>'}`;
  }

  // ================================================================ tekenen (host en deelnemers)
  const stand = (n, kop) => `<div class="kaart"><h2>${kop}</h2><ol>${S.stand.slice(0, n).map((p, i) => `<li class="${p.ik ? "ik" : ""}${p.aan ? "" : " weg"}"><span class="pl">${(p.s && ["🥇", "🥈", "🥉"][i]) || i + 1}</span><span class="n">${esc(p.n)}${p.r >= 3 ? " 🔥" + p.r : ""}</span>${p.v ? `<span class="d${p.v < 0 ? " af" : ""}">${p.v > 0 ? "▲" : "▼"}${Math.abs(p.v)}</span>` : ""}${p.p ? `<span class="d">+${p.p}</span>` : ""}<span class="s">${p.s}</span></li>`).join("")}</ol></div>`;
  const hostKnoppen = h => rol === "host" ? h : "";
  const hoekqr = () => rol === "host" && !inst.mee ? `<div class="kaart hoekqr">${qr()}<div><b>Nog meedoen?</b><br><span class="kode" style="font-size:1.6rem">${kamer}</span></div></div>` : "";
  const klok = () => performance.now() - rondeStart.t;

  function toon(v) {
    S = v; scherm = "spel"; kop(v.soort);
    document.documentElement.classList.toggle("scherm", rol === "host" && !inst.mee);
    if (!MEERKEUZE(v.soort)) {
      const nr = (v.ik && v.ik.nr) || 0, nu = performance.now();
      if (P && (nr >= P.nr || (P.k && P.fase !== v.fase))) P = null;
      else if (P && rol === "gast" && nu - P.t > 1500) { P.t = nu; meld(P.m); }     // antwoord nog niet aangekomen
      sleutel = ""; vorigeFase = ""; return A.toon(v, P && P.k);
    }
    A.wis();
    if (v.fase === "vraag") {
      const k = v.potje + ":" + v.ronde;
      if (rondeStart.k !== k) rondeStart = { k, t: performance.now() - (v.tot - v.rest) * 1000, keuze: null };
      if (v.ik && v.ik.keuze !== null) { if (rondeStart.keuze === null) rondeStart.keuze = v.ik.keuze; }
      else if (rol === "gast" && rondeStart.keuze !== null && rondeStart.ms != null && klok() - rondeStart.ms > 1500) meld({ t: "antwoord", potje: v.potje, ronde: v.ronde, keuze: rondeStart.keuze, ms: rondeStart.ms });
    }
    $("wie").textContent = v.ik ? `${v.ik.naam} · ${v.ik.score}` : "";
    const s = JSON.stringify(Object.assign({}, v, { rest: 0, klaar: 0, aantal: v.fase === "vraag" ? 0 : v.aantal, stand: v.fase === "vraag" ? 0 : v.stand }));
    if (s !== sleutel) { sleutel = s; teken(); }
    const t = $("teller"); if (t) t.textContent = `${v.klaar} van ${v.aantal} hebben geantwoord`;
    if (v.fase !== vorigeFase) {
      if (v.fase === "einde" || (v.fase === "uitslag" && v.ik && v.ik.punten)) confetti();
      if (v.fase === "vraag" || v.fase === "uitslag" || v.fase === "einde") scrollTo(0, 0);
      vorigeFase = v.fase;
    }
  }
  function teken() {
    const v = S, f = v.fase, pub = v.soort === "pub";
    let h = v.melding ? `<div class="melding">${esc(v.melding)}</div>` : "";
    if (f === "lobby") {
      const namen = `<div class="namen">${v.stand.map(p => `<span>${esc(p.n)}</span>`).join("") || '<span style="background:none;border:0;padding:0" class="dim">Nog niemand</span>'}</div>`;
      if (rol === "host") h += `<div class="lobby"><div class="kaart midden"><p class="dim">Scan om mee te doen, of vul de code in</p>${qr()}<div class="kode">${kamer}</div><button class="knop stil" data-a="deel">Deel de link</button></div>
        <div><div class="kaart"><h2>Spelers (${v.aantal})</h2>${namen}<button class="knop" data-a="start" ${v.aantal ? "" : "disabled"}>Start de quiz</button></div>
        <div class="kaart"><b>${esc(pub ? inst.onderwerp || "Van alles wat" : inst.artiest || (D.GENRES.find(g => g[1] === inst.genre) || [""])[0])}</b>, ${pub ? inst.vragen + " vragen" : inst.rondes + " nummers"}${inst.drank ? ", 🍺 drankspel" : ""}<button class="knop stil" data-a="wijzig">Wijzigen</button></div></div></div>`;
      else h += `<div class="kaart midden"><span class="emoji">🎉</span><p class="groot">Je doet mee!</p><p class="dim">De host start de quiz zo.</p></div><div class="kaart"><h2>Spelers (${v.aantal})</h2>${namen}</div>`;
    } else if (f === "laden" || f === "klaar") {
      h += `<div class="kaart midden"><span class="emoji">${pub ? "🍻" : "🎧"}</span><p class="groot">${f === "laden" ? "Nummers zoeken…" : "Daar gaan we!"}</p>${v.titel ? `<p class="dim">${esc(v.titel)}, ${v.rondes} ${pub ? "vragen" : "nummers"}</p>` : ""}</div>` + hostKnoppen('<button class="knop stil" data-a="stop">Stoppen</button>');
    } else if (f === "vraag") {
      const k = rondeStart.keuze, kan = v.ik && k === null;
      h += `<div class="kaart"><h2>${pub ? "Vraag" : "Nummer"} ${v.ronde} van ${v.rondes}${pub ? " · " + esc(v.onderwerp) : ""}</h2><p class="groot">${pub ? esc(v.vraag) : "Welk nummer is dit?"}</p><div class="tijd"><div class="balk"><div id="tijd"></div></div><div id="sec"></div></div><p class="dim" id="teller"></p></div>
        <div id="opties">${v.opties.map((o, i) => `<button class="optie o${i}${k === i ? " mijn" : k !== null ? " uit" : ""}" data-k="${i}" ${kan ? "" : "disabled"}><b>${"ABCD"[i]}</b><span>${esc(o.t)}${o.a ? `<small>${esc(o.a)}</small>` : ""}</span></button>`).join("")}</div>`
        + hoekqr() + hostKnoppen('<button class="knop stil" data-a="stop">Stoppen</button>');
    } else if (f === "uitslag") {
      const l = v.lied || {}, extra = [l.album, l.jaar].filter(Boolean).map(esc).join(" · ");
      const ik = v.ik ? `<p class="punten">${v.ik.punten ? `Goed! +${v.ik.punten}` : v.ik.keuze === null ? "Geen antwoord" : "Helaas, fout"}${v.ik.reeks >= 3 ? ` 🔥 ${v.ik.reeks} op rij` : ""}</p>` : "";
      const fout = v.ik && v.ik.keuze !== null && v.ik.keuze !== v.goed ? `<p class="dim">Jij koos: ${esc(v.opties[v.ik.keuze].t)}</p>` : "";
      const drinkt = v.drinkt || [], anderen = drinkt.filter(n => !(v.ik && v.ik.drink && n === v.ik.naam)), en = l => l.length > 1 ? l.slice(0, -1).join(", ") + " en " + l[l.length - 1] : l[0];
      if (drinkt.length) h += `<div class="drink">🍺 ${v.ik && v.ik.drink ? "Drinken!" : esc(en(anderen)) + (anderen.length > 1 ? " moeten" : " moet") + " drinken!"}${v.ik && v.ik.drink ? `<small>Je hebt 3 fouten${anderen.length ? `. Proost met ${esc(en(anderen))}!` : ""}</small>` : ""}</div>`;
      const teller = v.drank && v.ik && !v.ik.drink && v.ik.fouten ? `<p class="dim">🍺 ${v.ik.fouten} van 3 fouten</p>` : "";
      h += `<div class="twee"><div><div class="kaart">${pub ? `<p class="dim">${esc(v.vraag)}</p><p class="groot">✅ ${esc(v.opties[v.goed].t)}</p>${v.feit ? `<p>${esc(v.feit)}</p>` : ""}` : `<div class="lied"><div class="hoes" ${/^https:\/\/[\w./-]+$/.test(l.hoes) ? `style="background-image:url('${l.hoes}')"` : ""}></div><div><div class="t">${esc(l.t)}</div><div class="a">${esc(l.a)}</div>${extra ? `<div class="dim" style="font-size:.9rem">${extra}</div>` : ""}</div></div>`}
        ${ik}${fout}${teller}<div class="wie">${v.wie.map(w => `<span class="${w.snel ? "snel" : w.ok ? "ok" : ""}">${w.snel ? "⚡" : w.ok ? "✓" : "✗"} ${esc(w.n)}${w.ok ? " " + komma(w.t) + " s" : ""}</span>`).join("")}</div></div>
        ${hostKnoppen(`<div class="rijtje"><button class="knop" data-a="door">${v.laatste ? "Naar de eindstand" : "Volgende"}</button><button class="knop stil" style="width:auto" data-a="stop">Stoppen</button></div><br>`)}${rol === "gast" ? '<p class="midden" style="color:#fff;font-weight:700">Wachten op de host…</p>' : ""}</div>
        <div>${stand(20, `Stand na ${v.ronde} van ${v.rondes}`)}</div></div>`;
    } else if (f === "einde") {
      const w = v.stand[0];
      h += `<div class="kaart midden"><span class="emoji">🏆</span><p class="groot">${w && w.s ? esc(w.n) + " wint!" : "Niemand had punten"}</p>${v.ik ? `<p class="dim">Jij werd ${v.ik.plek}e met ${v.ik.score} punten</p>` : ""}${rol === "host" ? '<button class="knop" data-a="opnieuw">Nog een keer</button>' : '<p class="dim">De host kan een nieuwe quiz starten.</p>'}</div>` + stand(40, "Eindstand");
    }
    app.innerHTML = h;
  }
  function tijdLus() {
    if (S && !MEERKEUZE(S.soort)) { A.tijd(); return requestAnimationFrame(tijdLus); }
    const b = $("tijd");
    if (b && S && S.fase === "vraag") {
      const r = Math.max(0, S.tot - klok() / 1000);
      b.style.transform = `scaleX(${r / S.tot})`; b.classList.toggle("laag", r < 7);
      const t = String(Math.ceil(r)); if ($("sec").textContent !== t) $("sec").textContent = t;
    }
    requestAnimationFrame(tijdLus);
  }

  // ================================================================ host
  const H = { spel: null, nr: new Map(), gezien: new Map(), n: 0, beurt: 0, door: null, geluid: null };
  function zend() {
    if (!H.spel) return;
    H.n = Math.max(H.n + 1, Date.now());                 // oplopend, ook na herladen: dubbele en oude berichten herkennen
    const s = H.spel.omroep(), nr = id => (H.nr.get(id) || {}).klaar || 0;
    for (const id in s.ikken) s.ikken[id].nr = nr(id);
    if (lijn) lijn.stuur({ t: "staat", n: H.n, s });
    if (scherm === "instellen") return;
    const v = H.spel.beeld("host"); if (v.ik) v.ik.nr = nr("host");
    toon(v);
  }
  let zendT = null;
  const zendStraks = () => { if (!zendT) zendT = setTimeout(() => { zendT = null; zend(); }, 120); };   // veel antwoorden tegelijk: één keer sturen

  async function maakKamer() {
    const code = willekeurig(5, LETTERS), l = await window.Lijn.open(code, "host", vanSpeler, n => { if (rol === "host") net(n ? "" : "Geen internet, opnieuw proberen…"); if (n) zendStraks(); });
    for (let i = 0; i < 150 && !l.aantal(); i++) await wacht(100);
    if (!l.aantal()) { l.sluit(); throw new Error("Verbinden lukt niet. Is er internet?"); }
    lijn = l; kamer = code;
  }
  function vanSpeler(m) {
    if (!H.spel || typeof m.id !== "string" || !/^[a-z0-9]{16}$/.test(m.id)) return;
    const bekend = H.gezien.has(m.id);
    if (m.t === "weg") { if (bekend) { H.gezien.delete(m.id); H.spel.offline(m.id); zendStraks(); } return; }
    if (!bekend || !H.spel.spelers.has(m.id)) {          // nieuw, of terug na een onderbreking
      try { H.spel.meedoen(m.id, m.naam); } catch (e) { lijn.stuur({ t: "nee", id: m.id, w: e.message }); return; }
      zendStraks();
    }
    H.gezien.set(m.id, Date.now());
    if (m.t === "antwoord") { if (H.spel.bericht(m.id, m)) zendStraks(); } else if (Number.isFinite(m.nr)) verwerk(m.id, m);
  }
  /** Bericht met volgnummer: elk bericht komt via twee diensten binnen en telt maar één keer. */
  async function verwerk(id, m) {
    const n = H.nr.get(id) || { in: 0, klaar: 0 }, spel = H.spel; H.nr.set(id, n);
    if (m.nr <= n.in) return;
    n.in = m.nr;
    if (m.t !== "raad") spel.bericht(id, m);
    else if (spel.soort === "stad" && typeof m.tekst === "string") {
      const t = m.tekst.trim().slice(0, 60), nu = () => H.spel === spel && spel.potje === m.potje && spel.ronde === m.ronde;
      if (t && nu()) { const p = spel.zoekEigen(t) || await window.Stad.zoekBuiten(t); if (nu()) spel.raad(id, p, t); }
    }
    n.klaar = Math.max(n.klaar, m.nr);
    if (id === "host") zend(); else zendStraks();
  }
  setInterval(() => {                                    // hartslag: stille telefoons tellen niet mee voor "iedereen heeft geantwoord"
    if (rol !== "host" || !H.spel) return;
    for (const [id, t] of [...H.gezien]) if (Date.now() - t > 14000) { H.gezien.delete(id); H.spel.offline(id); }
    zend();
  }, 3000);

  // ---- geluid ----
  const STIL = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
  function ontgrendel() {                                // moet binnen een tik: daarna mag dit element altijd spelen (ook op de iPhone)
    if (!H.geluid) { H.geluid = new Audio(); H.geluid.playsInline = true; }
    H.geluid.src = STIL; H.geluid.play().catch(() => {});
  }
  async function speel(url) {
    const a = H.geluid; a.src = url; a.volume = 1;
    try { await a.play(); } catch (e) {
      if (e.name !== "NotAllowedError") throw e;
      $("tik").hidden = false;
      await new Promise((ok, mis) => { $("tik").onclick = () => { $("tik").hidden = true; a.play().then(ok, mis); }; });
    }
  }
  async function dempen() { const a = H.geluid; for (let i = 9; i >= 0; i--) { a.volume = i / 10; await wacht(40); } a.pause(); }

  // ---- verloop ----
  /** Tot iedereen geantwoord heeft of de tijd om is. */
  async function wachtOpAntwoorden(spel, geldig) {
    let vorig = performance.now();
    while (geldig() && !spel.moetDicht()) {
      await wacht(150);
      const nu = performance.now();
      if (nu - vorig > 4000) {                       // host-telefoon was even weg: die tijd telt niet
        spel.begin += (nu - vorig) / 1000; rondeStart.t += nu - vorig;
        if (spel.soort === "muziek" && H.geluid.paused) H.geluid.play().catch(() => {});
      }
      vorig = nu;
    }
  }
  async function start() {
    const beurt = ++H.beurt, spel = H.spel, geldig = () => beurt === H.beurt;
    ontgrendel(); blijfWakker();
    spel.fase = "laden"; spel.melding = ""; zend();
    try {
      const z = await D.zoek(inst.artiest || inst.genre, !inst.artiest && !!inst.genre);
      if (!geldig()) return;
      if (z.t.length < 4) throw new Error("Te weinig nummers gevonden. Kies iets anders.");
      spel.start(D.volgorde(z.t), inst.rondes, z.naam, z.artiest, inst.drank); zend();
      const eerste = D.haal(spel.volgende()).catch(() => {});
      await wacht(2500);                                 // even "Daar gaan we!" in beeld
      await eerste;
      let mis = 0;
      while (geldig()) {
        const t = spel.volgende();
        if (!t) break;
        try { await D.haal(t); if (!geldig()) return; await speel(t.geluid); } catch (e) {
          if (!geldig()) return;
          if (++mis >= 4) throw new Error("De nummers laden niet. Is er internet?");
          spel.slaOver(); continue;
        }
        if (!geldig()) return;
        mis = 0; spel.vraag(); zend(); D.onthoud(t.id);
        if (!spel.laatste()) D.haal(spel.volgende()).catch(() => {});
        await wachtOpAntwoorden(spel, geldig);
        if (!geldig()) return;
        spel.sluit(); zend();
        const door = new Promise(r => { H.door = r; });
        if (spel.actief().length < 2) await dempen();    // samen spelen: het nummer speelt door tijdens de uitslag
        await door;                                      // pas verder als de host op Volgende drukt
        if (!geldig()) return;
        await dempen();
        D.weg(t);
        if (!geldig()) return;
        if (spel.laatste()) break;
      }
      if (geldig()) eind();
    } catch (e) {
      if (!geldig()) return;
      spel.lobby(e.message); zend();
    }
  }
  async function startPub() {
    const beurt = ++H.beurt, spel = H.spel, geldig = () => beurt === H.beurt;
    blijfWakker();
    const vragen = kiesVragen(VRAGEN, inst.onderwerp, inst.vragen, lijst("fq_pub"), Math.random);
    if (!vragen.length) { spel.lobby("De vragen zijn niet geladen. Ververs de pagina."); return zend(); }
    spel.start(vragen, inst.vragen, inst.onderwerp || "Van alles wat", false, inst.drank); zend();
    await wacht(2500);                                   // even "Daar gaan we!" in beeld
    while (geldig()) {
      onthoud("fq_pub", vraagSleutel(spel.volgende().q), 3000);
      spel.vraag(); zend();
      await wachtOpAntwoorden(spel, geldig);
      if (!geldig()) return;
      const door = new Promise(r => { H.door = r; });
      spel.sluit(); zend();
      await door;                                        // pas verder als de host op Volgende drukt
      if (!geldig()) return;
      if (spel.laatste()) return eind();
    }
  }
  // ---- Raad de Stad: het spel loopt op zijn eigen klok ----
  async function startStad() {
    const beurt = ++H.beurt, spel = H.spel;
    blijfWakker(); spel.start(inst.steden, inst.stap, inst.gebied, lijst("fq_stad")); zend();
    let vorig = performance.now();
    while (beurt === H.beurt) {
      await wacht(150);
      if (beurt !== H.beurt) return;
      const nu = performance.now();
      if (nu - vorig > 4000) spel.t0 += (nu - vorig) / 1000;   // host-telefoon was even weg: die tijd telt niet
      vorig = nu;
      if (spel.tick()) gewijzigd();
    }
  }
  function gewijzigd() {
    const spel = H.spel;
    if (spel.fase === "einde") return eind();
    if (spel.fase === "onthul") onthoud("fq_stad", spel.stad.naam, 300);
    zend();
  }
  function verder() {
    const spel = H.spel;
    if (!S || S.fase !== spel.fase || S.potje !== spel.potje) return;       // dubbele tik
    spel.verder(); gewijzigd();
  }
  function eind() {
    if (!MEERKEUZE(H.spel.soort)) {
      H.beurt++; H.spel.einde();
      return zend();
    }
    H.beurt++; if (H.geluid) H.geluid.pause(); $("tik").hidden = true;
    if (H.spel.soort === "muziek") for (const t of H.spel.pool) D.weg(t);
    if (!H.spel.ronde) { H.spel.lobby(); zend(); return; }
    H.spel.einde(); zend();
  }

  // ================================================================ deelnemer
  const G = { id: "", naam: "", laatst: 0, n: 0, open: null };
  const meld = m => lijn && lijn.stuur(Object.assign({ id: G.id, naam: G.naam }, m));
  function vanHost(m) {
    if (m.t === "nee" && m.id === G.id) return G.open && G.open(new Error(m.w));
    if (m.t !== "staat" || !(m.n > G.n)) return;         // via de andere dienst al gehad
    const ik = m.s.ikken[G.id];
    G.n = m.n; G.laatst = Date.now();
    if (!ik) return meld({ t: "hoi" });                  // de host kent mij (nog) niet
    if (G.open) G.open();
    const v = Object.assign({}, m.s, { ik, stand: m.s.stand.map(p => Object.assign(p, { ik: p.n === ik.naam })) });
    delete v.ikken; net(""); toon(v);
  }
  async function neemDeel(code, naam) {
    kamer = code; G.naam = naam; G.n = 0;
    G.id = lees("fq_id_" + code) || willekeurig(16, "abcdefghijklmnopqrstuvwxyz0123456789"); bewaar("fq_id_" + code, G.id);
    bewaar("fq_naam", naam); rol = "gast"; sleutel = ""; vorigeFase = "";
    app.innerHTML = '<div class="kaart midden"><span class="emoji">📡</span><p class="groot">Verbinden…</p></div>'; scherm = "verbinden";
    let klok;
    try {
      if (lijn) lijn.sluit();
      lijn = null; lijn = await window.Lijn.open(code, "gast", vanHost, n => { if (n) meld({ t: "hoi" }); });
      await new Promise((ok, mis) => {
        klok = setTimeout(() => mis(new Error(lijn.aantal() ? "Geen quiz gevonden met deze code. Kijk op het scherm van de host." : "Verbinden lukt niet. Is er internet?")), 15000);
        G.open = e => { G.open = null; e ? mis(e) : ok(); };
      });
      blijfWakker(); history.replaceState(null, "", "#" + code);
    } catch (e) {
      G.open = null; rol = null; if (lijn) lijn.sluit(); lijn = null; deelnemen(e.message); $("code").value = code;
    } finally { clearTimeout(klok); }
  }
  setInterval(() => {
    if (rol !== "gast" || scherm !== "spel") return;
    meld({ t: "leef" });
    if (Date.now() - G.laatst > 10000) { net("Geen contact met de host, opnieuw proberen…"); lijn.wek(); }
  }, 4000);

  let P = null, laatsteNr = 0;                            // P = verstuurd, nog niet verwerkt door de host
  function doe(m, k) {
    if (rol === "gast" && (!lijn || !lijn.aantal())) return net("Verbinding kwijt, opnieuw proberen…");
    m.nr = laatsteNr = Math.max(laatsteNr + 1, Date.now());
    P = { nr: m.nr, m, k, fase: S.fase, t: performance.now() };
    if (rol === "host") verwerk("host", m); else meld(m);
    if (P && P.k) A.toon(Object.assign({}, S, { rest: null }), true);
  }
  const A = window.Schermen({ app, esc, inst, doe, hostKnoppen, hoekqr, confetti, qr, samenvatting, kamer: () => kamer, isHost: () => rol === "host" });
  function kies(k) {
    if (!S || S.fase !== "vraag" || rondeStart.keuze !== null || !S.ik) return;
    const ms = klok();
    if (rol === "host") { if (H.spel.antwoord("host", S.potje, S.ronde, k, ms)) { rondeStart.keuze = k; sleutel = ""; zend(); } return; }
    if (!lijn || !lijn.aantal()) return net("Verbinding kwijt, opnieuw proberen…");
    meld({ t: "antwoord", potje: S.potje, ronde: S.ronde, keuze: k, ms });
    rondeStart.keuze = k; rondeStart.ms = ms; teken();
    const t = $("teller"); if (t) t.textContent = `${S.klaar} van ${S.aantal} hebben geantwoord`;
  }

  // ================================================================ bediening
  const acties = {
    host: () => hostInstellen(), deelnemen: () => deelnemen(), terug: () => { history.replaceState(null, "", location.pathname); begin(); },
    start: () => { if (["lobby", "einde"].includes(H.spel.fase)) ({ muziek: start, pub: startPub, stad: startStad })[H.spel.soort](); },
    wijzig: () => hostInstellen(), opnieuw: () => { H.spel.lobby(); zend(); hostInstellen(); },
    door: b => { if (!MEERKEUZE(H.spel.soort)) return verder(); b.disabled = true; if (H.door) H.door(); },
    stop: () => { if (confirm("Spel stoppen voor iedereen?")) { if (H.door) H.door(); eind(); } },
    deel: async b => {
      try { if (navigator.share) await navigator.share({ title: "Johans Quiz", text: "Doe mee met Johans Quiz!", url: link() }); else { await navigator.clipboard.writeText(link()); b.textContent = "Link gekopieerd"; } } catch (e) { /* geannuleerd */ }
    }
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.a) return acties[b.dataset.a](b);
    if (b.dataset.s) return A.klik(b);
    if (b.dataset.i) {
      const n = b.dataset.i, w = b.dataset.w;
      if (n === "spel") { inst.mee = $("hmee").checked; const nm = $("naam").value; inst.spel = w; hostInstellen(); $("naam").value = nm; return; }
      inst[n] = typeof inst[n] === "number" ? +w : w; for (const x of b.parentNode.children) x.setAttribute("aria-pressed", x === b);
      return;
    }
    if (b.dataset.k) return kies(+b.dataset.k);
    if (b.dataset.g || b.dataset.r) {
      for (const x of b.parentNode.children) x.setAttribute("aria-pressed", x === b);
      if (b.dataset.g) { inst.genre = D.GENRES[+b.dataset.g][1]; inst.artiest = ""; $("artiest").value = ""; } else inst.rondes = +b.dataset.r;
    }
  });
  app.addEventListener("change", e => { if (e.target.id === "hmee") $("hnaam").hidden = !e.target.checked; if (e.target.id === "hdrank") inst.drank = e.target.checked; });
  app.addEventListener("input", e => { if (e.target.id === "gok") A.typ(); if (e.target.id === "artiest") for (const x of $("genres").children) x.setAttribute("aria-pressed", !e.target.value.trim() && D.GENRES[+x.dataset.g][1] === inst.genre); });
  app.addEventListener("submit", async e => {
    e.preventDefault();
    if (e.target.id === "raad") return A.verstuur();
    if (e.target.id === "mee") {
      const c = $("code").value.trim().toUpperCase(), n = $("naam").value.trim();
      if (!/^[A-Z]{5}$/.test(c)) return deelnemen("De code bestaat uit 5 letters.");
      return neemDeel(c, n);
    }
    const n = $("naam").value.trim();
    inst.mee = $("hmee").checked; if ($("artiest")) inst.artiest = $("artiest").value.trim();
    bewaar("fq_spel", inst.spel);
    bewaar("fq_mee", inst.mee ? "ja" : "nee"); if (n) bewaar("fq_naam", n);
    if (inst.mee && !n) return hostInstellen("Vul je naam in.");
    if (!H.spel) {
      e.target.querySelector(".knop").disabled = true;
      try { H.spel = new KLAS[inst.spel](); await maakKamer(); } catch (x) { H.spel = null; return hostInstellen(x.message); }
    }
    if (H.spel.soort !== inst.spel) H.spel = new KLAS[inst.spel]({ vorig: H.spel });
    rol = "host"; H.spel.spelers.delete("host");
    if (inst.mee) H.spel.meedoen("host", n);
    scherm = "spel"; sleutel = ""; zend(); blijfWakker();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !rol) return;
    blijfWakker();
    if (lijn) lijn.wek();
    if (rol === "gast") meld({ t: "leef" });
  });
  addEventListener("beforeunload", e => { if (rol === "host" && H.gezien.size) e.preventDefault(); });
  addEventListener("hashchange", () => { if (!rol) deelnemen(); });

  // Nieuwe versie online? Dan zelf verversen, maar nooit tijdens een spel. Per versie één poging, anders blijft hij bezig.
  const VERSIE = (document.currentScript.src.match(/\?v=(\w+)/) || [])[1];
  async function versieCheck() {
    if (rol || !VERSIE || scherm !== "begin") return;
    try {
      const v = ((await (await fetch(location.pathname, { cache: "no-store" })).text()).match(/app\.js\?v=(\w+)/) || [])[1];
      if (!v || v === VERSIE || rol || scherm !== "begin" || sessionStorage.getItem("fq_versie") === v) return;
      sessionStorage.setItem("fq_versie", v); location.reload();
    } catch (e) { /* geen internet: gewoon verder met deze versie */ }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") versieCheck(); });

  requestAnimationFrame(tijdLus);
  if (location.hash.length > 1) deelnemen(); else begin();
  versieCheck();
})();
