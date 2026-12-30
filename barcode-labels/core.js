// Label Sheet Fixer: calculations only (no page access), so it can be tested in Node.
(function (root) {
  const P = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');

  function runs(widths) { // widths alternate bar, space, bar...
    let s = '';
    widths.forEach((w, i) => { s += (i % 2 ? '0' : '1').repeat(w); });
    return s;
  }
  function code128(text) {
    if (!text) throw new Error('empty');
    if (!/^[\x20-\x7e]+$/.test(text)) throw new Error('unsupported');
    const v = [];
    if (/^\d+$/.test(text) && text.length % 2 === 0) {
      v.push(105);
      for (let i = 0; i < text.length; i += 2) v.push(+text.slice(i, i + 2));
    } else {
      v.push(104);
      for (const c of text) v.push(c.charCodeAt(0) - 32);
    }
    v.push(v.reduce((a, x, i) => a + x * (i || 1), 0) % 103, 106);
    return v.map(x => runs([...P[x]].map(Number))).join('');
  }
  function eanCheck(d12) {
    const s = [...d12].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0);
    return String((10 - s % 10) % 10);
  }
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  function ean13(d) {
    const inv = s => s.replace(/./g, c => (c === '1' ? '0' : '1'));
    const R = n => inv(L[n]), G = n => [...R(n)].reverse().join('');
    let s = '101';
    for (let i = 1; i <= 6; i++) s += PAR[+d[0]][i - 1] === 'L' ? L[+d[i]] : G(+d[i]);
    s += '01010';
    for (let i = 7; i <= 12; i++) s += R(+d[i]);
    return s + '101';
  }
  // Real UPC/EAN numbers use the retail symbol; everything else uses Code 128.
  function encode(text) {
    const e = /^\d{12}$/.test(text) ? '0' + text : text;
    if (/^\d{13}$/.test(e) && eanCheck(e.slice(0, 12)) === e[12]) return { type: 'EAN/UPC', bits: ean13(e), quiet: 11 };
    return { type: 'Code 128', bits: code128(text), quiet: 10 };
  }

  function parseCSV(t) {
    t = t.replace(/^\uFEFF/, '');
    const first = t.split(/\r?\n/, 1)[0];
    const sep = first.includes('\t') ? '\t' : !first.includes(',') && first.includes(';') ? ';' : ',';
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"' && f === '') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }
  const NAMES = {
    handle: ['handle', 'url handle'],
    title: ['title', 'product title', 'product', 'name', 'product name', '商品名'],
    sku: ['variant sku', 'sku', '品番'],
    barcode: ['variant barcode', 'barcode', 'upc', 'ean', 'jan', 'gtin', 'バーコード', 'janコード'],
    price: ['variant price', 'price', 'retail price', '価格', '値段'],
    qty: ['quantity', 'qty', 'copies', 'labels', 'received', 'ordered', '枚数', '数量', 'variant inventory qty', 'inventory quantity', 'on hand'],
  };
  function toItems(rows) {
    const head = (rows[0] || []).map(h => h.trim().toLowerCase());
    const col = {};
    for (const k in NAMES) { col[k] = -1; for (const n of NAMES[k]) { const i = head.indexOf(n); if (i >= 0) { col[k] = i; break; } } }
    if (col.barcode < 0 && col.sku < 0) throw new Error('No "Barcode" or "SKU" column found in the first row.');
    const opts = head.map((h, i) => (/^option\d+ value$/.test(h) ? i : -1)).filter(i => i >= 0);
    const items = []; let lastH = null, lastT = '';
    for (const r of rows.slice(1)) {
      const g = k => (col[k] < 0 ? '' : (r[col[k]] || '').trim());
      const h = g('handle');
      if (g('title')) lastT = g('title'); else if (col.handle < 0 || h !== lastH) lastT = '';
      lastH = h;
      const sku = g('sku').replace(/^'/, ''), barcode = g('barcode').replace(/^'/, ''), price = g('price');
      if (!sku && !barcode && !price) continue; // extra image rows in Shopify exports
      const variant = opts.map(i => (r[i] || '').trim()).filter(x => x && x !== 'Default Title').join(' / ');
      const n = parseInt(g('qty'), 10);
      items.push({ title: lastT, variant, sku, barcode, price, qty: Number.isFinite(n) ? Math.max(0, n) : 1 });
    }
    return items;
  }
  function check(items) {
    const m = new Map();
    items.forEach((x, i) => { const c = x.barcode || x.sku; if (c) m.set(c, [...(m.get(c) || []), i]); });
    return {
      duplicates: [...m].filter(([, a]) => a.length > 1),
      missing: items.flatMap((x, i) => (x.barcode ? [] : [i])),
      excel: items.flatMap((x, i) => (/^\d(\.\d+)?e\+?\d+$/i.test(x.barcode) ? [i] : [])),
    };
  }
  const SHEETS = {
    a5160: { name: 'Avery 5160 / 8160 - Letter, 30 labels', page: [215.9, 279.4], cols: 3, rows: 10, w: 66.675, h: 25.4, left: 4.7625, top: 12.7, dx: 69.85, dy: 25.4 },
    a5167: { name: 'Avery 5167 / 8167 - Letter, 80 labels', page: [215.9, 279.4], cols: 4, rows: 20, w: 44.45, h: 12.7, left: 7.62, top: 12.7, dx: 52.07, dy: 12.7 },
    l7160: { name: 'Avery L7160 - A4, 21 labels', page: [210, 297], cols: 3, rows: 7, w: 63.5, h: 38.1, left: 7.25, top: 15.15, dx: 66, dy: 38.1 },
    l7651: { name: 'Avery L7651 - A4, 65 labels', page: [210, 297], cols: 5, rows: 13, w: 38.1, h: 21.2, left: 4.75, top: 10.7, dx: 40.6, dy: 21.2 },
    a444: { name: 'A4, 44 labels (48.3 x 25.4 mm)', page: [210, 297], cols: 4, rows: 11, w: 48.3, h: 25.4, left: 8.4, top: 8.8, dx: 48.3, dy: 25.4 },
  };
  // scale corrects gradual drift; offset corrects a constant shift. start is 0-based.
  function place(sheet, total, start, cal) {
    const per = sheet.cols * sheet.rows, out = [];
    for (let i = 0; i < total; i++) {
      const s = start + i, k = s % per;
      out.push({ page: Math.floor(s / per), x: (sheet.left + (k % sheet.cols) * sheet.dx) * cal.sx + cal.ox, y: (sheet.top + Math.floor(k / sheet.cols) * sheet.dy) * cal.sy + cal.oy });
    }
    return out;
  }
  root.LabelCore = { code128, ean13, eanCheck, encode, parseCSV, toItems, check, SHEETS, place };
})(globalThis);
