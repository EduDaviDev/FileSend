const QR = (() => {
  const VERSIONS = Array.of(
    null,
    { size: 21, total: 26, data: 19, ecc: 7, align: Array.of() },
    { size: 25, total: 44, data: 34, ecc: 10, align: Array.of(6, 18) },
    { size: 29, total: 70, data: 55, ecc: 15, align: Array.of(6, 22) },
    { size: 33, total: 100, data: 80, ecc: 20, align: Array.of(6, 26) },
    { size: 37, total: 134, data: 108, ecc: 26, align: Array.of(6, 30) },
    { size: 41, total: 172, data: 136, ecc: 36, align: Array.of(6, 34) }
  );

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(deg) {
    let poly = Array.of(1);
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, deg) {
    const gen = rsGenerator(deg);
    const res = new Uint8Array(deg);
    for (const byte of data) {
      const factor = byte ^ res[0];
      res.copyWithin(0, 1);
      res[deg - 1] = 0;
      for (let i = 0; i < deg; i++) res[i] ^= gfMul(gen[i + 1], factor);
    }
    return res;
  }

  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver < VERSIONS.length && VERSIONS[ver].data < bytes.length + 2) ver++;
    if (ver >= VERSIONS.length) throw new Error("Texto muito longo");

    const cfg = VERSIONS[ver];
    const bits = Array.of();
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    pushBits(4, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    pushBits(0, Math.min(4, cfg.data * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = new Uint8Array(cfg.data);
    for (let i = 0; i < bits.length / 8; i++) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
      dataCodewords[i] = byte;
    }
    const pads = Array.of(0xec, 0x11);
    for (let i = bits.length / 8, p = 0; i < cfg.data; i++, p++) {
      dataCodewords[i] = pads[p & 1];
    }

    const eccCodewords = rsRemainder(dataCodewords, cfg.ecc);
    const allBytes = new Uint8Array(cfg.total);
    allBytes.set(dataCodewords);
    allBytes.set(eccCodewords, cfg.data);

    const n = cfg.size;
    const grid = Array.from({ length: n }, () => new Int8Array(n));
    const fixed = Array.from({ length: n }, () => new Uint8Array(n));

    const setMod = (r, c, val) => {
      grid[r][c] = val ? 1 : 0;
      fixed[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= n || c < 0 || c >= n) continue;
          const on =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, on);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    for (let i = 8; i < n - 8; i++) {
      setMod(6, i, i % 2 === 0);
      setMod(i, 6, i % 2 === 0);
    }

    for (const r0 of cfg.align) {
      for (const c0 of cfg.align) {
        if (fixed[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setMod(r0 + dr, c0 + dc, on);
          }
        }
      }
    }

    setMod(n - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (!fixed[8][i]) fixed[8][i] = 1;
      if (!fixed[i][8]) fixed[i][8] = 1;
    }
    for (let i = 0; i < 8; i++) {
      fixed[8][n - 1 - i] = 1;
      fixed[n - 1 - i][8] = 1;
    }

    let bitIdx = 0;
    const totalBits = allBytes.length * 8;
    let upward = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < n; step++) {
        const r = upward ? n - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (fixed[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (allBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          if ((r + c) % 2 === 0) bit ^= 1;
          grid[r][c] = bit;
        }
      }
      upward = !upward;
    }

    const fmt = 0x77c4;
    const f1R = Array.of(8, 8, 8, 8, 8, 8, 8, 8, 7, 5, 4, 3, 2, 1, 0);
    const f1C = Array.of(0, 1, 2, 3, 4, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8);
    const f2R = Array.of(n - 1, n - 2, n - 3, n - 4, n - 5, n - 6, n - 7, 8, 8, 8, 8, 8, 8, 8, 8);
    const f2C = Array.of(8, 8, 8, 8, 8, 8, 8, n - 8, n - 7, n - 6, n - 5, n - 4, n - 3, n - 2, n - 1);

    for (let i = 0; i < 15; i++) {
      const bit = (fmt >>> (14 - i)) & 1;
      grid[f1R[i]][f1C[i]] = bit;
      grid[f2R[i]][f2C[i]] = bit;
    }

    let rects = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c]) rects += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
      }
    }

    const svgNs = "http" + "://www.w3.org/2000/svg";
    return `<svg xmlns="${svgNs}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#ffffff"/><g fill="#0f172a">${rects}</g></svg>`;
  }

  return { toSvg: encode };
})();

