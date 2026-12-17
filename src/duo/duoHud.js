import { DUO_PLAYER_COLORS } from './duoInput.js';
import { getViewports, formatDuoTime } from './duoLayout.js';

// ══════════════════════════════════════════════════════════════════════════════
//  HUD режима «Дуэль двух пилотов». Рисуется на отдельном 2D-канвасе поверх
//  WebGL, по одному набору показаний на каждый вид (после обрезки по viewport).
// ══════════════════════════════════════════════════════════════════════════════

const MONO = '"JetBrains Mono", "Consolas", monospace';
const SANS = '"DM Sans", "Segoe UI", sans-serif';
const INK = 'rgba(4,11,20,0.82)';
const WHITE = '#f5fbff';
const MUTED = 'rgba(232,244,255,0.62)';
const DIM = 'rgba(232,244,255,0.38)';
const GREEN = '#7dffae';

function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function pill(ctx, x, y, w, h, { fill = INK, stroke = 'rgba(255,255,255,0.14)', lineWidth = 1, r = 8 } = {}) {
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
    }
}

function setFont(ctx, px, weight = 700, family = MONO) {
    ctx.font = `${weight} ${Math.max(7, px)}px ${family}`;
}

/** Подобрать размер шрифта, чтобы строка уместилась в maxWidth. */
function fitFont(ctx, text, maxWidth, size, minSize = 8, weight = 700, family = MONO) {
    let s = size;
    for (; s > minSize; s -= 1) {
        setFont(ctx, s, weight, family);
        if (ctx.measureText(text).width <= maxWidth) break;
    }
    setFont(ctx, Math.max(s, minSize), weight, family);
    return Math.max(s, minSize);
}

function drawCentered(ctx, text, cx, y, fill, px, weight = 700, family = MONO, shadow = true) {
    setFont(ctx, px, weight, family);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (shadow) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(text, cx + 1.5, y + 2);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, cx, y);
}

function drawNotice(ctx, vp, text, accent, yRatio = 0.67) {
    const fs = fitFont(ctx, text, vp.w - 48, 15, 9, 700);
    const tw = ctx.measureText(text).width;
    const w = Math.min(vp.w - 28, tw + 42);
    const h = 40;
    const x = vp.x + (vp.w - w) / 2;
    const y = vp.y + vp.h * yRatio - h / 2;
    pill(ctx, x, y, w, h, { fill: 'rgba(12,7,11,0.90)', stroke: accent, lineWidth: 1.5, r: 8 });
    ctx.fillStyle = accent;
    ctx.fillRect(x + 1, y + 9, 3, h - 18);
    setFont(ctx, fs, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, vp.x + vp.w / 2, y + h / 2 + 0.5);
}

