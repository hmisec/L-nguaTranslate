/**
 * Evrensel konuşma / düşünce balonu algılama, piksel bazlı temizleme (masking)
 * ve balona özel güvenli yazı alanı hesaplama motoru.
 *
 * Oval, bulut (düşünce balonu), sivri (bağırma balonu), yuvarlatılmış dikdörtgen,
 * düzensiz/eğimli çizgi roman balonları ve koyu/renkli diyalog kutularının tamamında çalışır.
 */

export interface PreCropBubble {
  /** 0-1000 ölçeğinde [ymin, xmin, ymax, xmax] */
  box: [number, number, number, number];
  /** Yüksek kontrastlı, dış kısmı temizlenmiş ve büyütülmüş OCR görseli (PNG dataUrl) */
  cropDataUrl: string;
  bgColor: string;
  textColor: string;
  isBubble: boolean;
}

export interface CleanedBubbleMask {
  isBubble: boolean;
  bgColor: string;
  textColor: string;
  /** Orijinal görsel koordinatında (px) kapsayıcı bölge */
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  /**
   * roiW * roiH boyutunda 0-255 alfa değerleri (temizlenecek piksel maskesi).
   * Balonun dış şeklini ve kenar çizgisini bozmadan içindeki TÜM eski harfleri siler.
   */
  alphaMask: Uint8Array;
  /** 0-1000 ölçeğinde güvenli yazı kutusu [ymin, xmin, ymax, xmax] */
  textBox: [number, number, number, number];
  /** 0-1000 ölçeğinde fallback kaplama kutusu [ymin, xmin, ymax, xmax] */
  coverBox: [number, number, number, number];
  /** Verilen Y (px, orijinal ölçekte) için kullanılabilir yatay iç genişlik aralığı */
  getRowSpanAt: (origY: number) => { left: number; right: number } | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function lumOf(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function satOf(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return mx - mn;
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.85;
}

interface DominantColor {
  r: number;
  g: number;
  b: number;
  ratio: number;
  lum: number;
  sat: number;
}

function sampleDominantBg(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): DominantColor {
  const buckets = new Map<number, { count: number; wSum: number; r: number; g: number; b: number }>();
  const bw = Math.max(1, x2 - x1);
  const bh = Math.max(1, y2 - y1);
  const stepX = Math.max(1, Math.floor(bw / 36));
  const stepY = Math.max(1, Math.floor(bh / 36));
  let totalW = 0;

  for (let y = y1; y <= y2; y += stepY) {
    const iy = clamp(y, 0, imgH - 1);
    const inEdgeY = y <= y1 + bh * 0.2 || y >= y2 - bh * 0.2;
    for (let x = x1; x <= x2; x += stepX) {
      const ix = clamp(x, 0, imgW - 1);
      const inEdgeX = x <= x1 + bw * 0.2 || x >= x2 - bw * 0.2;
      // Kenarlara yakın piksellere daha fazla ağırlık ver (yazı ortada yoğun olur)
      const weight = inEdgeX || inEdgeY ? 2 : 1;
      const idx = (iy * imgW + ix) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      // Renkleri 16 seviyede kümele (JPEG artefaktlarına dayanıklı)
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const entry = buckets.get(key) || { count: 0, wSum: 0, r: 0, g: 0, b: 0 };
      entry.count++;
      entry.wSum += weight;
      entry.r += r * weight;
      entry.g += g * weight;
      entry.b += b * weight;
      buckets.set(key, entry);
      totalW += weight;
    }
  }

  let best: { count: number; wSum: number; r: number; g: number; b: number } | null = null;
  for (const e of buckets.values()) {
    if (!best || e.wSum > best.wSum) best = e;
  }

  if (!best || totalW === 0) {
    return { r: 255, g: 255, b: 255, ratio: 0, lum: 255, sat: 0 };
  }

  const r = best.r / best.wSum;
  const g = best.g / best.wSum;
  const b = best.b / best.wSum;
  return {
    r,
    g,
    b,
    ratio: best.wSum / totalW,
    lum: lumOf(r, g, b),
    sat: satOf(r, g, b),
  };
}

/**
 * Bir görsel üzerindeki beyaz / açık renkli konuşma ve düşünce balonlarını
 * piksel bağlantılı bileşen (connected-component) analiziyle otomatik algılar,
 * dış çevreyi temizleyip büyüterek OCR (PSM 6) için hazır PNG parçaları döndürür.
 *
 * Küçük düşünce balonu noktalarını, boş beyaz kıyafet/ışık alanlarını ve
 * köşe filigranlarını otomatik eler.
 */
export function detectSpeechBubblesForOcr(
  img: HTMLImageElement,
  options?: { maxBubbles?: number; rtl?: boolean }
): PreCropBubble[] {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (nw < 60 || nh < 60) return [];

  const maxBubbles = options?.maxBubbles ?? 24;
  const rtl = Boolean(options?.rtl);

  // Hızlı algılama için çalışma tuvali (max 760px)
  const scale = Math.min(1, 760 / Math.max(nw, nh));
  const sw = Math.max(32, Math.round(nw * scale));
  const sh = Math.max(32, Math.round(nh * scale));

  const work = document.createElement('canvas');
  work.width = sw;
  work.height = sh;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return [];
  wctx.drawImage(img, 0, 0, sw, sh);
  const imgData = wctx.getImageData(0, 0, sw, sh);
  const data = imgData.data;

  const totalPx = sw * sh;
  // Açık renkli balon piksel maskesi (beyaz, krem, çok açık gri/pastel balonlar)
  const isBright = new Uint8Array(totalPx);
  for (let i = 0; i < totalPx; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const lum = lumOf(r, g, b);
    const sat = satOf(r, g, b);
    // Saf beyaz/krem/açık pastel konuşma balonları
    if (lum >= 202 && sat <= 42) {
      isBright[i] = 1;
    }
  }

  // Bağlantılı bileşen etiketleme (iterative BFS)
  const visited = new Uint8Array(totalPx);
  const queue = new Int32Array(totalPx);

  interface RawComp {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    area: number;
    touchesEdgeMask: number;
    seedX: number;
    seedY: number;
    pixels: number[];
  }

  const minCompArea = Math.max(180, Math.round(totalPx * 0.0022));
  const maxCompArea = Math.round(totalPx * 0.34);
  const minW = Math.max(24, Math.round(sw * 0.045));
  const minH = Math.max(18, Math.round(sh * 0.032));

  const comps: RawComp[] = [];

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const start = y * sw + x;
      if (!isBright[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let touches = 0;
      const pixels: number[] = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % sw;
        const cy = (cur - cx) / sw;
        if (pixels.length <= maxCompArea + 20) {
          pixels.push(cur);
        }
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (cx === 0) touches |= 1;
        if (cx === sw - 1) touches |= 2;
        if (cy === 0) touches |= 4;
        if (cy === sh - 1) touches |= 8;

        if (cx > 0 && isBright[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx < sw - 1 && isBright[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 0 && isBright[cur - sw] && !visited[cur - sw]) {
          visited[cur - sw] = 1;
          queue[tail++] = cur - sw;
        }
        if (cy < sh - 1 && isBright[cur + sw] && !visited[cur + sw]) {
          visited[cur + sw] = 1;
          queue[tail++] = cur + sw;
        }
      }

      const area = tail;
      if (area < minCompArea || area > maxCompArea) continue;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minW || bh < minH) continue;
      const aspect = bw / bh;
      if (aspect < 0.3 || aspect > 8.5) continue;

      const edgeCount =
        (touches & 1 ? 1 : 0) +
        (touches & 2 ? 1 : 0) +
        (touches & 4 ? 1 : 0) +
        (touches & 8 ? 1 : 0);
      // 3 veya daha fazla kenara değen açık alan genellikle arka plan/gökyüzüdür
      if (edgeCount >= 3) continue;

      comps.push({ minX, minY, maxX, maxY, area, touchesEdgeMask: touches, seedX: x, seedY: y, pixels });
    }
  }

  // Her bileşende gerçekten "içeride koyu metin delikleri" var mı kontrol et!
  // Böylece boş beyaz giysiler, lambalar, pencereler ve küçük düşünce noktaları elenir.
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = nw;
  fullCanvas.height = nh;
  const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
  if (!fctx) return [];
  fctx.drawImage(img, 0, 0, nw, nh);

  interface ValidBubble {
    box: [number, number, number, number];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    maskW: number;
    maskH: number;
    interiorMask: Uint8Array;
    bgColor: string;
    textColor: string;
    orderY: number;
    orderX: number;
  }

  const valid: ValidBubble[] = [];

  for (const c of comps) {
    const pad = 1;
    const bx0 = Math.max(0, c.minX - pad);
    const by0 = Math.max(0, c.minY - pad);
    const bx1 = Math.min(sw - 1, c.maxX + pad);
    const by1 = Math.min(sh - 1, c.maxY + pad);
    const mw = bx1 - bx0 + 1;
    const mh = by1 - by0 + 1;
    const mLen = mw * mh;

    const compMask = new Uint8Array(mLen);
    for (let i = 0; i < c.pixels.length; i++) {
      const idx = c.pixels[i];
      const px = idx % sw;
      const py = (idx - px) / sw;
      compMask[(py - by0) * mw + (px - bx0)] = 1;
    }

    // Dışarıdan BFS: compMask dışındaki tüm dış pikselleri işaretle
    const outside = new Uint8Array(mLen);
    const q2 = new Int32Array(mLen);
    let qh = 0;
    let qt = 0;

    const pushOut = (lx: number, ly: number) => {
      const li = ly * mw + lx;
      if (!compMask[li] && !outside[li]) {
        outside[li] = 1;
        q2[qt++] = li;
      }
    };
    for (let lx = 0; lx < mw; lx++) {
      pushOut(lx, 0);
      pushOut(lx, mh - 1);
    }
    for (let ly = 0; ly < mh; ly++) {
      pushOut(0, ly);
      pushOut(mw - 1, ly);
    }
    while (qh < qt) {
      const li = q2[qh++];
      const lx = li % mw;
      const ly = (li - lx) / mw;
      if (lx > 0) pushOut(lx - 1, ly);
      if (lx < mw - 1) pushOut(lx + 1, ly);
      if (ly > 0) pushOut(lx, ly - 1);
      if (ly < mh - 1) pushOut(lx, ly + 1);
    }

    // İçeride kalan ama compMask olmayan pikseller = harfler, noktalama işaretleri!
    const interior = new Uint8Array(mLen);
    let holeCount = 0;
    let darkHoleCount = 0;
    let interiorCount = 0;

    for (let ly = 0; ly < mh; ly++) {
      for (let lx = 0; lx < mw; lx++) {
        const li = ly * mw + lx;
        if (!outside[li]) {
          interior[li] = 1;
          interiorCount++;
          if (!compMask[li]) {
            holeCount++;
            const p = ((by0 + ly) * sw + (bx0 + lx)) * 4;
            const lum = lumOf(data[p], data[p + 1], data[p + 2]);
            if (lum < 175) darkHoleCount++;
          }
        }
      }
    }

    if (interiorCount === 0) continue;
    const holeRatio = holeCount / interiorCount;
    const darkRatio = darkHoleCount / interiorCount;
    // Konuşma balonlarında harflerin kapladığı koyu alan genellikle %1.2 ile %58 arasındadır
    if (darkHoleCount < 14 || darkRatio < 0.01 || holeRatio > 0.62) continue;

    // Kenar dolgulu çok seyrek çizgileri ele (ör. pencere çerçevesi / büyük panel)
    const bboxArea = (c.maxX - c.minX + 1) * (c.maxY - c.minY + 1);
    const fillSolid = interiorCount / Math.max(1, bboxArea);
    if (fillSolid < 0.36) continue;

    // Arka plan rengini örnekle (sadece compMask piksellerinden)
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sc = 0;
    for (let i = 0; i < c.pixels.length; i += Math.max(1, Math.floor(c.pixels.length / 400))) {
      const p = c.pixels[i] * 4;
      sr += data[p];
      sg += data[p + 1];
      sb += data[p + 2];
      sc++;
    }
    const bgR = sc > 0 ? sr / sc : 255;
    const bgG = sc > 0 ? sg / sc : 255;
    const bgB = sc > 0 ? sb / sc : 255;
    const bgHex = rgbToHex(bgR, bgG, bgB);
    const textHex = lumOf(bgR, bgG, bgB) > 140 ? '#111827' : '#f8fafc';

    // 0-1000 ölçeğinde orijinal balon kutusu
    const ymin = clamp(Math.round((c.minY / sh) * 1000), 0, 1000);
    const xmin = clamp(Math.round((c.minX / sw) * 1000), 0, 1000);
    const ymax = clamp(Math.round(((c.maxY + 1) / sh) * 1000), 0, 1000);
    const xmax = clamp(Math.round(((c.maxX + 1) / sw) * 1000), 0, 1000);

    // Düşük kontrastlı / kenar dışına sızmış delikleri önlemek için çok aşırı uzun şeritleri kontrol et
    if ((xmax - xmin) > 960 && (ymax - ymin) > 850) continue;

    valid.push({
      box: [ymin, xmin, ymax, xmax],
      minX: c.minX,
      minY: c.minY,
      maxX: c.maxX,
      maxY: c.maxY,
      maskW: mw,
      maskH: mh,
      interiorMask: interior,
      bgColor: bgHex,
      textColor: textHex,
      orderY: (c.minY + c.maxY) / 2,
      orderX: (c.minX + c.maxX) / 2,
    });
  }

  // Okuma sırasına göre sırala (satır bandı bazında üst→alt, sol→sağ veya mangada sağ→sol)
  valid.sort((a, b) => {
    const band = Math.max(24, sh * 0.12);
    const ay = Math.round(a.orderY / band);
    const by = Math.round(b.orderY / band);
    if (ay !== by) return ay - by;
    return rtl ? b.orderX - a.orderX : a.orderX - b.orderX;
  });

  // İç içe geçmiş mükerrer balonları ele
  const deduped: ValidBubble[] = [];
  for (const b of valid) {
    const insideOther = deduped.some(
      (d) =>
        b.box[0] >= d.box[0] - 8 &&
        b.box[1] >= d.box[1] - 8 &&
        b.box[2] <= d.box[2] + 8 &&
        b.box[3] <= d.box[3] + 8
    );
    if (!insideOther) deduped.push(b);
    if (deduped.length >= maxBubbles) break;
  }

  // Her balon için tam çözünürlüklü, dış çevresi saf beyaza boyanmış, büyütülmüş OCR görseli üret
  const results: PreCropBubble[] = [];
  for (const b of deduped) {
    const fx0 = clamp(Math.floor((b.minX / sw) * nw) - 2, 0, nw - 1);
    const fy0 = clamp(Math.floor((b.minY / sh) * nh) - 2, 0, nh - 1);
    const fx1 = clamp(Math.ceil(((b.maxX + 1) / sw) * nw) + 2, fx0 + 1, nw);
    const fy1 = clamp(Math.ceil(((b.maxY + 1) / sh) * nh) + 2, fy0 + 1, nh);
    const fw = fx1 - fx0;
    const fh = fy1 - fy0;

    // Tesseract'ın en sevdiği harf boyutu için küçük balonları büyüt
    const targetLong = clamp(Math.max(fw, fh) * 2.4, 480, 1200);
    const upScale = Math.max(1, Math.min(3.5, targetLong / Math.max(fw, fh)));
    const padPx = 36;
    const cw = Math.round(fw * upScale) + padPx * 2;
    const ch = Math.round(fh * upScale) + padPx * 2;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = cw;
    cropCanvas.height = ch;
    const cctx = cropCanvas.getContext('2d', { willReadFrequently: true });
    if (!cctx) continue;

    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, cw, ch);
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(fullCanvas, fx0, fy0, fw, fh, padPx, padPx, Math.round(fw * upScale), Math.round(fh * upScale));

    // Balon dışını beyaza temizle + dış kenara yapışan bulut/çerçeve çizgilerini (scallop, kontur, yağmur) TAMAMEN sil
    const cropImg = cctx.getImageData(0, 0, cw, ch);
    const cd = cropImg.data;
    const rw = Math.round(fw * upScale);
    const rh = Math.round(fh * upScale);
    const cropLen = rw * rh;
    const insideArr = new Uint8Array(cropLen);
    const lumArr = new Uint8Array(cropLen);

    // 1. Geçiş: Kaba interiorMask'i tam çözünürlüğe aktar (dış sahneyi beyazlat) ve parlaklık haritası çıkar
    for (let y = 0; y < rh; y++) {
      const origY = fy0 + y / upScale;
      const syFloat = (origY / nh) * sh;
      const ly = Math.round(syFloat) - (b.minY - 1);
      for (let x = 0; x < rw; x++) {
        const origX = fx0 + x / upScale;
        const sxFloat = (origX / nw) * sw;
        const lx = Math.round(sxFloat) - (b.minX - 1);
        const ci = y * rw + x;

        const inside =
          lx >= 0 &&
          lx < b.maskW &&
          ly >= 0 &&
          ly < b.maskH &&
          b.interiorMask[ly * b.maskW + lx] === 1;

        if (!inside) {
          insideArr[ci] = 0;
          lumArr[ci] = 255;
          continue;
        }
        insideArr[ci] = 1;
        const p = ((padPx + y) * cw + (padPx + x)) * 4;
        lumArr[ci] = Math.round(lumOf(cd[p], cd[p + 1], cd[p + 2]));
      }
    }

    // 2. Geçiş: Dış sınıra (inside=0) temas eden veya çok yakın duran koyu/gri kenar piksellerinden BFS başlat.
    //    Bulut/oval/düşünce balonu kenar çıkıntıları, siyah konturlar ve konuşma kuyruğu çizgileri
    //    dış sınıra bağlı olduğu için %100 silinir; beyaz boşlukla ayrılan iç harfler ise ASLA bozulmaz.
    const maxRimDist = Math.max(8, Math.round(Math.min(rw, rh) * 0.1));
    const seedRimPx = Math.max(2, Math.round(upScale * 1.6));
    const distFromOut = new Int16Array(cropLen);
    distFromOut.fill(32000);
    const outQueue = new Int32Array(cropLen);
    let oqh = 0;
    let oqt = 0;

    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const ci = y * rw + x;
        if (
          !insideArr[ci] ||
          x === 0 ||
          x === rw - 1 ||
          y === 0 ||
          y === rh - 1
        ) {
          distFromOut[ci] = 0;
          outQueue[oqt++] = ci;
        }
      }
    }
    while (oqh < oqt) {
      const ci = outQueue[oqh++];
      const nd = distFromOut[ci] + 1;
      if (nd > maxRimDist) continue;
      const x = ci % rw;
      const y = (ci - x) / rw;
      if (x > 0 && distFromOut[ci - 1] > nd) {
        distFromOut[ci - 1] = nd;
        outQueue[oqt++] = ci - 1;
      }
      if (x < rw - 1 && distFromOut[ci + 1] > nd) {
        distFromOut[ci + 1] = nd;
        outQueue[oqt++] = ci + 1;
      }
      if (y > 0 && distFromOut[ci - rw] > nd) {
        distFromOut[ci - rw] = nd;
        outQueue[oqt++] = ci - rw;
      }
      if (y < rh - 1 && distFromOut[ci + rw] > nd) {
        distFromOut[ci + rw] = nd;
        outQueue[oqt++] = ci + rw;
      }
    }

