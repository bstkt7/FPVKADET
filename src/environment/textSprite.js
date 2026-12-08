import * as THREE from 'three';

// ── Текстовые спрайты и вспомогательные пути ──────────────────────────────────
// Один модуль на весь проект: и детская «Академия» (подписи уроков, номера
// колец), и боевой режим (номера колец, плашка «СТАРТ») рисуют одинаково.

/** Прямоугольник со скруглёнными углами (совместимо со старыми canvas) */
export function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}

/**
 * Табличка с текстом. Спрайт всегда смотрит в камеру.
 * @param {string} text
 * @param {string} color   цвет текста
 * @param {string} bg      фон плашки
 * @param {number} worldHeight высота плашки в мировых единицах
 */
export function makeTextSprite(text, color = '#ffffff', bg = 'rgba(4,10,18,0.78)', worldHeight = 0.62) {
    const font = 'bold 46px "DM Sans", "Segoe UI", system-ui, sans-serif';
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    const tw = Math.ceil(probe.measureText(text).width);

    const c = document.createElement('canvas');
    c.width = Math.max(64, tw + 56);
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = bg;
    roundRectPath(ctx, 4, 26, c.width - 8, 76, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, c.width / 2, 65);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(worldHeight * (c.width / c.height), worldHeight, 1);
    sp.renderOrder = 20;
    return sp;
}

/** Детерминированный генератор случайных чисел (одинаковые карты при каждом запуске) */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
