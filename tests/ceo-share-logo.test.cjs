'use strict';
// Owner 2026-12-13: "logo spaans gelijktrekken". The CEO share images use the same logo in every language:
// "Content" white, "Scale" purple. The Spanish one had an all-white logo. Decoded in Chromium (no image library needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// Logo areas on the 1200 × 628 share images: "Content" and "Scale" (the last five letters).
const AREAS = {
  nl: { content: [41, 61, 190, 38], scale: [239, 61, 129, 38] },
  en: { content: [56, 70, 190, 37], scale: [252, 70, 130, 37] },
  es: { content: [56, 86, 235, 46], scale: [298, 86, 156, 46] },
};

test('CEO share images: "Content" is white and "Scale" is purple in NL, EN and ES', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const lang of Object.keys(AREAS)) {
      const b64 = fs.readFileSync(path.join(__dirname, '../public/ceo-assets/share-' + lang + '.jpg')).toString('base64');
      const [content, scale] = await page.evaluate(async ({ b64, areas }) => {
        const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
        const mean = ([x, y, w, h]) => { const d = ctx.getImageData(x, y, w, h).data, s = [0, 0, 0]; let n = 0;
          for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 170) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
          return s.map(v => v / n); };
        return [mean(areas.content), mean(areas.scale)];
      }, { b64, areas: AREAS[lang] });
      const [r, g, b] = scale;
      assert.ok(b - g > 45 && r - g > 10, lang + ' "Scale" is purple, got ' + scale.map(Math.round));
      assert.ok(Math.min(...content) > 200 && content[2] - content[1] < 25, lang + ' "Content" is white, got ' + content.map(Math.round));
    }
  } finally { await browser.close(); }
});