    // Dış halkadaki koyu kenar çizgilerini BFS ile temizle (beyaz boşluğa gelince durur!)
    const eraseBorder = new Uint8Array(cropLen);
    const bq = new Int32Array(cropLen);
    let bqh = 0;
    let bqt = 0;
    for (let ci = 0; ci < cropLen; ci++) {
      if (insideArr[ci] && distFromOut[ci] <= seedRimPx && lumArr[ci] < 212) {
        eraseBorder[ci] = 1;
        bq[bqt++] = ci;
      }
    }
    while (bqh < bqt) {
      const ci = bq[bqh++];
      const x = ci % rw;
      const y = (ci - x) / rw;
      const tryPush = (ni: number) => {
        if (
          insideArr[ni] &&
          !eraseBorder[ni] &&
          distFromOut[ni] <= maxRimDist &&
          lumArr[ni] < 208
        ) {
          eraseBorder[ni] = 1;
          bq[bqt++] = ni;
        }
      };
      if (x > 0) tryPush(ci - 1);
      if (x < rw - 1) tryPush(ci + 1);
      if (y > 0) tryPush(ci - rw);
      if (y < rh - 1) tryPush(ci + rw);
    }

    // 3. Geçiş: Temizlenmiş siyah-beyaz yüksek kontrastlı pikselleri tuvale yaz
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const ci = y * rw + x;
        const p = ((padPx + y) * cw + (padPx + x)) * 4;
        if (!insideArr[ci] || eraseBorder[ci] || distFromOut[ci] <= 1) {
          cd[p] = 255;
          cd[p + 1] = 255;
          cd[p + 2] = 255;
          cd[p + 3] = 255;
          continue;
        }
        const gVal = lumArr[ci];
        let enhanced: number;
        if (gVal >= 208) {
          enhanced = 255;
        } else if (gVal <= 72) {
          enhanced = 0;
        } else {
          enhanced = Math.round(((gVal - 72) / (208 - 72)) * 255);
        }
        cd[p] = enhanced;
        cd[p + 1] = enhanced;
        cd[p + 2] = enhanced;
        cd[p + 3] = 255;
      }
    }
    cctx.putImageData(cropImg, 0, 0);

    results.push({
      box: b.box,
      cropDataUrl: cropCanvas.toDataURL('image/png'),
      bgColor: b.bgColor,
      textColor: b.textColor,
      isBubble: true,
    });
  }

  return results;
}