function drawPlayerHud(ctx, vp, player, index, state) {
    const color = DUO_PLAYER_COLORS[index];
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();

    // Лёгкие затемнения сверху и снизу — плашки читаются на любом фоне.
    const topGrad = ctx.createLinearGradient(0, vp.y, 0, vp.y + 175);
    topGrad.addColorStop(0, 'rgba(2,7,13,0.66)');
    topGrad.addColorStop(1, 'rgba(2,7,13,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(vp.x, vp.y, vp.w, 175);
    const botGrad = ctx.createLinearGradient(0, vp.y + vp.h - 160, 0, vp.y + vp.h);
    botGrad.addColorStop(0, 'rgba(2,7,13,0)');
    botGrad.addColorStop(1, 'rgba(2,7,13,0.72)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(vp.x, vp.y + vp.h - 160, vp.w, 160);

    // ── Карточка пилота: имя, время, прогресс ───────────────────────────────
    const pad = 18;
    const cardX = vp.x + pad;
    const cardY = vp.y + 64;
    const cardW = Math.min(246, vp.w - pad * 2);
    const cardH = 95;
    pill(ctx, cardX, cardY, cardW, cardH, { fill: 'rgba(4,12,22,0.78)', stroke: `${color}66`, lineWidth: 1.2, r: 9 });
    ctx.fillStyle = color;
    rr(ctx, cardX, cardY + 8, 4, cardH - 16, 2);
    ctx.fill();

    setFont(ctx, 12, 700);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(`ИГРОК ${index + 1}`, cardX + 16, cardY + 21);

    // Мини-подпись справа: место после финиша либо напоминание, что урон отключён.
    ctx.textAlign = 'right';
    setFont(ctx, 9, 600);
    ctx.fillStyle = player.finished ? DIM : GREEN;
    const rightTag = player.finished
        ? (player.rank === 1 ? '1-Е МЕСТО' : '2-Е МЕСТО')
        : 'БЕЗ УРОНА';
    ctx.fillText(rightTag, cardX + cardW - 12, cardY + 21);

    const shownTime = player.finished ? player.finishTimeMs : player.timerMs;
    ctx.textAlign = 'left';
    setFont(ctx, Math.min(30, Math.max(21, cardW * 0.135)), 700);
    ctx.fillStyle = WHITE;
    ctx.fillText(formatDuoTime(shownTime), cardX + 15, cardY + 55);

    const total = player.checkpointTotal;
    const passed = player.nextCheckpointIndex;
    ctx.textAlign = 'left';
    setFont(ctx, 10.5, 600);
    ctx.fillStyle = player.finished ? color : MUTED;
    const gateText = player.finished
        ? 'ФИНИШ ПРОЙДЕН'
        : `ВОРОТА ${String(Math.min(passed + 1, total)).padStart(2, '0')} / ${total}`;
    ctx.fillText(gateText, cardX + 16, cardY + 74);

    // Полоса прогресса: заполнена долей пройденных ворот.
    const barX = cardX + 16;
    const barY = cardY + cardH - 10;
    const barW = cardW - 32;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    rr(ctx, barX, barY, barW, 3, 1.5);
    ctx.fill();
    const frac = total > 0 ? Math.min(1, passed / total) : 0;
    if (frac > 0) {
        ctx.fillStyle = color;
        rr(ctx, barX, barY, Math.max(2, barW * frac), 3, 1.5);
        ctx.fill();
    }

    // ── Скорость и высота ─────────────────────────────────────────────────────
    const speedY = vp.y + vp.h - 24;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    setFont(ctx, 25, 700);
    ctx.fillStyle = WHITE;
    const speedStr = String(Math.round(player.speedKmh));
    ctx.fillText(speedStr, vp.x + pad, speedY);
    const sw = ctx.measureText(speedStr).width;
    setFont(ctx, 10.5, 600);
    ctx.fillStyle = MUTED;
    ctx.fillText('км/ч', vp.x + pad + sw + 6, speedY);
    ctx.fillStyle = DIM;
    ctx.fillText(`ВЫСОТА ${player.altitude.toFixed(1)} м`, vp.x + pad, speedY - 30);

    // ── Статус геймпада в правом нижнем углу ─────────────────────────────────
    const cnx = vp.x + vp.w - pad;
    const connected = player.connected;
    setFont(ctx, 10.5, 600);
    ctx.textAlign = 'right';
    ctx.fillStyle = connected ? MUTED : '#ff6575';
    const padText = connected
        ? `${player.displayName || 'Геймпад'}  ·  P${index + 1}`
        : 'ГЕЙМПАД НЕ ПОДКЛЮЧЁН';
    ctx.fillText(padText, cnx, speedY);
    const pw = ctx.measureText(padText).width;
    ctx.fillStyle = connected ? '#68ff9e' : '#ff6575';
    ctx.beginPath();
    ctx.arc(cnx - pw - 10, speedY - 4, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // ── Подсказка: следующие ворота и расстояние до них ──────────────────────
    let hintText;
    let hintColor = color;
    if (player.finished) {
        hintText = player.rank === 1 ? 'ФИНИШ! ТЫ ПОБЕДИЛ' : 'ФИНИШ! ЗАЕЗД ЗАВЕРШЁН';
        hintColor = player.rank === 1 ? '#ffd75a' : color;
    } else if (player.nextLabel) {
        hintText = `ДАЛЬШЕ: ${player.nextLabel}  ·  ${Math.max(0, Math.round(player.distanceToNext))} м`;
    } else {
        hintText = 'СЛЕДУЙ ЗА МАРКЕРОМ СВОЕГО ЦВЕТА';
    }
    const hintMaxW = vp.w - 36;
    const hintW = Math.min(hintMaxW, 430);
    const hintX = vp.x + (vp.w - hintW) / 2;
    const hintY = vp.y + vp.h - 84;
    const hintFont = fitFont(ctx, hintText, hintW - 30, 12.5, 8.5, 700);
    pill(ctx, hintX, hintY, hintW, 36, { fill: 'rgba(4,12,22,0.84)', stroke: `${hintColor}80`, lineWidth: 1.2, r: 8 });
    ctx.fillStyle = hintColor;
    ctx.fillRect(hintX + 12, hintY + 11, 3, 14);
    setFont(ctx, hintFont, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WHITE;
    ctx.fillText(hintText, hintX + hintW / 2 + 2, hintY + 18.5);

    // ── Экранные уведомления (краш / потеря геймпада) ─────────────────────────
    if (player.connected === false && state.phase === 'racing') {
        drawNotice(ctx, vp, 'ГЕЙМПАД ОТКЛЮЧЁН — ПОДКЛЮЧИТЕ ЕГО СНОВА', '#ff6575', 0.56);
    } else if (player.crashed && player.respawnInMs > 0 && state.phase === 'racing') {
        const sec = Math.max(0, player.respawnInMs / 1000).toFixed(1);
        drawNotice(ctx, vp, `ВОЗВРАЩАЕМСЯ К ПОСЛЕДНИМ ВОРОТАМ… ${sec} с`, '#ffb44a', 0.58);
    }

    // ── Обратный отсчёт ───────────────────────────────────────────────────────
    if (state.phase === 'countdown' && state.countdownRemaining > 0) {
        const num = Math.min(3, Math.ceil(state.countdownRemaining));
        const big = Math.max(68, Math.min(190, Math.min(vp.w, vp.h) * 0.34));
        const cx = vp.x + vp.w / 2;
        const cy = vp.y + vp.h * 0.5;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        setFont(ctx, big, 700);
        ctx.lineWidth = Math.max(5, big * 0.055);
        ctx.strokeStyle = 'rgba(2,8,15,0.8)';
        ctx.strokeText(String(num), cx, cy);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 28;
        ctx.fillText(String(num), cx, cy);
        ctx.shadowBlur = 0;
        const subSize = Math.max(10, Math.min(16, vp.w * 0.028));
        ctx.lineWidth = 4;
        setFont(ctx, subSize, 700);
        ctx.strokeStyle = 'rgba(2,8,15,0.8)';
        ctx.strokeText('ПРИГОТОВЬСЯ!', cx, cy + big * 0.62);
        ctx.fillStyle = WHITE;
        ctx.fillText('ПРИГОТОВЬСЯ!', cx, cy + big * 0.62);
        ctx.restore();
    }

    if (state.startBannerRemaining > 0) {
        const big = Math.max(54, Math.min(142, Math.min(vp.w, vp.h) * 0.24));
        const cx = vp.x + vp.w / 2;
        const cy = vp.y + vp.h * 0.5;
        ctx.save();
        ctx.globalAlpha = Math.min(1, state.startBannerRemaining * 2.6);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        setFont(ctx, big, 700);
        ctx.lineWidth = Math.max(5, big * 0.06);
        ctx.strokeStyle = 'rgba(2,8,15,0.85)';
        ctx.strokeText('СТАРТ!', cx, cy);
        ctx.fillStyle = WHITE;
        ctx.shadowColor = color;
        ctx.shadowBlur = 30;
        ctx.fillText('СТАРТ!', cx, cy);
        ctx.restore();
    }

    // ── Объявление о финише одного из игроков ────────────────────────────────
    if (state.announcement && state.announcement.remaining > 0) {
        const a = state.announcement;
        const alpha = Math.min(1, a.remaining * 2.5, (a.total - a.remaining) * 5 + 0.15);
        const text = a.text;
        fitFont(ctx, text, vp.w - 80, 19, 11, 700);
        const tw = ctx.measureText(text).width;
        const w = Math.min(vp.w - 28, tw + 46);
        const h = 52;
        const x = vp.x + (vp.w - w) / 2;
        const y = vp.y + vp.h * 0.33;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        pill(ctx, x, y, w, h, { fill: 'rgba(4,12,22,0.93)', stroke: a.color || '#ffd75a', lineWidth: 2, r: 10 });
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, vp.x + vp.w / 2, y + h / 2 + 1);
        ctx.restore();
    }

    ctx.restore();
}

function drawDivider(ctx, width, height, layout) {
    ctx.save();
    const vertical = layout !== 'rows';
    const grad = vertical
        ? ctx.createLinearGradient(0, 0, 0, height)
        : ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, DUO_PLAYER_COLORS[0]);
    grad.addColorStop(0.5, 'rgba(255,255,255,0.92)');
    grad.addColorStop(1, DUO_PLAYER_COLORS[1]);
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = grad;
    if (vertical) ctx.fillRect(Math.round(width / 2) - 2, 0, 4, height);
    else ctx.fillRect(0, Math.round(height / 2) - 2, width, 4);
    ctx.shadowBlur = 0;

    // Круглый значок VS на пересечении.
    const cx = vertical ? width / 2 : width / 2;
    const cy = vertical ? height / 2 : height / 2;
    const r = 27;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#06111d';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.86)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.55, Math.PI * 1.45);
    ctx.strokeStyle = DUO_PLAYER_COLORS[0];
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.strokeStyle = DUO_PLAYER_COLORS[1];
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 17px ${SANS}`;
    ctx.fillText('VS', cx, cy + 1);
    ctx.restore();
}

/**
 * Нарисовать весь HUD. state:
 *   { phase, layout, countdownRemaining, startBannerRemaining, announcement,
 *     players: [{ connected, displayName, timerMs, finishTimeMs, finished, rank,
 *                 checkpointTotal, nextCheckpointIndex, nextLabel, distanceToNext,
 *                 speedKmh, altitude, crashed, respawnInMs }] }
 */
export function drawDuoHud(ctx, width, height, state) {
    if (!ctx || width <= 0 || height <= 0) return;
    ctx.clearRect(0, 0, width, height);
    const viewports = getViewports(width, height, state.layout);
    for (let i = 0; i < 2; i++) {
        const player = state.players?.[i];
        if (!player) continue;
        drawPlayerHud(ctx, viewports[i], player, i, state);
    }
    drawDivider(ctx, width, height, state.layout);
}
