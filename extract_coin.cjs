const { Jimp } = require('jimp');
const path = require('path');

async function extractCoin() {
  const src = path.join(__dirname, 'nj_logo2.png');
  const out = path.join(__dirname, 'src/assets/nj_investment_logo.png');

  const img = await Jimp.read(src);
  const W = img.bitmap.width;
  const H = img.bitmap.height;
  console.log(`Original size: ${W}x${H}`);

  // The coin is in the upper-center portion of the mockup image
  // Original: 1408x768, crop to just the coin region
  // Coin appears centered around x~685, y~280 with radius ~220px
  // Crop generously: x=380, y=20, w=620, h=510
  const cropX = 380, cropY = 20, cropW = 620, cropH = 455;
  img.crop({ x: cropX, y: cropY, w: cropW, h: cropH });
  console.log(`Cropped to coin region: ${cropW}x${cropH}`);

  const bitmap = img.bitmap;
  const bW = bitmap.width;
  const bH = bitmap.height;
  const data = bitmap.data;

  function getIdx(x, y) { return (y * bW + x) * 4; }

  function isBg(x, y) {
    const i = getIdx(x, y);
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const saturation = mx === 0 ? 0 : (mx - mn) / mx;
    // Gray/white wall: high brightness, low saturation
    // Also catch dark gray shadows (low brightness but still low saturation)
    const brightness = (r + g + b) / 3;
    return saturation < 0.15 && (r > 80 || brightness < 60);
  }

  const visited = new Uint8Array(bW * bH);

  function floodFill(startX, startY) {
    const stack = [[startX, startY]];
    while (stack.length > 0) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= bW || y < 0 || y >= bH) continue;
      const vi = y * bW + x;
      if (visited[vi]) continue;
      if (!isBg(x, y)) continue;
      visited[vi] = 1;
      data[getIdx(x, y) + 3] = 0;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  }

  // Flood fill from all 4 borders
  for (let x = 0; x < bW; x++) {
    floodFill(x, 0);
    floodFill(x, bH - 1);
  }
  for (let y = 0; y < bH; y++) {
    floodFill(0, y);
    floodFill(bW - 1, y);
  }

  // Find bounding box of visible (non-transparent) pixels
  let minX = bW, maxX = 0, minY = bH, maxY = 0;
  for (let y = 0; y < bH; y++) {
    for (let x = 0; x < bW; x++) {
      const alpha = data[getIdx(x, y) + 3];
      if (alpha > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  console.log(`Coin bounds: x=${minX}-${maxX}, y=${minY}-${maxY}`);

  // Add small padding
  const pad = 10;
  const fx = Math.max(0, minX - pad);
  const fy = Math.max(0, minY - pad);
  const fw = Math.min(bW, maxX + pad) - fx;
  const fh = Math.min(bH, maxY + pad) - fy;

  img.crop({ x: fx, y: fy, w: fw, h: fh });
  console.log(`Final crop: ${fw}x${fh}`);

  // Make square
  const side = Math.max(fw, fh);
  const square = new Jimp({ width: side, height: side, color: 0x00000000 });
  const ox = Math.round((side - fw) / 2);
  const oy = Math.round((side - fh) / 2);
  square.composite(img, ox, oy);

  await square.write(out);
  console.log(`Saved: ${out} (${side}x${side})`);
}

extractCoin().catch(console.error);
