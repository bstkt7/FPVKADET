// Геометрия двух видов на экране. Координаты — CSS-пиксели, начало в левом
// верхнем углу. Используется и рендерером, и HUD, чтобы разделитель и виды
// всегда совпадали.

export const DUO_LAYOUTS = Object.freeze({
    columns: Object.freeze({
        id: 'columns',
        label: 'СЛЕВА / СПРАВА',
        hint: 'Вертикальный сплитскрин',
    }),
    rows: Object.freeze({
        id: 'rows',
        label: 'СВЕРХУ / СНИЗУ',
        hint: 'Горизонтальный сплитскрин',
    }),
});

export function getViewports(width, height, layout = 'columns') {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    if (layout === 'rows') {
        const top = Math.floor(h / 2);
        return [
            { x: 0, y: 0, w, h: top },
            { x: 0, y: top, w, h: h - top },
        ];
    }
    const left = Math.floor(w / 2);
    return [
        { x: 0, y: 0, w: left, h },
        { x: left, y: 0, w: w - left, h },
    ];
}

export function formatDuoTime(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.--';
    const safe = Math.max(0, ms);
    const totalSec = safe / 1000;
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    const cs = Math.floor((safe % 1000) / 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
