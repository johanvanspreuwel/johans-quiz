/* Berichten tussen de telefoons via openbare MQTT-diensten (alleen doorgeven, niets wordt bewaard).
   Alles gaat tegelijk over meerdere diensten: er mag er dus een uitvallen. De inhoud is versleuteld met de spelcode. */
(function (root) {
  "use strict";
  const DIENSTEN = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  const enc = new TextEncoder(), dec = new TextDecoder();
  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function pakket(kop, delen) {
    let n = delen.reduce((a, d) => a + d.length, 0); const len = [];
    do { let b = n & 127; n >>= 7; len.push(n ? b | 128 : b); } while (n);
    const uit = new Uint8Array(1 + len.length + delen.reduce((a, d) => a + d.length, 0));
    uit[0] = kop; uit.set(len, 1); let o = 1 + len.length;
    for (const d of delen) { uit.set(d, o); o += d.length; }
    return uit;
  }

  class Dienst {
    constructor(url, topic, bij, status) { Object.assign(this, { url, topic, bij, status, aan: false, dicht: false, poging: 0 }); this.open(); }
    open() {
      if (this.dicht) return;
      clearTimeout(this.her); this.buf = new Uint8Array(0);
      let ws; try { ws = new WebSocket(this.url, "mqtt"); } catch (e) { return this.straks(); }
      this.ws = ws; ws.binaryType = "arraybuffer"; this.gehoord = Date.now();
      ws.onopen = () => ws.send(pakket(0x10, [str("MQTT"), [4, 2, 0, 30], str("mq" + Math.random().toString(36).slice(2, 14))]));
      ws.onmessage = e => { if (ws === this.ws) this.lees(new Uint8Array(e.data)); };
      ws.onclose = ws.onerror = () => { if (ws === this.ws) this.straks(); };
    }
    straks() {
      const w = this.ws; this.ws = null; if (w) try { w.close(); } catch (e) { /* al dicht */ }
      if (this.aan) { this.aan = false; this.status(); }
      clearTimeout(this.her); if (!this.dicht) this.her = setTimeout(() => this.open(), Math.min(15000, 1000 * 2 ** this.poging++));
    }
    lees(d) {
      this.gehoord = Date.now();
      const b = new Uint8Array(this.buf.length + d.length); b.set(this.buf); b.set(d, this.buf.length);
      let i = 0;
      while (i + 2 <= b.length) {
        let n = 0, s = 0, j = i + 1, x;
        do { if (j >= b.length) { this.buf = b.slice(i); return; } x = b[j++]; n |= (x & 127) << s; s += 7; } while (x & 128);
        if (j + n > b.length) break;
        const type = b[i] >> 4, p = b.subarray(j, j + n); i = j + n;
        if (type === 2) { if (p[1] !== 0) return this.straks(); this.ws.send(pakket(0x82, [[0, 1], str(this.topic), [0]])); }
        else if (type === 9) { this.aan = true; this.poging = 0; this.status(); }
        else if (type === 3) this.bij(p.slice(2 + (p[0] << 8 | p[1])));      // QoS 0: na het onderwerp meteen de inhoud
      }
      this.buf = b.slice(i);
    }
    stuur(topic, data) { if (this.aan && this.ws && this.ws.readyState === 1) this.ws.send(pakket(0x30, [str(topic), data])); }
    leef() {
      if (this.dicht) return;
      if (this.ws && Date.now() - this.gehoord > 25000) return this.straks();       // stil gevallen (telefoon sliep)
      if (this.aan && this.ws.readyState === 1) this.ws.send(pakket(0xc0, []));
    }
    wek() { if (!this.ws || this.ws.readyState > 1 || Date.now() - this.gehoord > 25000) { this.poging = 0; this.straks(); clearTimeout(this.her); this.open(); } }
  }

  /** Lijn.open(code, "host"|"gast", bijBericht, bijStatus): host hoort de gasten, gasten horen de host. */
  class Lijn {
    static async open(code, rol, bij, status, diensten) {
      const l = new Lijn(), h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("musicquiz-kamer|" + code)));
      const naam = "musicquiz-thuis/" + [...h.slice(0, 12)].map(x => x.toString(16).padStart(2, "0")).join("");
      l.sleutel = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("musicquiz-sleutel|" + code)), "AES-GCM", false, ["encrypt", "decrypt"]);
      l.naar = naam + (rol === "host" ? "/s" : "/h");
      const krijg = async d => {
        let m; try { m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(0, 12) }, l.sleutel, d.slice(12)))); } catch (e) { return; }
        if (m && typeof m === "object") bij(m);
      };
      l.d = (diensten || DIENSTEN).map(u => new Dienst(u, naam + (rol === "host" ? "/h" : "/s"), krijg, () => status && status(l.aantal())));
      l.klok = setInterval(() => l.d.forEach(x => x.leef()), 10000);
      return l;
    }
    aantal() { return this.d ? this.d.filter(x => x.aan).length : 0; }
    async stuur(m) {
      const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.sleutel, enc.encode(JSON.stringify(m))));
      const p = new Uint8Array(12 + c.length); p.set(iv); p.set(c, 12);
      for (const x of this.d) x.stuur(this.naar, p);
    }
    wek() { this.d.forEach(x => x.wek()); }
    sluit() { clearInterval(this.klok); for (const x of this.d) { x.dicht = true; clearTimeout(x.her); const w = x.ws; x.ws = null; if (w) w.close(); } }
  }
  root.Lijn = Lijn; Lijn.DIENSTEN = DIENSTEN;
  if (typeof module !== "undefined") module.exports = Lijn;
})(typeof window !== "undefined" ? window : globalThis);