/**
 * Tek bir metin/balon kutusunu analiz eder ve yüksek kaliteli piksel bazlı
 * silme maskesi (alphaMask) + güvenli iç yazı alanı üretir.
 *
 * Her türlü balon şeklinde (bulut/düşünce balonu, oval, sivri, köşeli, koyu/renkli kutu)
 * OCR'ın kenarda kaçırdığı harfleri bile (örn. "THI", "OLD GER!") %100 temizler.
 */
export function buildBubbleCleanMask(
  srcData: Uint8ClampedArray,
  origW: number,
  origH: number,
  rawBox: [number, number, number, number],
  options?: {
    hintBubble?: boolean;
    maskPadding?: number; // -2..12 px ek iç genişletme ayarı
    forceRect?: boolean;
    overrideBgColor?: string;
    overrideTextColor?: string;
  }
): CleanedBubbleMask {
  const hintBubble = Boolean(options?.hintBubble);
  const extraPad = options?.maskPadding ?? 0;

  const [rawY1, rawX1, rawY2, rawX2] = rawBox;
  const fallbackPad = 12;
  const coverFallback: [number, number, number, number] = [
    clamp(rawY1 - fallbackPad, 0, 1000),
    clamp(rawX1 - fallbackPad, 0, 1000),
    clamp(rawY2 + fallbackPad, 0, 1000),
    clamp(rawX2 + fallbackPad, 0, 1000),
  ];

  const bx1 = clamp(Math.floor((rawX1 / 1000) * origW), 0, origW - 1);
  const by1 = clamp(Math.floor((rawY1 / 1000) * origH), 0, origH - 1);
  const bx2 = clamp(Math.ceil((rawX2 / 1000) * origW), bx1 + 1, origW - 1);
  const by2 = clamp(Math.ceil((rawY2 / 1000) * origH), by1 + 1, origH - 1);
  const bw = bx2 - bx1;
  const bh = by2 - by1;

  const dom = sampleDominantBg(srcData, origW, origH, bx1, by1, bx2, by2);
  const bgColor = options?.overrideBgColor || rgbToHex(dom.r, dom.g, dom.b);
  const textColor =
    options?.overrideTextColor || (lumOf(dom.r, dom.g, dom.b) > 142 ? '#111827' : '#f8fafc');

  // Arka plan renginden çok uzaklaşılmışsa (ör. fotoğraf üzerinde transparan yazı) balon değildir
  const looksBubble =
    !options?.forceRect &&
    (hintBubble ||
      (dom.ratio >= 0.44 && ((dom.lum >= 198 && dom.sat <= 55) || dom.lum <= 50)));

  const makeRectFallback = (isB: boolean): CleanedBubbleMask => {
    const padPxX = clamp(Math.round(bw * (isB ? 0.08 : 0.06)) + extraPad, 2, 36);
    const padPxY = clamp(Math.round(bh * (isB ? 0.1 : 0.08)) + extraPad, 2, 30);
    const rx = clamp(bx1 - padPxX, 0, origW - 1);
    const ry = clamp(by1 - padPxY, 0, origH - 1);
    const rx2 = clamp(bx2 + padPxX, rx + 1, origW);
    const ry2 = clamp(by2 + padPxY, ry + 1, origH);
    const rw = rx2 - rx;
    const rh = ry2 - ry;
    const alphaMask = new Uint8Array(rw * rh);
    alphaMask.fill(255);

    const textBox: [number, number, number, number] = [
      clamp((ry / origH) * 1000, 0, 1000),
      clamp((rx / origW) * 1000, 0, 1000),
      clamp((ry2 / origH) * 1000, 0, 1000),
      clamp((rx2 / origW) * 1000, 0, 1000),
    ];
    return {
      isBubble: isB,
      bgColor,
      textColor,
      roiX: rx,
      roiY: ry,
      roiW: rw,
      roiH: rh,
      alphaMask,
      textBox,
      coverBox: textBox,
      getRowSpanAt: () => ({ left: rx, right: rx2 }),
    };
  };

  if (!looksBubble) {
    return makeRectFallback(hintBubble);
  }

  // Flood-fill arama bölgesini (ROI) balon kutusunun etrafında cömertçe aç
  // (OCR kenardaki kelimeyi kaçırmış olsa bile tüm balonu bulsun!)
  const expandX = Math.max(Math.round(bw * 1.15), Math.round(origW * 0.08), 55);
  const expandY = Math.max(Math.round(bh * 0.95), Math.round(origH * 0.07), 45);
  const roiX1 = clamp(bx1 - expandX, 0, origW - 1);
  const roiY1 = clamp(by1 - expandY, 0, origH - 1);
  const roiX2 = clamp(bx2 + expandX, roiX1 + 1, origW - 1);
  const roiY2 = clamp(by2 + expandY, roiY1 + 1, origH - 1);
  const roiW = roiX2 - roiX1 + 1;
  const roiH = roiY2 - roiY1 + 1;
  const roiLen = roiW * roiH;

  // Büyük yüksek çözünürlüklü balonlarda hız için 1x veya 2x adımlı çalışma yerine doğrudan ROI boyutu max 520px
  const workScale = Math.min(1, 460 / Math.max(roiW, roiH));
  const ww = Math.max(16, Math.round(roiW * workScale));
  const wh = Math.max(16, Math.round(roiH * workScale));
  const wLen = ww * wh;

  // Renk toleransı: beyaz/açık veya koyu balonlarda JPEG artefaktına uyumlu ama dış sınıra duyarlı
  const tol = dom.lum >= 210 || dom.lum <= 40 ? 64 : 52;
  const isBgArr = new Uint8Array(wLen);

  for (let wy = 0; wy < wh; wy++) {
    const oy = clamp(roiY1 + Math.floor((wy / wh) * roiH), 0, origH - 1);
    for (let wx = 0; wx < ww; wx++) {
      const ox = clamp(roiX1 + Math.floor((wx / ww) * roiW), 0, origW - 1);
      const p = (oy * origW + ox) * 4;
      const d = colorDist(srcData[p], srcData[p + 1], srcData[p + 2], dom.r, dom.g, dom.b);
      if (d <= tol) {
        isBgArr[wy * ww + wx] = 1;
      }
    }
  }

  // Seed: verilen OCR/balon kutusunun içindeki tüm arka plan pikselleri
  const sx1 = clamp(Math.floor(((bx1 - roiX1) / roiW) * ww), 0, ww - 1);
  const sy1 = clamp(Math.floor(((by1 - roiY1) / roiH) * wh), 0, wh - 1);
  const sx2 = clamp(Math.ceil(((bx2 - roiX1) / roiW) * ww), sx1, ww - 1);
  const sy2 = clamp(Math.ceil(((by2 - roiY1) / roiH) * wh), sy1, wh - 1);

  const visited = new Uint8Array(wLen);
  const queue = new Int32Array(wLen);
  let qh = 0;
  let qt = 0;

  for (let wy = sy1; wy <= sy2; wy++) {
    for (let wx = sx1; wx <= sx2; wx++) {
      const idx = wy * ww + wx;
      if (isBgArr[idx] && !visited[idx]) {
        visited[idx] = 1;
        queue[qt++] = idx;
      }
    }
  }

  if (qt < 12) {
    return makeRectFallback(hintBubble);
  }

  let touchesMask = 0;
  let minWX = ww;
  let maxWX = 0;
  let minWY = wh;
  let maxWY = 0;

  while (qh < qt) {
    const cur = queue[qh++];
    const wx = cur % ww;
    const wy = (cur - wx) / ww;
    if (wx < minWX) minWX = wx;
    if (wx > maxWX) maxWX = wx;
    if (wy < minWY) minWY = wy;
    if (wy > maxWY) maxWY = wy;
    if (wx === 0) touchesMask |= 1;
    if (wx === ww - 1) touchesMask |= 2;
    if (wy === 0) touchesMask |= 4;
    if (wy === wh - 1) touchesMask |= 8;

    if (wx > 0 && isBgArr[cur - 1] && !visited[cur - 1]) {
      visited[cur - 1] = 1;
      queue[qt++] = cur - 1;
    }
    if (wx < ww - 1 && isBgArr[cur + 1] && !visited[cur + 1]) {
      visited[cur + 1] = 1;
      queue[qt++] = cur + 1;
    }
    if (wy > 0 && isBgArr[cur - ww] && !visited[cur - ww]) {
      visited[cur - ww] = 1;
      queue[qt++] = cur - ww;
    }
    if (wy < wh - 1 && isBgArr[cur + ww] && !visited[cur + ww]) {
      visited[cur + ww] = 1;
      queue[qt++] = cur + ww;
    }
  }

  const touchCount =
    (touchesMask & 1 ? 1 : 0) +
    (touchesMask & 2 ? 1 : 0) +
    (touchesMask & 4 ? 1 : 0) +
    (touchesMask & 8 ? 1 : 0);

  // Eğer flood-fill dışarı sızdıysa (açık kenarlı bir arka plan üzerine yazı ise) güvenli dikdörtgene düş
  const visitedAreaRatio = qt / wLen;
  if (touchCount >= 3 || (!hintBubble && visitedAreaRatio > 0.78)) {
    return makeRectFallback(false);
  }

  // Pass 2: DELİK DOLDURMA (Hole Fill) — balonun dışından erişilemeyen TÜM pikseller
  // (harfler, noktalamalar, kenara yakın kaçırılan kelimeler) balonun içi sayılır!
  const outside = new Uint8Array(wLen);
  qh = 0;
  qt = 0;
  const pushOut = (wx: number, wy: number) => {
    const idx = wy * ww + wx;
    if (!visited[idx] && !outside[idx]) {
      outside[idx] = 1;
      queue[qt++] = idx;
    }
  };
  for (let wx = 0; wx < ww; wx++) {
    pushOut(wx, 0);
    pushOut(wx, wh - 1);
  }
  for (let wy = 0; wy < wh; wy++) {
    pushOut(0, wy);
    pushOut(ww - 1, wy);
  }
  while (qh < qt) {
    const cur = queue[qh++];
    const wx = cur % ww;
    const wy = (cur - wx) / ww;
    if (wx > 0) pushOut(wx - 1, wy);
    if (wx < ww - 1) pushOut(wx + 1, wy);
    if (wy > 0) pushOut(wx, wy - 1);
    if (wy < wh - 1) pushOut(wx, wy + 1);
  }

  const interior = new Uint8Array(wLen);
  for (let i = 0; i < wLen; i++) {
    if (!outside[i]) interior[i] = 1;
  }

  // Balonun orijinal dış kenar çizgisini bozmadan iç kenardaki anti-aliased harf izlerini de silmek için
  // hafif bir iç yumuşatma + kullanıcı maskPadding desteği
  const workedMask = new Uint8Array(wLen);
  const erodePx = extraPad < 0 ? Math.abs(extraPad) : 0;
  const dilatePx = extraPad > 0 ? Math.min(4, Math.ceil(extraPad / 2)) : 0;

  if (erodePx > 0) {
    for (let wy = 0; wy < wh; wy++) {
      for (let wx = 0; wx < ww; wx++) {
        const idx = wy * ww + wx;
        if (!interior[idx]) continue;
        let ok = true;
        for (let dy = -erodePx; dy <= erodePx && ok; dy++) {
          for (let dx = -erodePx; dx <= erodePx; dx++) {
            const nx = wx + dx;
            const ny = wy + dy;
            if (nx < 0 || nx >= ww || ny < 0 || ny >= wh || !interior[ny * ww + nx]) {
              ok = false;
              break;
            }
          }
        }
        if (ok) workedMask[idx] = 255;
      }
    }
  } else {
    for (let i = 0; i < wLen; i++) {
      workedMask[i] = interior[i] ? 255 : 0;
    }
    if (dilatePx > 0) {
      const copy = new Uint8Array(workedMask);
      for (let wy = 1; wy < wh - 1; wy++) {
        for (let wx = 1; wx < ww - 1; wx++) {
          const idx = wy * ww + wx;
          if (copy[idx]) continue;
          // Dış sınır çizgisini ezmemek için sadece arka plan rengine yakın komşuyu genişlet
          const hasNeighbor =
            copy[idx - 1] || copy[idx + 1] || copy[idx - ww] || copy[idx + ww];
          if (hasNeighbor) {
            const oy = clamp(roiY1 + Math.floor((wy / wh) * roiH), 0, origH - 1);
            const ox = clamp(roiX1 + Math.floor((wx / ww) * roiW), 0, origW - 1);
            const p = (oy * origW + ox) * 4;
            const dist = colorDist(srcData[p], srcData[p + 1], srcData[p + 2], dom.r, dom.g, dom.b);
            if (dist <= tol * 1.45) workedMask[idx] = 235;
          }
        }
      }
    }
  }

  // Satır bazında balon iç genişliklerini çıkar (bulut/oval balonlarda metni en doğal yere oturtur!)
  const rowLeft = new Int32Array(wh);
  const rowRight = new Int32Array(wh);
  rowLeft.fill(-1);
  rowRight.fill(-1);

  let bMinY = wh;
  let bMaxY = 0;
  let bMinX = ww;
  let bMaxX = 0;

  for (let wy = 0; wy < wh; wy++) {
    let bestStart = -1;
    let bestEnd = -1;
    let curStart = -1;
    for (let wx = 0; wx < ww; wx++) {
      const on = workedMask[wy * ww + wx] > 128;
      if (on) {
        if (curStart === -1) curStart = wx;
        if (wx < bMinX) bMinX = wx;
        if (wx > bMaxX) bMaxX = wx;
      } else if (curStart !== -1) {
        if (wx - 1 - curStart > bestEnd - bestStart) {
          bestStart = curStart;
          bestEnd = wx - 1;
        }
        curStart = -1;
      }
    }
    if (curStart !== -1 && ww - 1 - curStart > bestEnd - bestStart) {
      bestStart = curStart;
      bestEnd = ww - 1;
    }
    if (bestStart !== -1) {
      rowLeft[wy] = bestStart;
      rowRight[wy] = bestEnd;
      if (wy < bMinY) bMinY = wy;
      if (wy > bMaxY) bMaxY = wy;
    }
  }

  if (bMaxY <= bMinY || bMaxX <= bMinX) {
    return makeRectFallback(hintBubble);
  }

  const bubH = bMaxY - bMinY + 1;
  const bubW = bMaxX - bMinX + 1;

  // Güvenli yazı kutusu: balon yüksekliğinin orta %64'ünde her satırın kesişimini al
  const bandTop = Math.round(bMinY + bubH * 0.17);
  const bandBot = Math.round(bMaxY - bubH * 0.17);
  let safeL = bMinX + Math.round(bubW * 0.11);
  let safeR = bMaxX - Math.round(bubW * 0.11);
  for (let wy = bandTop; wy <= bandBot; wy++) {
    if (rowLeft[wy] !== -1) {
      const innerPad = Math.max(2, Math.round((rowRight[wy] - rowLeft[wy]) * 0.08));
      safeL = Math.max(safeL, rowLeft[wy] + innerPad);
      safeR = Math.min(safeR, rowRight[wy] - innerPad);
    }
  }
  // Çok girintili bulut loblarında safe kutu aşırı daralmasın
  if (safeR - safeL < bubW * 0.48) {
    const center = (bMinX + bMaxX) / 2;
    const half = bubW * 0.29;
    safeL = Math.round(center - half);
    safeR = Math.round(center + half);
  }

  const safeT = Math.round(bMinY + bubH * 0.16);
  const safeB = Math.round(bMaxY - bubH * 0.16);

  // Çalışma maskesini orijinal ROI çözünürlüğüne (bilineer yumuşatmayla) taşı
  const finalAlpha = new Uint8Array(roiLen);
  if (ww === roiW && wh === roiH) {
    finalAlpha.set(workedMask);
  } else {
    for (let oy = 0; oy < roiH; oy++) {
      const fy = (oy / roiH) * (wh - 1);
      const y0 = Math.floor(fy);
      const y1 = Math.min(wh - 1, y0 + 1);
      const ty = fy - y0;
      for (let ox = 0; ox < roiW; ox++) {
        const fx = (ox / roiW) * (ww - 1);
        const x0 = Math.floor(fx);
        const x1 = Math.min(ww - 1, x0 + 1);
        const tx = fx - x0;
        const v00 = workedMask[y0 * ww + x0];
        const v10 = workedMask[y0 * ww + x1];
        const v01 = workedMask[y1 * ww + x0];
        const v11 = workedMask[y1 * ww + x1];
        const top = v00 + (v10 - v00) * tx;
        const bot = v01 + (v11 - v01) * tx;
        finalAlpha[oy * roiW + ox] = Math.round(top + (bot - top) * ty);
      }
    }
  }

  const toNormX = (wx: number) => clamp(((roiX1 + (wx / ww) * roiW) / origW) * 1000, 0, 1000);
  const toNormY = (wy: number) => clamp(((roiY1 + (wy / wh) * roiH) / origH) * 1000, 0, 1000);

  const textBox: [number, number, number, number] = [
    toNormY(safeT),
    toNormX(safeL),
    toNormY(safeB),
    toNormX(safeR),
  ];

  const coverBox: [number, number, number, number] = [
    Math.min(coverFallback[0], toNormY(bMinY)),
    Math.min(coverFallback[1], toNormX(bMinX)),
    Math.max(coverFallback[2], toNormY(bMaxY)),
    Math.max(coverFallback[3], toNormX(bMaxX)),
  ];

  const getRowSpanAt = (origY: number): { left: number; right: number } | null => {
    const wy = clamp(Math.round(((origY - roiY1) / roiH) * wh), 0, wh - 1);
    if (rowLeft[wy] === -1 || rowRight[wy] <= rowLeft[wy]) return null;
    const rawL = roiX1 + (rowLeft[wy] / ww) * roiW;
    const rawR = roiX1 + (rowRight[wy] / ww) * roiW;
    const margin = Math.max(4, (rawR - rawL) * 0.08);
    if (rawR - rawL <= margin * 2 + 8) return null;
    return { left: rawL + margin, right: rawR - margin };
  };

  return {
    isBubble: true,
    bgColor,
    textColor,
    roiX: roiX1,
    roiY: roiY1,
    roiW,
    roiH,
    alphaMask: finalAlpha,
    textBox,
    coverBox,
    getRowSpanAt,
  };
}
