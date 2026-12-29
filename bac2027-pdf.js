// ==================== PDF « OBJECTIF BAC 2027 » (v57, visionneuse v58) ====================
// Fabrique de vrais fichiers PDF (texte net, accents et symboles de maths) directement sur l'appareil de l'élève.
// Rien n'est envoyé nulle part : le PDF est construit à partir de ce que le serveur a déjà renvoyé à cet élève
// (sans Pass : le serveur ne renvoie rien, aucun PDF). Chargé à la demande par bac2027.js (bouton « Télécharger en PDF »).
// v58 : MBPDF.view() montre les pages dans le site (dessinées sur des canvas à partir des mêmes instructions que le fichier PDF),
// sans dépendre du lecteur PDF du navigateur (Chrome Android n'affiche pas un PDF dans une page).
// Polices : fonts/mb-regular.ttf et fonts/mb-bold.ttf (DejaVu Sans Condensed, réduites) + fonts/mb-fonts.json (largeurs).
"use strict";
const MBPDF = (function () {
  const W = 595.28, H = 841.89, MX = 46, MB = 54, MT = 56;
  const COL = {
    em: [0.043, 0.42, 0.31], dark: [0.1, 0.16, 0.14], gray: [0.36, 0.42, 0.4], gold: [0.78, 0.59, 0.18], white: [1, 1, 1],
    soft: [0.953, 0.973, 0.961], head: [0.89, 0.945, 0.917], line: [0.79, 0.84, 0.81], warn: [1, 0.968, 0.878], warnBar: [0.85, 0.62, 0.1],
    p1: [0.75, 0.15, 0.15], p2: [0.8, 0.43, 0.05], p3: [0.5, 0.42, 0.1], p4: [0.4, 0.45, 0.43]
  };
  const f2 = n => n.toFixed(2).replace(/\.?0+$/, "");
  const col = c => c.map(f2).join(" ");

  // ---------- polices ----------
  let fontsPromise = null;
  function loadFonts(base) {
    if (!fontsPromise) {
      const get = (u, kind) => fetch(base + u).then(r => { if (!r.ok) throw new Error(u + " " + r.status); return r[kind](); });
      fontsPromise = Promise.all([get("fonts/mb-fonts.json", "json"), get("fonts/mb-regular.ttf", "arrayBuffer"), get("fonts/mb-bold.ttf", "arrayBuffer")]).then(([meta, reg, bold]) => {
        const mk = (key, buf, res) => {
          const m = meta[key], map = new Map();
          m.g.forEach(e => map.set(e[0], [e[1], e[2]]));
          return { key, m, map, raw: new Uint8Array(buf), res };
        };
        return { reg: mk("regular", reg, "F1"), bold: mk("bold", bold, "F2") };
      }).catch(e => { fontsPromise = null; throw e; });
    }
    return fontsPromise;
  }
  // Caractère -> [numéro de glyphe, largeur sur 1000]. Espaces insécables = espace ; caractère absent de la police = « ? ».
  function glyph(font, cp) {
    if (cp === 0xa0 || cp === 0x202f || cp === 0x2009 || cp === 0x2007 || cp === 0x2002 || cp === 0x2003) cp = 0x20;
    else if (cp === 0x2011) cp = 0x2d;
    else if (cp === 0x9) cp = 0x20;
    let e = font.map.get(cp);
    if (!e) {
      if (cp < 0x20 || cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0xfe0f || cp === 0xfeff) return null;
      e = font.map.get(0x3f);
    }
    return e ? { gid: e[0], w: e[1], cp } : null;
  }
  function strWidth(font, s, size) {
    let w = 0;
    for (const ch of s) { const g = glyph(font, ch.codePointAt(0)); if (g) w += g.w; }
    return w * size / 1000;
  }

  // ---------- texte : mots, lignes ----------
  // runs : [{ t: "texte", b: gras }]. On ne coupe qu'aux espaces ordinaires (les insécables restent collés).
  function inlineRuns(text) {
    const out = [];
    String(text == null ? "" : text).replace(/\t/g, " ").split(/\*\*(.+?)\*\*/).forEach((t, i) => { if (t) out.push({ t, b: i % 2 === 1 }); });
    return out;
  }
  function wrap(F, runs, size, maxW) {
    const sw = strWidth(F.reg, " ", size);
    const words = [];
    let cur = null;
    runs.forEach(r => {
      String(r.t).split(/( +)/).forEach(p => {
        if (p === "") return;
        if (p[0] === " ") { cur = null; if (words.length) words[words.length - 1].sp = true; return; }
        if (!cur) { cur = { parts: [], w: 0, sp: false }; words.push(cur); }
        const w = strWidth(r.b ? F.bold : F.reg, p, size);
        cur.parts.push({ s: p, b: r.b, w });
        cur.w += w;
      });
    });
    const lines = [];
    let line = { items: [], w: 0 };
    const flush = () => { lines.push(line); line = { items: [], w: 0 }; };
    words.forEach(wd => {
      const lead = line.items.length ? sw : 0;
      if (line.items.length && line.w + lead + wd.w > maxW) flush();
      if (wd.w > maxW) {
        // mot plus long que la ligne : on le coupe lettre par lettre
        wd.parts.forEach(pt => {
          for (const ch of pt.s) {
            const cw = strWidth(pt.b ? F.bold : F.reg, ch, size);
            if (line.items.length && line.w + cw > maxW) flush();
            line.items.push({ s: ch, b: pt.b }); line.w += cw;
          }
        });
      } else {
        if (line.items.length) { line.items.push({ s: " ", b: false }); line.w += sw; }
        wd.parts.forEach(pt => line.items.push({ s: pt.s, b: pt.b }));
        line.w += wd.w;
      }
    });
    if (line.items.length || !lines.length) lines.push(line);
    return lines;
  }
  function lineWidth(F, items, size) {
    return items.reduce((a, it) => a + strWidth(it.b ? F.bold : F.reg, it.s, size), 0);
  }

  // ---------- mini-balisage des sujets (même règles que le site) ----------
  function parseRich(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const out = [];
    let para = [], list = [], table = [];
    const flushPara = () => { if (para.length) { out.push({ k: "p", lines: para }); para = []; } };
    const flushList = () => { if (list.length) { out.push({ k: "ul", items: list }); list = []; } };
    const flushTable = () => {
      if (!table.length) return;
      const rows = table.map(l => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim()));
      out.push({ k: "table", rows: rows.filter((r, i) => !(i === 1 && r.every(c => /^:?-{2,}:?$/.test(c)))) });
      table = [];
    };
    lines.forEach(raw => {
      const line = raw.replace(/\s+$/, "");
      if (/^\|/.test(line)) { flushPara(); flushList(); table.push(line); return; }
      flushTable();
      if (/^- /.test(line)) { flushPara(); list.push(line.slice(2)); return; }
      flushList();
      if (/^## /.test(line)) { flushPara(); out.push({ k: "h", t: line.slice(3) }); return; }
      if (!line.trim()) { flushPara(); return; }
      para.push(line);
    });
    flushPara(); flushList(); flushTable();
    return out;
  }
  const isNum = c => /^[−-]?[\d\u00a0 ]+([,.]\d+)?(\u00a0?(F|%|‰))?$/.test(c);

  // ---------- document ----------
  class Doc {
    constructor(F, title, shortTitle) {
      this.F = F; this.title = title; this.shortTitle = shortTitle;
      this.pages = []; this.used = { F1: new Map(), F2: new Map() };
      this.newPage();
    }
    get ops() { return this._cur || this.pages[this.pages.length - 1]; }
    newPage() {
      this.pages.push([]);
      this.y = H - MT;
    }
    ensure(h) { if (this.y - h < MB) this.newPage(); }
    skip(h) { this.y -= h; }
    // texte d'une ligne (items : [{s,b}]) ; align : "l" | "r" | "c" dans [x, x+w]
    drawLine(items, x, base, size, color, align, w) {
      const F = this.F;
      if (align === "r" || align === "c") {
        const lw = lineWidth(F, items, size);
        x = align === "r" ? x + w - lw : x + (w - lw) / 2;
      }
      let seg = null;
      const out = [];
      const emit = () => {
        if (!seg || !seg.hex) return;
        out.push(`${col(color)} rg BT /${seg.font.res} ${f2(size)} Tf ${f2(seg.x)} ${f2(base)} Td <${seg.hex}> Tj ET`);
      };
      let cx = x;
      items.forEach(it => {
        const font = it.b ? F.bold : F.reg;
        if (!seg || seg.font !== font) { emit(); seg = { font, x: cx, hex: "" }; }
        const used = this.used[font.res];
        for (const ch of it.s) {
          const g = glyph(font, ch.codePointAt(0));
          if (!g) continue;
          if (!used.has(g.gid)) used.set(g.gid, g.cp);
          seg.hex += g.gid.toString(16).padStart(4, "0");
          cx += g.w * size / 1000;
        }
      });
      emit();
      this.ops.push(out.join("\n"));
    }
    rect(x, y, w, h, fill) { this.ops.push(`${col(fill)} rg ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re f`); }
    frame(x, y, w, h, stroke, lw) { this.ops.push(`${col(stroke)} RG ${f2(lw || 0.5)} w ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re S`); }
    hline(x1, x2, y, stroke, lw) { this.ops.push(`${col(stroke)} RG ${f2(lw || 0.5)} w ${f2(x1)} ${f2(y)} m ${f2(x2)} ${f2(y)} l S`); }

    // Paragraphe (runs), avec retrait et saut de page automatique.
    para(runs, o) {
      o = o || {};
      const size = o.size || 10.5, lh = size * (o.lh || 1.42), x = MX + (o.indent || 0), maxW = (o.width || (W - 2 * MX)) - (o.indent || 0);
      const color = o.color || COL.dark;
      wrap(this.F, runs, size, maxW).forEach(ln => {
        this.ensure(lh);
        this.drawLine(ln.items.map(it => o.bold ? { s: it.s, b: true } : it), x, this.y - lh + size * 0.3, size, color, o.align || "l", maxW);
        this.y -= lh;
      });
      this.y -= (o.after == null ? 4 : o.after);
    }
    text(str, o) { this.para(o && o.raw ? [{ t: str, b: !!(o && o.bold) }] : inlineRuns(str), o); }
    h2(str) {
      this.ensure(60); this.y -= 8;
      this.para([{ t: str, b: true }], { size: 14, color: COL.em, after: 2 });
      this.hline(MX, MX + 38, this.y + 1, COL.gold, 2); this.y -= 8;
    }
    h3(str, o) {
      this.ensure(46); this.y -= 4;
      this.para([{ t: str, b: true }], Object.assign({ size: 11.5, color: COL.dark, after: 3 }, o || {}));
    }
    bullets(items, o) {
      o = o || {};
      const size = o.size || 10.5, lh = size * 1.42, ind = 14, x = MX + (o.indent || 0), maxW = W - 2 * MX - (o.indent || 0) - ind;
      items.forEach(t => {
        wrap(this.F, inlineRuns(t), size, maxW).forEach((ln, i) => {
          this.ensure(lh);
          const base = this.y - lh + size * 0.3;
          if (i === 0) this.drawLine([{ s: "•", b: true }], x + 3, base, size, COL.em, "l");
          this.drawLine(ln.items, x + ind, base, size, COL.dark, "l");
          this.y -= lh;
        });
        this.y -= 1.5;
      });
      this.y -= 3;
    }
    box(runsList, o) {
      o = o || {};
      const size = o.size || 9.5, lh = size * 1.42, pad = 9, maxW = W - 2 * MX - 2 * pad - 4;
      const lines = [];
      runsList.forEach(runs => wrap(this.F, runs, size, maxW).forEach(l => lines.push(l)));
      const h = lines.length * lh + 2 * pad;
      this.ensure(h + 4);
      const top = this.y;
      this.rect(MX, top - h, W - 2 * MX, h, o.bg || COL.warn);
      this.rect(MX, top - h, 3.5, h, o.bar || COL.warnBar);
      lines.forEach((ln, i) => this.drawLine(ln.items, MX + pad + 4, top - pad - (i + 1) * lh + size * 0.3, size, COL.dark, "l"));
      this.y = top - h - 8;
    }
    table(rows) {
      const F = this.F, size = 9, lh = size * 1.38, padX = 5, padY = 3.5, avail = W - 2 * MX;
      const n = Math.max(...rows.map(r => r.length));
      rows = rows.map(r => { const c = r.slice(); while (c.length < n) c.push(""); return c; });
      const runsOf = (c, hdr) => inlineRuns(c).map(r => ({ t: r.t, b: r.b || hdr }));
      const nat = new Array(n).fill(0), min = new Array(n).fill(0), numCol = new Array(n).fill(rows.length > 1);
      rows.forEach((r, ri) => r.forEach((c, ci) => {
        const hdr = ri === 0, rs = runsOf(c, hdr);
        let w = 0; rs.forEach(x => { w += strWidth(x.b ? F.bold : F.reg, x.t, size); });
        nat[ci] = Math.max(nat[ci], w + 2 * padX);
        String(c).replace(/\*\*/g, "").split(/ +/).forEach(word => { min[ci] = Math.max(min[ci], strWidth(hdr ? F.bold : F.reg, word, size) + 2 * padX); });
        if (ri > 0 && c && !isNum(c.replace(/\*\*/g, ""))) numCol[ci] = false;
      }));
      let widths;
      const sumNat = nat.reduce((a, b) => a + b, 0), sumMin = min.reduce((a, b) => a + b, 0);
      if (sumNat <= avail) widths = nat.map(w => w + (avail - sumNat) / n);
      else if (sumMin >= avail) widths = min.map(w => w * avail / sumMin);
      else { const room = avail - sumMin, want = sumNat - sumMin; widths = min.map((m, i) => m + (nat[i] - m) * room / want); }
      const prep = rows.map((r, ri) => {
        const cells = r.map((c, ci) => wrap(F, runsOf(c, ri === 0), size, widths[ci] - 2 * padX));
        return { cells, h: Math.max(...cells.map(l => l.length)) * lh + 2 * padY };
      });
      const drawRow = (pr, ri, hdr) => {
        const top = this.y;
        let x = MX;
        pr.cells.forEach((lines, ci) => {
          if (hdr) this.rect(x, top - pr.h, widths[ci], pr.h, COL.head);
          else if (ri % 2 === 0) this.rect(x, top - pr.h, widths[ci], pr.h, COL.soft);
          this.frame(x, top - pr.h, widths[ci], pr.h, COL.line, 0.5);
          const align = numCol[ci] && (ri > 0 || rows.slice(1).some(r => r[ci])) ? "r" : "l";
          lines.forEach((ln, li) => this.drawLine(ln.items, x + padX, top - padY - (li + 1) * lh + size * 0.3, size, hdr ? COL.em : COL.dark, align, widths[ci] - 2 * padX));
          x += widths[ci];
        });
        this.y = top - pr.h;
      };
      this.y -= 2;
      prep.forEach((pr, ri) => {
        if (this.y - pr.h < MB || (ri === 0 && this.y - pr.h - (prep[1] ? prep[1].h : 0) < MB)) {
          this.newPage();
          if (ri > 0) drawRow(prep[0], 0, true);
        }
        drawRow(pr, ri, ri === 0);
      });
      this.y -= 9;
    }
    rich(text, o) {
      const blocks = parseRich(text);
      blocks.forEach((b, i) => {
        // un titre ou une phrase qui annonce un tableau reste avec lui (pas seul en bas de page)
        if ((b.k === "h" || b.k === "p") && blocks[i + 1] && blocks[i + 1].k === "table") this.ensure(78);
        if (b.k === "h") this.h3(b.t, { size: 11 });
        else if (b.k === "p") b.lines.forEach((l, i) => this.text(l, Object.assign({}, o, { after: i === b.lines.length - 1 ? 5 : 1 })));
        else if (b.k === "ul") this.bullets(b.items, o);
        else if (b.k === "table") this.table(b.rows);
      });
    }
    // Bandeau de la première page.
    cover(kicker, title, subtitle) {
      const bh = 52;
      this.rect(0, H - bh, W, bh, COL.em);
      this.rect(0, H - bh - 3, W, 3, COL.gold);
      this.drawLine([{ s: "MON BAC", b: true }], MX, H - 34, 19, COL.gold, "l");
      this.drawLine([{ s: kicker, b: false }], MX, H - 33, 9.5, COL.white, "r", W - 2 * MX);
      this.y = H - bh - 26;
      this.para([{ t: title, b: true }], { size: 20, color: COL.em, lh: 1.22, after: 3 });
      if (subtitle) this.para([{ t: subtitle, b: false }], { size: 10.5, color: COL.gray, after: 8 });
    }
    // Pieds de page et en-têtes, quand on connaît le nombre de pages.
    decorate() {
      const n = this.pages.length;
      this.pages.forEach((ops, i) => {
        this._cur = ops; // on écrit dans la page i
        this.hline(MX, W - MX, 38, COL.line, 0.5);
        this.drawLine([{ s: "MON BAC · mon-bac.site · usage personnel, ne pas diffuser", b: false }], MX, 26, 7.8, COL.gray, "l");
        this.drawLine([{ s: `Page ${i + 1} / ${n}`, b: false }], MX, 26, 7.8, COL.gray, "r", W - 2 * MX);
        if (i > 0) {
          this.drawLine([{ s: "MON BAC · Objectif BAC 2027", b: true }], MX, H - 30, 8, COL.em, "l");
          this.drawLine([{ s: this.shortTitle, b: false }], MX, H - 30, 8, COL.gray, "r", W - 2 * MX);
          this.hline(MX, W - MX, H - 36, COL.line, 0.5);
        }
      });
      this._cur = null;
    }
  }

  // ---------- écriture du fichier PDF ----------
  const enc = new TextEncoder();
  const b = s => enc.encode(s);
  async function deflate(u8) {
    if (typeof CompressionStream === "undefined") return null;
    const cs = new CompressionStream("deflate"), w = cs.writable.getWriter();
    w.write(u8); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }
  const hex16 = n => n.toString(16).padStart(4, "0");
  function utf16hex(s) {
    let h = "FEFF";
    for (let i = 0; i < s.length; i++) h += hex16(s.charCodeAt(i));
    return `<${h}>`;
  }
  function toUnicodeCMap(used) {
    const ents = [...used.entries()].sort((a, c) => a[0] - c[0]);
    const lines = [];
    for (let i = 0; i < ents.length; i += 100) {
      const chunk = ents.slice(i, i + 100);
      lines.push(`${chunk.length} beginbfchar`);
      chunk.forEach(([gid, cp]) => {
        let u;
        if (cp > 0xffff) { const c = cp - 0x10000; u = hex16(0xd800 + (c >> 10)) + hex16(0xdc00 + (c & 0x3ff)); } else u = hex16(cp);
        lines.push(`<${hex16(gid)}> <${u}>`);
      });
      lines.push("endbfchar");
    }
    return "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n"
      + lines.join("\n") + "\nendcmap CMapName currentdict /CMap defineresource pop end end";
  }

  async function serialize(doc, meta) {
    const F = doc.F;
    const objs = []; // { head: string, stream: Uint8Array|null }
    const add = (head, stream) => { objs.push({ head, stream: stream || null }); return objs.length; };
    const stream = async (dict, bytes, compress) => {
      let data = bytes, filt = "";
      if (compress) { const z = await deflate(bytes); if (z && z.length < bytes.length) { data = z; filt = " /Filter /FlateDecode"; } }
      return add(`<< ${dict}${filt} /Length ${data.length} >>`, data);
    };
    // 1 catalogue, 2 pages, 3 info (remplis à la fin)
    add("", null); add("", null); add("", null);
    const fontObjs = {};
    for (const font of [F.reg, F.bold]) {
      const used = doc.used[font.res];
      const tag = (font.key === "regular" ? "MBREG" : "MBBLD") + "+";
      const ttf = await stream(`/Length1 ${font.raw.length}`, font.raw, true);
      const desc = add(`<< /Type /FontDescriptor /FontName /${tag}DejaVuSansCondensed /Flags 4 /FontBBox [${font.m.bbox.join(" ")}] /ItalicAngle 0 /Ascent ${font.m.asc} /Descent ${font.m.desc} /CapHeight ${font.m.cap} /StemV 90 /FontFile2 ${ttf} 0 R >>`);
      const widths = [...used.keys()].sort((x, y) => x - y).map(g => {
        let w = font.m.notdefW;
        if (g !== 0) { for (const e of font.map.values()) if (e[0] === g) { w = e[1]; break; } }
        return `${g} [${w}]`;
      }).join(" ");
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${tag}DejaVuSansCondensed /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW ${font.m.notdefW} /W [${widths}] /CIDToGIDMap /Identity >>`);
      const tu = await stream("", b(toUnicodeCMap(used)), true);
      fontObjs[font.res] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${tag}DejaVuSansCondensed /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
    }
    const pageIds = [];
    const pagesObjNum = 2;
    for (const ops of doc.pages) {
      const cont = await stream("", b(ops.join("\n")), true);
      pageIds.push(add(`<< /Type /Page /Parent ${pagesObjNum} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${fontObjs.F1} 0 R /F2 ${fontObjs.F2} 0 R >> >> /Contents ${cont} 0 R >>`));
    }
    objs[0].head = "<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) >>";
    objs[1].head = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(i => i + " 0 R").join(" ")}] >>`;
    const now = new Date();
    const d = `D:${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}00`;
    objs[2].head = `<< /Title ${utf16hex(meta.title)} /Author ${utf16hex("MON BAC")} /Subject ${utf16hex(meta.subject || "")} /Creator ${utf16hex("MON BAC · mon-bac.site")} /CreationDate (${d}) >>`;
    const chunks = [b("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n")];
    let off = chunks[0].length;
    const offsets = [];
    objs.forEach((o, i) => {
      offsets.push(off);
      const head = b(`${i + 1} 0 obj\n${o.head}\n`);
      chunks.push(head); off += head.length;
      if (o.stream) {
        const a = b("stream\n"), z = b("\nendstream\n");
        chunks.push(a, o.stream, z); off += a.length + o.stream.length + z.length;
      }
      const e = b("endobj\n"); chunks.push(e); off += e.length;
    });
    const xref = ["xref", `0 ${objs.length + 1}`, "0000000000 65535 f "];
    offsets.forEach(o => xref.push(String(o).padStart(10, "0") + " 00000 n "));
    chunks.push(b(xref.join("\n") + `\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${off}\n%%EOF\n`));
    return new Blob(chunks, { type: "application/pdf" });
  }

  // ---------- contenus Objectif BAC 2027 ----------
  const PRIO = { prioritaire: ["À réviser en priorité", COL.p1], important: ["À bien connaître", COL.p2], possible: ["Peut tomber", COL.p3], ancien: ["Pas vu dans les sujets récents", COL.p4] };
  function chapterBlock(doc, r, c) {
    const prio = PRIO[c.priorite] || PRIO.possible, nbR = r.nb_recents;
    const freq = c.priorite === "ancien"
      ? `Dernière fois dans les sujets lus : ${c.derniere} · ${c.tombe} fois sur ${r.nb_sujets} sujets`
      : `Tombé ${c.tombe_recent} fois sur ${nbR} sujets récents · ${c.tombe} sur ${r.nb_sujets} au total`;
    doc.ensure(78); doc.y -= 6;
    const top = doc.y;
    doc.rect(MX, top - 20, 20, 20, COL.em);
    doc.drawLine([{ s: String(c.rang), b: true }], MX, top - 14, 10.5, COL.white, "c", 20);
    doc.para([{ t: c.titre, b: true }], { size: 12, indent: 28, lh: 1.25, after: 1 });
    doc.para([{ t: prio[0], b: true }], { size: 9, indent: 28, color: prio[1], after: 0 });
    doc.para([{ t: freq, b: false }], { size: 9, indent: 28, color: COL.gray, after: 5 });
    doc.para([{ t: "Ce que le sujet demande", b: true }], { size: 10, color: COL.em, after: 1 });
    doc.text(String(c.demande || ""), { raw: true, size: 10.2, after: 5 });
    doc.para([{ t: "À retenir", b: true }], { size: 10, color: COL.em, after: 1 });
    doc.bullets(String(c.retenir || "").split("\n").filter(Boolean), { size: 10.2 });
    const years = (c.annees || []).slice().sort((x, y) => y - x);
    if (years.length) doc.para([{ t: "Sujets où il est tombé : ", b: true }, { t: years.join(", "), b: false }], { size: 9, color: COL.gray, after: 4 });
    doc.hline(MX, W - MX, doc.y + 2, COL.line, 0.5); doc.y -= 4;
  }
  function sujetHeader(doc, s, withKicker) {
    const probable = s.genre === "probable";
    doc.h3(`Sujet d'entraînement n° ${s.rang} : ${s.titre}`, { size: withKicker ? 13 : 12, color: COL.em });
    const meta = [s.duree, s.coef ? `coefficient ${s.coef}` : ""].filter(Boolean).join(" · ");
    doc.para([{ t: (probable ? "Sujet probable" : "Sujet type") + (meta ? " · " + meta : ""), b: true }], { size: 9.5, color: COL.p2, after: 1 });
    if (s.themes) doc.para([{ t: "Thèmes : " + s.themes, b: false }], { size: 9.5, color: COL.gray, after: 6 });
  }
  // v99 : part = "enonce" (énoncé seul), "corrige" (corrigé seul) ; sans part, énoncé puis corrigé (PDF d'une matière entière).
  function sujetBody(doc, s, part) {
    if (part !== "corrige") {
      doc.h2("Énoncé");
      doc.rich(s.enonce);
    }
    if (!part) doc.newPage();
    if (part !== "enonce") {
      doc.h2("Corrigé");
      doc.rich(s.corrige);
    }
  }
  function noteBox(doc, r, extra) {
    const list = [];
    if (extra) list.push([{ t: extra, b: true }]);
    if (r.note) list.push(inlineRuns(r.note));
    if (list.length) { doc.y -= 4; doc.box(list); }
  }
  function slug(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  async function build(base, make, filename, meta) {
    const F = await loadFonts(base);
    const doc = new Doc(F, meta.title, meta.short);
    make(doc);
    doc.decorate();
    const blob = await serialize(doc, meta);
    return { blob, filename, pages: doc.pages.length, ops: doc.pages, F, title: meta.title, short: meta.short };
  }

  // Un sujet d'entraînement. v99 : part = "enonce" (PDF de l'énoncé seul) ou "corrige" (PDF du corrigé seul) ; sans part, énoncé puis corrigé sur une nouvelle page.
  function sujetPdf(base, r, s, part) {
    part = part === "enonce" || part === "corrige" ? part : "";
    const name = `${r.serie} · ${r.subject}`;
    const partLabel = part === "enonce" ? "Énoncé" : (part === "corrige" ? "Corrigé" : "");
    const partFile = part === "enonce" ? "_Enonce" : (part === "corrige" ? "_Corrige" : "");
    const partNote = part === "enonce"
      ? "Sujet construit par MON BAC pour t'entraîner : ce n'est pas le sujet du Bac et rien ne garantit qu'il tombe."
      : (part === "corrige" ? "Corrigé rédigé par MON BAC pour t'aider à réviser. Ce n'est pas le barème officiel du CNECE." : "");
    return build(base, doc => {
      doc.cover(`Objectif BAC 2027 · série ${r.serie}`, `Sujet d'entraînement n° ${s.rang}${partLabel ? " · " + partLabel : ""}`, `${name} : ${s.titre}`);
      const probable = s.genre === "probable";
      const meta = [s.duree, s.coef ? `coefficient ${s.coef}` : ""].filter(Boolean).join(" · ");
      doc.para([{ t: (probable ? "Sujet probable" : "Sujet type") + (meta ? " · " + meta : ""), b: true }], { size: 10, color: COL.p2, after: 1 });
      if (s.themes) doc.para([{ t: "Thèmes : " + s.themes, b: false }], { size: 9.5, color: COL.gray, after: 4 });
      sujetBody(doc, s, part);
      noteBox(doc, r, partNote);
    }, `MON-BAC_Objectif-2027_${slug(r.serie)}_${slug(r.subject)}_Sujet-${s.rang}${partFile}.pdf`, { title: `${name} · Sujet d'entraînement n° ${s.rang}${partLabel ? " · " + partLabel : ""} · Objectif BAC 2027`, subject: s.titre, short: `${name} · Sujet ${s.rang}${partLabel ? " · " + partLabel : ""}` });
  }

  // Une matière : le classement des chapitres (ce que l'élève voit) puis les sujets d'entraînement avec leur corrigé.
  function matierePdf(base, r, chaps, sujets, hiddenChap, hiddenSuj) {
    const name = `${r.serie} · ${r.subject}`;
    return build(base, doc => {
      doc.cover(`Objectif BAC 2027 · série ${r.serie}`, name, r.summary);
      const counted = (r.nb_sujets || 0) > 0;
      if (counted) {
        doc.para([{ t: `${r.nb_sujets} sujets lus · ${r.nb_recents} sujets récents · ${r.nb_chapitres} chapitres classés`, b: true }], { size: 10.5, color: COL.em, after: 1 });
        doc.para([{ t: `Sujets lus : ${r.periode}. Sujets récents : ${r.periode_recente}.`, b: false }], { size: 9.5, color: COL.gray, after: 6 });
      } else {
        doc.para([{ t: `${r.nb_probables || 0} sujets d'entraînement avec corrigé`, b: true }], { size: 10.5, color: COL.em, after: 6 });
      }
      if (chaps.length) {
        doc.h2("Chapitres classés, du plus fréquent au plus rare");
        chaps.forEach(c => chapterBlock(doc, r, c));
        if (hiddenChap > 0) doc.box([[{ t: `${hiddenChap} autre${hiddenChap > 1 ? "s" : ""} chapitre${hiddenChap > 1 ? "s" : ""} : classement complet avec le Pass Annuel (1 000 FCFA) sur mon-bac.site.`, b: true }]]);
      }
      if (sujets.length) {
        if (chaps.length) doc.newPage();
        doc.h2("Sujets d'entraînement avec corrigé");
        sujets.forEach((s, i) => {
          if (i > 0) doc.newPage();
          sujetHeader(doc, s);
          sujetBody(doc, s);
        });
        if (hiddenSuj > 0) doc.box([[{ t: `${hiddenSuj} autre${hiddenSuj > 1 ? "s" : ""} sujet${hiddenSuj > 1 ? "s" : ""} d'entraînement : énoncé complet et corrigé avec le Pass Annuel (1 000 FCFA) sur mon-bac.site.`, b: true }]]);
      }
      noteBox(doc, r);
    }, `MON-BAC_Objectif-2027_${slug(r.serie)}_${slug(r.subject)}.pdf`, { title: `${name} · Objectif BAC 2027`, subject: r.summary, short: name });
  }

  // ---------- visionneuse (v58) ----------
  // Lit les instructions de dessin écrites par Doc (rg, RG, w, re, f, S, m, l, BT, Tf, Td, Tj, ET) et les dessine sur un canvas :
  // l'élève voit exactement le contenu du PDF, sans quitter le site, sur téléphone comme sur ordinateur.
  let viewFontsPromise = null;
  function viewLoadFonts(F) {
    if (!viewFontsPromise) {
      const mk = (font, fam) => {
        font.rev = new Map(); font.revW = new Map();
        font.map.forEach((v, cp) => { if (!font.rev.has(v[0])) { font.rev.set(v[0], cp); font.revW.set(v[0], v[1]); } });
        return new FontFace(fam, font.raw.slice()).load().then(ff => { document.fonts.add(ff); });
      };
      viewFontsPromise = Promise.all([mk(F.reg, "MBPdfReg"), mk(F.bold, "MBPdfBold")]).catch(e => { viewFontsPromise = null; throw e; });
    }
    return viewFontsPromise;
  }
  const cssRgb = a => `rgb(${a.map(v => Math.round(Math.max(0, Math.min(1, +v)) * 255)).join(",")})`;
  function drawPage(ctx, ops, F, k) {
    const toks = ops.join("\n").split(/\s+/).filter(Boolean), st = [];
    const take = n => st.splice(st.length - n, n);
    let fill = "#000", stroke = "#000", lw = 1, res = "F1", size = 10, tx = 0, ty = 0, rect = null, path = null;
    for (const t of toks) {
      switch (t) {
        case "rg": fill = cssRgb(take(3)); break;
        case "RG": stroke = cssRgb(take(3)); break;
        case "w": lw = +take(1)[0]; break;
        case "re": rect = take(4).map(Number); path = null; break;
        case "m": path = [take(2).map(Number)]; rect = null; break;
        case "l": if (path) path.push(take(2).map(Number)); else take(2); break;
        case "f":
          if (rect) { ctx.fillStyle = fill; ctx.fillRect(rect[0] * k, (H - rect[1] - rect[3]) * k, rect[2] * k, rect[3] * k); }
          rect = null; break;
        case "S":
          ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(0.5, lw * k);
          if (rect) ctx.strokeRect(rect[0] * k, (H - rect[1] - rect[3]) * k, rect[2] * k, rect[3] * k);
          else if (path && path.length > 1) { ctx.beginPath(); path.forEach((q, i) => ctx[i ? "lineTo" : "moveTo"](q[0] * k, (H - q[1]) * k)); ctx.stroke(); }
          rect = null; path = null; break;
        case "BT": st.length = 0; break;
        case "Tf": { const a = take(2); res = String(a[0]).slice(1); size = +a[1]; break; }
        case "Td": { const a = take(2); tx = +a[0]; ty = +a[1]; break; }
        case "Tj": {
          const hex = String(take(1)[0]).replace(/[<>]/g, ""), font = res === "F2" ? F.bold : F.reg;
          ctx.font = `${size * k}px ${res === "F2" ? "MBPdfBold" : "MBPdfReg"}`; ctx.fillStyle = fill; ctx.textBaseline = "alphabetic";
          let x = tx;
          for (let i = 0; i + 4 <= hex.length; i += 4) {
            const gid = parseInt(hex.substr(i, 4), 16), cp = font.rev.get(gid);
            if (cp != null && cp > 0x20) ctx.fillText(String.fromCodePoint(cp), x * k, (H - ty) * k);
            x += (font.revW.get(gid) || 0) * size / 1000;
          }
          break;
        }
        case "ET": break;
        default: st.push(t);
      }
    }
  }
  let viewer = null;
  async function view(res, opt) {
    if (viewer) viewer.close();
    opt = opt || {};
    const title = opt.title || res.title || "PDF";
    const prevFocus = opt.returnTo || document.activeElement;
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const btn = (cls, txt, label) => { const e = el("button", cls, txt); e.type = "button"; if (label) e.setAttribute("aria-label", label); return e; };
    const ov = el("div", "mbv"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", title);
    const bar = el("div", "mbv-bar"), close = btn("mbv-close", "✕ Fermer", "Fermer l'aperçu"), tt = el("span", "mbv-title", title);
    const tools = el("div", "mbv-tools"), zo = btn("mbv-zo", "−", "Réduire la taille"), zl = el("span", "mbv-z", "100 %"), zi = btn("mbv-zi", "+", "Agrandir la taille"), save = btn("mbv-save", "Télécharger", "Télécharger le PDF");
    tools.append(zo, zl, zi, save); bar.append(close, tt, tools);
    const body = el("div", "mbv-body"), wrap = el("div", "mbv-pages"), msg = el("p", "mbv-msg", "Préparation de l'aperçu…");
    body.append(wrap); ov.append(bar, body, msg);
    document.body.appendChild(ov); document.documentElement.classList.add("mbv-lock");
    let pushed = false, closed = false, raf = 0, zoom = 1;
    const ZOOMS = [0.75, 1, 1.5, 2, 3];
    const pgs = res.ops.map((ops, i) => { const d = el("div", "mbv-pg"), c = document.createElement("canvas"); c.setAttribute("role", "img"); c.setAttribute("aria-label", `Page ${i + 1} sur ${res.ops.length}`); d.appendChild(c); wrap.appendChild(d); return { d, c, ops, key: "" }; });
    const onPop = () => { if (pushed) { pushed = false; shut(); } };
    const onKey = e => {
      if (e.key === "Escape") { e.preventDefault(); close.click(); return; }
      if (e.key === "Tab") {
        const f = Array.from(ov.querySelectorAll("button")).filter(x => !x.disabled); if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
      }
    };
    function shut() {
      if (closed) return; closed = true;
      document.removeEventListener("keydown", onKey, true); window.removeEventListener("popstate", onPop); window.removeEventListener("resize", sched);
      if (raf) cancelAnimationFrame(raf);
      pgs.forEach(p => { p.c.width = 1; p.c.height = 1; });
      ov.remove(); document.documentElement.classList.remove("mbv-lock");
      if (viewer && viewer.ov === ov) viewer = null;
      try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (e) { /* rien */ }
    }
    function closeAll() {
      const wasPushed = pushed; pushed = false; shut();
      if (wasPushed) { try { history.back(); } catch (e) { /* rien */ } }
    }
    const baseW = () => Math.max(220, Math.min(body.clientWidth - 16, 860));
    function layout() {
      const w = Math.round(baseW() * zoom), h = Math.round(w * H / W);
      pgs.forEach(p => { p.d.style.width = w + "px"; p.d.style.height = h + "px"; p.key = ""; });
      zl.textContent = Math.round(zoom * 100) + " %"; zo.disabled = zoom <= ZOOMS[0]; zi.disabled = zoom >= ZOOMS[ZOOMS.length - 1];
    }
    function paint(p) {
      const cssW = p.d.clientWidth; if (!cssW) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pxW = Math.min(Math.round(cssW * dpr), 1960), key = String(pxW);
      if (p.key === key) return;
      p.key = key; p.c.width = pxW; p.c.height = Math.round(pxW * H / W);
      const ctx = p.c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, p.c.width, p.c.height);
      drawPage(ctx, p.ops, res.F, pxW / W);
    }
    function update() {
      const br = body.getBoundingClientRect(), lo = br.top - br.height, hi = br.bottom + br.height;
      pgs.forEach(p => {
        const r = p.d.getBoundingClientRect();
        if (r.bottom > lo && r.top < hi) paint(p);
        else if (p.key) { p.key = ""; p.c.width = 1; p.c.height = 1; }
      });
    }
    function sched() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!closed) update(); }); }
    function setZoom(z) {
      const fy = (body.scrollTop + body.clientHeight / 2) / Math.max(1, body.scrollHeight), fx = (body.scrollLeft + body.clientWidth / 2) / Math.max(1, body.scrollWidth);
      zoom = z; layout();
      body.scrollTop = fy * body.scrollHeight - body.clientHeight / 2; body.scrollLeft = fx * body.scrollWidth - body.clientWidth / 2;
      sched();
    }
    zo.addEventListener("click", () => { const i = ZOOMS.indexOf(zoom); if (i > 0) setZoom(ZOOMS[i - 1]); });
    zi.addEventListener("click", () => { const i = ZOOMS.indexOf(zoom); if (i < ZOOMS.length - 1) setZoom(ZOOMS[i + 1]); });
    close.addEventListener("click", closeAll);
    save.addEventListener("click", () => { save.textContent = "Téléchargé ✓"; (opt.onSave || (() => MBPDF.save(res)))(); setTimeout(() => { if (!closed) save.textContent = "Télécharger"; }, 2200); });
    body.addEventListener("scroll", sched, { passive: true }); window.addEventListener("resize", () => { if (!closed) { layout(); sched(); } });
    document.addEventListener("keydown", onKey, true); window.addEventListener("popstate", onPop);
    try { history.pushState({ mbpdf: 1 }, "", location.href); pushed = true; } catch (e) { pushed = false; }
    viewer = { ov, close: closeAll };
    close.focus();
    try {
      await viewLoadFonts(res.F);
      if (closed) return viewer;
      msg.remove(); layout(); update();
    } catch (e) {
      msg.textContent = "L'aperçu n'a pas pu s'afficher. Touche « Télécharger » pour avoir le PDF.";
      msg.className = "mbv-msg err";
    }
    return { close: closeAll, ov };
  }

  // Enregistre le fichier sur l'appareil (téléchargement ; à défaut, ouverture dans un nouvel onglet).
  function save(res) {
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement("a");
    a.href = url; a.download = res.filename; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); }, 1000);
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  return { sujetPdf, matierePdf, save, view, loadFonts, _parseRich: parseRich, _wrap: wrap };
})();
