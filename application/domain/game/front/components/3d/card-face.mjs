/**
 * Лицо GLB-карты: арт берётся из background-image DOM-карты и рисуется в
 * CanvasTexture. На hover в текстуру добавляются кнопка «Разыграть» и «i» —
 * ровно те элементы, что в 2D навешиваются на карту CSS-ом.
 */

/** Множитель текстуры: 120×180 px карты → 360×540 пикселей текстуры */
const FACE_SCALE = 3;
/** Радиус скругления карты в CSS-px (совпадает с .card-event border-radius) */
const CARD_RADIUS_PX = 10;
/** Геометрия кнопок на карте в CSS-px (снята с DOM-карты: 120×180) */
export const CARD_INFO_BTN = { size: 30, right: 10, top: 10 };
export const CARD_PLAY_BTN = { height: 36 };

const imageCache = new Map();

/** Загрузка картинки карты (CORS: сервер отдаёт Access-Control-Allow-Origin: *) */
export function loadCardImage(url) {
  if (!url) return Promise.resolve(null);
  if (imageCache.has(url)) return imageCache.get(url);
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Перерисовать canvas лица карты.
 * @param {HTMLCanvasElement} canvas
 * @param {{image?:HTMLImageElement|null, width?:number, height?:number,
 *          playLabel?:string, hovered?:boolean, played?:boolean, selectable?:boolean}} opts
 */
export function paintCardFaceCanvas(canvas, opts) {
  const {
    image = null,
    width = 120,
    height = 180,
    playLabel = '',
    hovered = false,
    played = false,
    selectable = false,
  } = opts || {};
  const s = FACE_SCALE;
  const cw = Math.max(8, Math.round(width * s));
  const ch = Math.max(8, Math.round(height * s));
  if (canvas.width !== cw) canvas.width = cw;
  if (canvas.height !== ch) canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.clearRect(0, 0, cw, ch);
  ctx.save();
  roundRectPath(ctx, 0, 0, cw, ch, CARD_RADIUS_PX * s);
  ctx.clip();

  if (image) {
    if (played) ctx.filter = 'grayscale(1)';
    ctx.drawImage(image, 0, 0, cw, ch);
    ctx.filter = 'none';
  } else {
    ctx.fillStyle = '#3b3f4a';
    ctx.fillRect(0, 0, cw, ch);
  }

  if (selectable) {
    // Как inset box-shadow lightgreen в 2D
    ctx.strokeStyle = 'rgba(144, 238, 144, 0.9)';
    ctx.lineWidth = 5 * s;
    ctx.strokeRect(0, 0, cw, ch);
  }

  if (hovered) {
    // Кнопка «i» — жёлтый кружок справа сверху (card-info-btn)
    const d = CARD_INFO_BTN.size * s;
    const ix = cw - CARD_INFO_BTN.right * s - d;
    const iy = CARD_INFO_BTN.top * s;
    ctx.beginPath();
    ctx.arc(ix + d / 2, iy + d / 2, d / 2 - s, 0, Math.PI * 2, false);
    ctx.fillStyle = '#f4e205';
    ctx.fill();
    ctx.lineWidth = 1.5 * s;
    ctx.strokeStyle = 'rgba(30, 24, 10, 0.85)';
    ctx.stroke();
    ctx.fillStyle = '#231b0c';
    ctx.font = `bold italic ${Math.round(20 * s)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('i', ix + d / 2, iy + d / 2 + s);

    // Кнопка «Разыграть» — синяя плашка во всю ширину внизу (play-btn)
    if (playLabel) {
      const bh = CARD_PLAY_BTN.height * s;
      const by = ch - bh;
      ctx.fillStyle = 'rgba(63, 81, 181, 0.87)';
      ctx.fillRect(0, by, cw, bh);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = Math.max(1, 1 * s);
      ctx.strokeRect(0.5, by + 0.5, cw - 1, bh - 1);
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.round(16 * s)}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(playLabel, cw / 2, by + bh / 2);
    }
  }
  ctx.restore();
  return true;
}
