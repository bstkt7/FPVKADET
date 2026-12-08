import * as THREE from 'three';

// ═════════════════════════════════════════════════════════════════════════════
//  HUD в стиле стартового экрана: тёмные панели, один акцентный цвет,
//  цвет только там, где он что-то значит (низкий заряд, повреждения, сбой).
// ═════════════════════════════════════════════════════════════════════════════

// Палитра — совпадает со StartScreen.jsx
const ACCENT = '#00e676';
const TEXT   = '#f2f5f7';
const MUTED  = 'rgba(242,245,247,0.55)';
const DIM    = 'rgba(242,245,247,0.32)';
const LINE   = 'rgba(255,255,255,0.12)';
const PANEL  = 'rgba(5,8,12,0.66)';
const WARN   = '#ffc857';   // приглушённый янтарный
const DANGER = '#ff5252';

// Шрифты. Если в tokens.js у тебя другие T.mono / T.sans — подставь их сюда.
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const SANS = '"Inter", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

// Масштаб интерфейса: растёт вместе с размером canvas, чтобы HUD не был мелким
let S = 1;
function uiScale(W, H) {
    return Math.max(1, Math.min(2, Math.min(W / 1280, H / 720)));
}
const u = n => n * S;

// ─────────────────────────────────────────────────────────────────────────────
// Утилиты
// ─────────────────────────────────────────────────────────────────────────────
function formatTime(ms) {
    if (!ms || ms < 0) return '00:00.00';
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${m > 0 ? m + ':' : ''}${String(s).padStart(m > 0 ? 2 : 1, '0')}.${String(cs).padStart(2, '0')}`;
}

const _smooth = {};
function smoothVal(key, target, alpha = 0.12) {
    if (_smooth[key] === undefined) _smooth[key] = target;
    _smooth[key] += (target - _smooth[key]) * alpha;
    return _smooth[key];
}

function calcRelativeAngle(droneRotY, dx, dz) {
    const fX = -Math.sin(droneRotY);
    const fZ = -Math.cos(droneRotY);
    const cross = fX * dz - fZ * dx;
    const dot = fX * dx + fZ * dz;
    return Math.atan2(cross, dot);
}

function normalizeAngle(angle) {
    while (angle > Math.PI) angle -= 2 * Math.PI;
    while (angle < -Math.PI) angle += 2 * Math.PI;
    return angle;
}

// ─────────────────────────────────────────────────────────────────────────────
// Рисовальные помощники
// ─────────────────────────────────────────────────────────────────────────────
function font(size, weight = 500, mono = true) {
    return `${weight} ${(size * S).toFixed(1)}px ${mono ? MONO : SANS}`;
}

function setSpacing(ctx, px) {
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(px * S).toFixed(1)}px`;
}

function text(ctx, str, x, y, o = {}) {
    const { size = 12, weight = 500, mono = true, color = TEXT, align = 'left', base = 'alphabetic', spacing = 0 } = o;
    ctx.font = font(size, weight, mono);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = base;
    setSpacing(ctx, spacing);
    ctx.fillText(str, x, y);
    setSpacing(ctx, 0);
}

function measure(ctx, str, size, weight = 500, mono = true, spacing = 0) {
    ctx.font = font(size, weight, mono);
    setSpacing(ctx, spacing);
    const w = ctx.measureText(str).width;
    setSpacing(ctx, 0);
    return w;
}

/** Тёмная панель с тонкой рамкой и акцентной полоской сверху — как на стартовом экране */
function panel(ctx, x, y, w, h, { accent = true, color = ACCENT } = {}) {
    ctx.save();
    ctx.fillStyle = PANEL;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, u(4)); ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, u(4)); ctx.stroke();
    if (accent) {
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = color;
        ctx.fillRect(x + u(14), y - 1, u(48), 2);
    }
    ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Телеметрия
// ─────────────────────────────────────────────────────────────────────────────
const ROW_PITCH = 38;

function drawTelRow(ctx, x, y, w, label, ratio, value, unit, color = ACCENT) {
    const r = Math.min(1, Math.max(0, ratio));
    const base = y + u(15);

    text(ctx, label, x, base, { size: 10.5, weight: 600, color: MUTED, spacing: 1.8 });

    let rx = x + w;
    if (unit) {
        text(ctx, unit, rx, base, { size: 11, color: DIM, align: 'right' });
        rx -= measure(ctx, unit, 11) + u(4);
    }
    text(ctx, value, rx, base, {
        size: 18, weight: 700, align: 'right',
        color: color === ACCENT ? TEXT : color,
    });

    const by = y + u(24), bh = Math.max(2, u(3));
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(x, by, w, bh);
    if (r > 0) {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = color;
        ctx.fillRect(x, by, w * r, bh);
        ctx.restore();
    }
}

/** Панель с рядами телеметрии. Возвращает её высоту. */
function drawTelemetryPanel(ctx, x, y, w, rows) {
    const pad = u(16);
    const h = pad + (rows.length - 1) * u(ROW_PITCH) + u(27) + u(14);
    panel(ctx, x, y, w, h);
    rows.forEach((r, i) => {
        drawTelRow(ctx, x + pad, y + pad + i * u(ROW_PITCH), w - pad * 2,
            r.label, r.ratio, r.value, r.unit, r.color);
    });
    return h;
}

// ─────────────────────────────────────────────────────────────────────────────
// Таймер круга
// ─────────────────────────────────────────────────────────────────────────────
function drawTimerPanel(ctx, x, y, w, raceTimer) {
    if (!raceTimer) return 0;
    const hasStarted = raceTimer.running || raceTimer.lapCount > 0;
    const timeMs = raceTimer.running ? raceTimer.elapsed : (raceTimer.lapTime || 0);
    const hist = raceTimer.lapHistory && raceTimer.lapHistory.length > 0;
    const h = u(hist ? 98 : 74);
    const pad = u(16);

    panel(ctx, x, y, w, h);

    text(ctx, hasStarted ? 'ВРЕМЯ КРУГА' : 'ОЖИДАНИЕ СТАРТА', x + pad, y + u(26),
        { size: 10.5, weight: 600, color: MUTED, spacing: 1.8 });

    text(ctx, formatTime(timeMs), x + pad, y + u(60),
        { size: 28, weight: 700, color: hasStarted ? TEXT : DIM });

    if (hist) {
        const last = raceTimer.lapHistory[raceTimer.lapHistory.length - 1];
        const ly = y + u(84);
        text(ctx, 'ПРОШЛЫЙ', x + pad, ly, { size: 10.5, weight: 600, color: MUTED, spacing: 1.4 });
        text(ctx, formatTime(last.time), x + pad + u(78), ly, { size: 13, weight: 700, color: TEXT });

        if (last.delta !== null && last.delta !== undefined) {
            const faster = last.delta < 0;
            text(ctx, `${faster ? '−' : '+'}${formatTime(Math.abs(last.delta))}`, x + w - pad, ly,
                { size: 13, weight: 700, color: faster ? ACCENT : DANGER, align: 'right' });
        } else {
            text(ctx, 'БАЗОВОЕ', x + w - pad, ly, { size: 10.5, weight: 600, color: DIM, align: 'right', spacing: 1.2 });
        }
    }
    return h;
}

// ─────────────────────────────────────────────────────────────────────────────
// Компас
// ─────────────────────────────────────────────────────────────────────────────
function drawCompass(ctx, cx, top, normYaw, droneState, gateObjects, nextGateIdx) {
    const cW = u(480);
    const cH = u(46);
    const cX = cx - cW / 2;
    const degsPerPx = 90 / (cW / 2.5);
    const cardinals = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];

    panel(ctx, cX, top, cW, cH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(cX + 1, top, cW - 2, cH);
    ctx.clip();

    for (let tickDeg = 0; tickDeg < 360; tickDeg += 15) {
        let diff = tickDeg - normYaw;
        diff = ((diff + 180) % 360 + 360) % 360 - 180;

        const px = cx + diff / degsPerPx;
        if (px < cX || px > cX + cW) continue;

        const isMain = tickDeg % 90 === 0;
        const isSub = tickDeg % 45 === 0;
        const alpha = Math.max(0, 1 - Math.abs(px - cx) / (cW / 2));

        ctx.beginPath();
        ctx.moveTo(px, top + u(10));
        ctx.lineTo(px, top + u(10) + u(isMain ? 11 : isSub ? 8 : 5));
        ctx.strokeStyle = `rgba(242,245,247,${(isMain ? 0.9 : isSub ? 0.5 : 0.22) * alpha})`;
        ctx.lineWidth = Math.max(1, u(isMain ? 1.6 : 1));
        ctx.stroke();

        if (isMain || isSub) {
            text(ctx, cardinals[tickDeg / 45], px, top + u(33), {
                size: isMain ? 13 : 11,
                weight: isMain ? 700 : 500,
                color: `rgba(242,245,247,${(isMain ? 1 : 0.6) * alpha})`,
                align: 'center',
                base: 'middle',
            });
        }
    }

    // Маркеры колец
    if (gateObjects?.length > 0 && droneState) {
        const dp = droneState.position;
        [
            { idx: nextGateIdx, alpha: 1.0, size: 3.5 },
            { idx: (nextGateIdx + 1) % gateObjects.length, alpha: 0.4, size: 2.5 },
        ].forEach(g => {
            if (g.idx >= gateObjects.length) return;
            const gp = gateObjects[g.idx];
            const angRad = Math.atan2(gp.position.x - dp.x, -(gp.position.z - dp.z));
            const angDeg = ((THREE.MathUtils.radToDeg(angRad) % 360) + 360) % 360;

            let diff = angDeg - normYaw;
            diff = ((diff + 180) % 360 + 360) % 360 - 180;
            const px = cx + diff / degsPerPx;
            if (px < cX || px > cX + cW) return;

            const distAlpha = Math.max(0, 1 - Math.abs(px - cx) / (cW / 2));
            ctx.globalAlpha = g.alpha * distAlpha;
            ctx.fillStyle = ACCENT;
            ctx.beginPath();
            ctx.arc(px, top + cH - u(7), u(g.size), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        });
    }
    ctx.restore();

    // Центральный указатель
    ctx.save();
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.moveTo(cx - u(5), top - 1);
    ctx.lineTo(cx + u(5), top - 1);
    ctx.lineTo(cx, top + u(7));
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    return cH;
}

// ─────────────────────────────────────────────────────────────────────────────
// Указатель следующего кольца
// ─────────────────────────────────────────────────────────────────────────────
function drawGatePointer(ctx, cx, cy, relAngle, dist, gateIdx) {
    const R = u(32);

    ctx.save();
    ctx.translate(cx, cy);

    // Тонкое кольцо-орбита
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();

    text(ctx, `КОЛЬЦО ${gateIdx + 1}`, 0, -u(8), {
        size: 9, weight: 600, color: MUTED, align: 'center', base: 'middle', spacing: 1.4,
    });
    text(ctx, `${dist} м`, 0, u(9), {
        size: 17, weight: 700, color: TEXT, align: 'center', base: 'middle',
    });

    // Стрелка по орбите
    ctx.rotate(relAngle);
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.moveTo(0, -R - u(8));
    ctx.lineTo(u(7), -R + u(5));
    ctx.lineTo(0, -R + u(1));
    ctx.lineTo(-u(7), -R + u(5));
    ctx.closePath();
    ctx.fill();

    ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Авиагоризонт
// ─────────────────────────────────────────────────────────────────────────────
function drawAttitudeHUD(ctx, cx, cy, rotation, velocity) {
    ctx.save();

    const fovScale = 4.5 * S;
    const clipSize = 380 * S;
    const colorLine = 'rgba(242,245,247,0.6)';
    const colorLineNeg = 'rgba(242,245,247,0.28)';
    const colorText = 'rgba(242,245,247,0.75)';

    const pitch = rotation.x;
    const roll = rotation.z;
    const yaw = rotation.y;

    ctx.beginPath();
    ctx.rect(cx - clipSize / 2, cy - clipSize / 2, clipSize, clipSize);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(roll);
    ctx.translate(0, THREE.MathUtils.radToDeg(pitch) * fovScale);

    ctx.lineWidth = Math.max(1, u(1));
    ctx.font = font(11, 500);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = -80; i <= 80; i += 10) {
        if (i === 0) continue;

        const yOffset = -i * fovScale;
        const width = ((i % 20 === 0) ? 64 : 32) * S;
        const tickDir = (i > 0 ? 4 : -4) * S;

        ctx.beginPath();
        if (i < 0) {
            ctx.setLineDash([6 * S, 4 * S]);
            ctx.strokeStyle = colorLineNeg;
        } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = colorLine;
        }
        ctx.moveTo(-width / 2, yOffset); ctx.lineTo(width / 2, yOffset);
        ctx.moveTo(-width / 2, yOffset); ctx.lineTo(-width / 2, yOffset + tickDir);
        ctx.moveTo(width / 2, yOffset);  ctx.lineTo(width / 2, yOffset + tickDir);
        ctx.stroke();

        if (i % 20 === 0) {
            ctx.setLineDash([]);
            ctx.font = font(11, 500);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = i < 0 ? DIM : colorText;
            ctx.fillText(Math.abs(i), -width / 2 - u(14), yOffset);
            ctx.fillText(Math.abs(i), width / 2 + u(14), yOffset);
        }
    }

    // Линия горизонта
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(1.2, u(1.5));
    ctx.strokeStyle = colorLine;
    ctx.beginPath();
    ctx.moveTo(-130 * S, 0); ctx.lineTo(-34 * S, 0);
    ctx.moveTo(34 * S, 0);   ctx.lineTo(130 * S, 0);
    ctx.stroke();

    ctx.restore();
    ctx.save();

    // Вектор полёта
    const speedTotal = velocity.length();
    if (speedTotal > 2.0) {
        const flightYaw = Math.atan2(velocity.x, velocity.z);
        const slipYaw = normalizeAngle(yaw - flightYaw + Math.PI);
        const flightPitch = Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z));
        const slipPitch = normalizeAngle(pitch + flightPitch);

        const dirX = smoothVal('dirX', -slipYaw * fovScale * 50, 0.15);
        const dirY = smoothVal('dirY', slipPitch * fovScale * 50, 0.15);

        const lim = 130 * S;
        ctx.translate(
            cx + Math.max(-lim, Math.min(lim, dirX)),
            cy + Math.max(-lim, Math.min(lim, dirY)),
        );
        ctx.rotate(-roll);

        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = Math.max(1.5, u(2));
        ctx.beginPath();
        ctx.arc(0, 0, u(6), 0, Math.PI * 2);
        ctx.moveTo(-u(18), 0); ctx.lineTo(-u(6), 0);
        ctx.moveTo(u(18), 0);  ctx.lineTo(u(6), 0);
        ctx.moveTo(0, -u(18)); ctx.lineTo(0, -u(6));
        ctx.stroke();
    }

    ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Батарея
// ─────────────────────────────────────────────────────────────────────────────
function drawBatteryBox(ctx, x, y, battery) {
    const color = battery < 20 ? DANGER : battery < 50 ? WARN : ACCENT;
    const w = u(170), h = u(46), pad = u(14);

    panel(ctx, x, y, w, h);

    text(ctx, 'АКБ', x + pad, y + u(19), { size: 10.5, weight: 600, color: MUTED, spacing: 1.8 });

    const volt = (14.8 + (battery / 100) * 1.8).toFixed(1);
    text(ctx, `${volt}`, x + w - pad - measure(ctx, 'V', 11) - u(4), y + u(20),
        { size: 17, weight: 700, color: color === ACCENT ? TEXT : color, align: 'right' });
    text(ctx, 'V', x + w - pad, y + u(20), { size: 11, color: DIM, align: 'right' });

    const bx = x + pad, bw = w - pad * 2, by = y + h - u(13), bh = Math.max(2, u(3));
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = color;
    ctx.fillRect(bx, by, bw * Math.min(1, Math.max(0, battery / 100)), bh);
    ctx.restore();
}

// ═════════════════════════════════════════════════════════════════════════════
// СТАТИЧЕСКИЙ СЛОЙ
// ═════════════════════════════════════════════════════════════════════════════
export function drawHUDStatic(canvas, ctx, engineConfig, droneClassLabel) {
    if (!canvas || !ctx) return;
    const W = canvas.width, H = canvas.height, cx = W / 2, cy = H / 2;
    S = uiScale(W, H);
    ctx.clearRect(0, 0, W, H);

    const vg = ctx.createRadialGradient(cx, cy, H * 0.2, cx, cy, H * 0.9);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.6, 'rgba(0,0,0,0.05)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = 'rgba(242,245,247,0.7)';
    ctx.lineWidth = Math.max(1, u(1.2));
    ctx.beginPath();
    ctx.moveTo(cx - u(16), cy); ctx.lineTo(cx - u(5), cy);
    ctx.moveTo(cx + u(5), cy);  ctx.lineTo(cx + u(16), cy);
    ctx.moveTo(cx, cy - u(16)); ctx.lineTo(cx, cy - u(5));
    ctx.moveTo(cx, cy + u(5));  ctx.lineTo(cx, cy + u(16));
    ctx.stroke();

    ctx.beginPath(); ctx.arc(cx, cy, u(1.6), 0, Math.PI * 2);
    ctx.fillStyle = ACCENT; ctx.fill();
    ctx.restore();
}

// ═════════════════════════════════════════════════════════════════════════════
// СНАРЯД: прицел сброса, индикатор и сообщения
// ═════════════════════════════════════════════════════════════════════════════
const PAYLOAD_NAMES = { bomb: 'СБРОС', contact: 'КОНТАКТНЫЙ ВЗРЫВАТЕЛЬ', none: 'БЕЗ СНАРЯДА' };

/** Прицел сброса для вида «камера вниз» (GOV) */
function drawBombSight(ctx, W, H, { impact, impactScreen, position, attached, dropped }) {
    const cx = W / 2, cy = H / 2;
    const sight = 'rgba(0,230,118,0.92)';

    ctx.save();

    // Центральный прицел
    ctx.strokeStyle = sight;
    ctx.lineWidth = Math.max(1.5, u(1.8));
    ctx.beginPath(); ctx.arc(cx, cy, u(30), 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - u(56), cy); ctx.lineTo(cx - u(15), cy);
    ctx.moveTo(cx + u(15), cy); ctx.lineTo(cx + u(56), cy);
    ctx.moveTo(cx, cy - u(56)); ctx.lineTo(cx, cy - u(15));
    ctx.moveTo(cx, cy + u(15)); ctx.lineTo(cx, cy + u(56));
    ctx.stroke();
    ctx.fillStyle = sight;
    ctx.beginPath(); ctx.arc(cx, cy, u(2.5), 0, Math.PI * 2); ctx.fill();

    // Шкала слева
    ctx.strokeStyle = 'rgba(242,245,247,0.25)';
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
        const y = cy + i * u(24);
        const len = u(i === 0 ? 16 : 9);
        ctx.beginPath();
        ctx.moveTo(cx - u(72), y); ctx.lineTo(cx - u(72) + len, y);
        ctx.stroke();
    }

    // Предсказанная точка падения
    if (impactScreen) {
        const mx = impactScreen.x, my = impactScreen.y;

        ctx.strokeStyle = 'rgba(0,230,118,0.35)';
        ctx.setLineDash([u(6), u(6)]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my); ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = sight;
        ctx.lineWidth = Math.max(2, u(2));
        ctx.beginPath(); ctx.arc(mx, my, u(14), 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx - u(21), my); ctx.lineTo(mx + u(21), my);
        ctx.moveTo(mx, my - u(21)); ctx.lineTo(mx, my + u(21));
        ctx.stroke();
    }

    // Текстовые данные
    let line1, line2, color;
    if (impact && position) {
        const dist = Math.hypot(impact.x - position.x, impact.z - position.z);
        const fall = Math.max(0, position.y - impact.y);
        line1 = `ТОЧКА СБРОСА: ${dist.toFixed(0)} м`;
        line2 = `ВЫСОТА ПАДЕНИЯ: ${fall.toFixed(0)} м`;
        color = TEXT;
    } else if (attached) {
        line1 = 'ТОЧКА СБРОСА: —';
        line2 = 'НЕТ ДАННЫХ (СЛИШКОМ ДАЛЕКО)';
        color = MUTED;
    } else {
        line1 = dropped ? 'СНАРЯД СБРОШЕН' : 'СНАРЯД НЕ ПРИЦЕПЛЕН';
        line2 = dropped ? '' : 'НАЖМИТЕ [N] ЧТОБЫ ПРИЦЕПИТЬ';
        color = dropped ? ACCENT : MUTED;
    }

    const bw = u(340), bh = u(56), bx = cx - bw / 2, by = cy + u(76);
    panel(ctx, bx, by, bw, bh);
    text(ctx, line1, cx, by + u(24), { size: 14, weight: 700, color, align: 'center' });
    if (line2) text(ctx, line2, cx, by + u(43), { size: 11.5, color: MUTED, align: 'center' });

    ctx.restore();
}

/** Индикатор снаряда (режим и состояние) */
function drawPayloadBadge(ctx, W, H, y, { mode, armed, attached, dropped, fuse }) {
    const name = PAYLOAD_NAMES[mode] || PAYLOAD_NAMES.bomb;
    let state = '', color = MUTED;

    if (mode === 'none') {
        color = DIM;
    } else if (mode === 'contact') {
        if (fuse === 'armed') { state = 'ВЗВЕДЁН'; color = WARN; }
        else if (fuse === 'fired') { state = 'ПОДРЫВ'; color = DANGER; }
        else { state = 'НЕ ВЗВЕДЁН'; color = MUTED; }
    } else {
        if (dropped) { state = 'СБРОШЕН'; color = ACCENT; }
        else if (attached && armed) { state = 'ГОТОВ'; color = ACCENT; }
        else { state = 'НЕ ПРИЦЕПЛЕН'; color = MUTED; }
    }

    const x = u(24), h = u(34), pad = u(14);
    const dotShift = (mode === 'contact' && fuse === 'armed') ? u(14) : 0;
    const nameW = measure(ctx, name, 11, 600, true, 1.2);
    const sepW = state ? measure(ctx, '  ·  ', 11, 600) : 0;
    const stateW = state ? measure(ctx, state, 11, 700, true, 1.2) : 0;
    const w = pad * 2 + dotShift + nameW + sepW + stateW;

    ctx.save();
    panel(ctx, x, y, w, h, { accent: false });

    // тонкая цветная полоска слева — единственное место с цветом состояния
    ctx.fillStyle = color;
    ctx.fillRect(x, y + u(5), u(3), h - u(10));

    if (dotShift && Math.sin(performance.now() * 0.01) > 0) {
        ctx.fillStyle = WARN;
        ctx.beginPath(); ctx.arc(x + pad + u(3), y + h / 2, u(3.5), 0, Math.PI * 2); ctx.fill();
    }

    let tx = x + pad + dotShift;
    const ty = y + h / 2;
    text(ctx, name, tx, ty, { size: 11, weight: 600, color: state ? MUTED : color, base: 'middle', spacing: 1.2 });
    if (state) {
        tx += nameW;
        text(ctx, '  ·  ', tx, ty, { size: 11, weight: 600, color: DIM, base: 'middle' });
        tx += sepW;
        text(ctx, state, tx, ty, { size: 11, weight: 700, color, base: 'middle', spacing: 1.2 });
    }
    ctx.restore();
}

/** Всплывающее сообщение по центру (взведение, сброс, подрыв) */
function drawOsdToast(ctx, W, H, str, tone) {
    const color = tone === 'warn' ? WARN : tone === 'ok' ? ACCENT : TEXT;
    const cx = W / 2, cy = H / 2;
    const w = measure(ctx, str, 20, 700) + u(56);
    const h = u(48), x = cx - w / 2, y = cy - u(150);

    ctx.save();
    panel(ctx, x, y, w, h, { color });
    text(ctx, str, cx, y + h / 2, { size: 20, weight: 700, color, align: 'center', base: 'middle' });
    ctx.restore();
}

// ═════════════════════════════════════════════════════════════════════════════
// ДИНАМИЧЕСКИЙ СЛОЙ
// ═════════════════════════════════════════════════════════════════════════════
export function drawHUDDynamic(canvas, ctx, frame, engineConfig, droneState, gateObjects, nextGateIdx) {
    if (!canvas || !ctx) return;
    const W = canvas.width, H = canvas.height, cx = W / 2, cy = H / 2;
    S = uiScale(W, H);
    ctx.clearRect(0, 0, W, H);

    const M = u(24);          // внешний отступ от краёв
    const TOP = u(20);

    const {
        cameraMode, velocity, position, throttle, rotation,
        health, battery, turtleMode, isCrashed,
        raceTimer, altHoldTarget, fps,
        bombMode, bombArmed, bombAttached, bombDropped, bombFuse,
        bombImpact, bombImpactScreen, bombEvent, bombEventTone,
    } = droneState;

    const hCol = health < 30 ? DANGER : health < 65 ? WARN : ACCENT;

    // ── Вид от третьего лица: компактная телеметрия ──────────────────────────
    if (cameraMode === 'third') {
        const speed = Math.round(velocity.length() * 3.6);
        const alt = Math.round(Math.max(0, position.y));
        ctx.save();
        drawTelemetryPanel(ctx, M, TOP, u(250), [
            { label: 'ВЫСОТА',  ratio: alt / 150,    value: `${alt}`,   unit: 'м' },
            { label: 'СКОРОСТЬ', ratio: speed / 200, value: `${speed}`, unit: 'км/ч' },
            { label: 'СИСТЕМЫ', ratio: (health || 0) / 100, value: `${Math.round(health)}`, unit: '%', color: hCol },
        ]);
        ctx.restore();
        return;
    }

    const speed = Math.round(velocity.length() * 3.6);
    const alt = Math.round(Math.max(0, position.y));
    const thr = Math.round((throttle || 0) * 100);
    const sAlt = smoothVal('alt', alt, 0.10);
    const sSpd = smoothVal('spd', speed, 0.10);
    const sThr = smoothVal('thr', thr, 0.15);
    const sHlth = smoothVal('hlth', health || 0, 0.08);
    const gCount = gateObjects.length;
    const gRatio = gCount > 0 ? (nextGateIdx + 1) / gCount : 0;

    // ── Телеметрия + таймер (лево-верх) ──────────────────────────────────────
    ctx.save();
    const panelW = u(250);
    const telH = drawTelemetryPanel(ctx, M, TOP, panelW, [
        { label: 'ВЫСОТА',   ratio: sAlt / 150,  value: `${alt}`,   unit: 'м' },
        { label: 'СКОРОСТЬ', ratio: sSpd / 200,  value: `${speed}`, unit: 'км/ч' },
        { label: 'ГАЗ',      ratio: sThr / 100,  value: `${thr}`,   unit: '%' },
        { label: 'КОЛЬЦО',   ratio: gRatio,
          value: gCount > 0 ? `${nextGateIdx + 1}` : '--', unit: gCount > 0 ? `/${gCount}` : '' },
        { label: 'СИСТЕМЫ',  ratio: sHlth / 100, value: `${Math.round(health)}`, unit: '%', color: hCol },
    ]);
    drawTimerPanel(ctx, M, TOP + telH + u(10), panelW, raceTimer);
    ctx.restore();

    // ── Центр: авиагоризонт или прицел сброса ────────────────────────────────
    if (!isCrashed && cameraMode === 'gov') {
        drawBombSight(ctx, W, H, {
            impact: bombImpact, impactScreen: bombImpactScreen, position,
            attached: bombAttached, dropped: bombDropped,
        });
    } else if (!isCrashed) {
        drawAttitudeHUD(ctx, cx, cy, rotation, velocity);
    }

    // ── Компас (верх-центр) + указатель кольца ───────────────────────────────
    const normYaw = ((THREE.MathUtils.radToDeg(rotation.y) % 360) + 360) % 360;
    const compassH = drawCompass(ctx, cx, TOP, normYaw, droneState, gateObjects, nextGateIdx);

    if (gCount > 0) {
        const gp = gateObjects[nextGateIdx], dp = position;
        const relAngle = calcRelativeAngle(rotation.y, gp.position.x - dp.x, gp.position.z - dp.z);
        const dist = Math.round(dp.distanceTo(gp.position));
        drawGatePointer(ctx, cx, TOP + compassH + u(54), relAngle, dist, nextGateIdx);
    }

    // ── Режим полёта (право-низ) ─────────────────────────────────────────────
    {
        const mode = (engineConfig.droneMode || 'angle').toUpperCase();
        const name = altHoldTarget != null ? 'ANGLE + ALT' : mode;
        const pad = u(14), h = u(36);
        const labelW = measure(ctx, 'РЕЖИМ', 10.5, 600, true, 1.8);
        const nameW = measure(ctx, name, 14, 700);
        const w = pad * 2 + labelW + u(12) + nameW;
        const x = W - M - w, y = H - M - h;

        ctx.save();
        panel(ctx, x, y, w, h);
        text(ctx, 'РЕЖИМ', x + pad, y + h / 2, { size: 10.5, weight: 600, color: MUTED, base: 'middle', spacing: 1.8 });
        text(ctx, name, x + pad + labelW + u(12), y + h / 2, { size: 14, weight: 700, color: TEXT, base: 'middle' });
        ctx.restore();
    }

    // ── Батарея (лево-низ) и снаряд (над ней) ────────────────────────────────
    const batH = u(46);
    const batY = H - M - batH;
    drawBatteryBox(ctx, M, batY, battery || 0);
    drawPayloadBadge(ctx, W, H, batY - u(10) - u(34), {
        mode: bombMode, armed: bombArmed, attached: bombAttached,
        dropped: bombDropped, fuse: bombFuse,
    });

    // ── Дроссель вертикальный (право-центр) ──────────────────────────────────
    {
        const tbW = u(10), tbH = u(170);
        const tbX = W - M - tbW, tbY = cy - tbH / 2;
        const t = Math.min(1, Math.max(0, throttle || 0));

        ctx.save();
        text(ctx, 'ГАЗ', tbX + tbW / 2, tbY - u(12), {
            size: 9.5, weight: 600, color: DIM, align: 'center', spacing: 1.4,
        });
        ctx.fillStyle = PANEL;
        ctx.beginPath(); ctx.roundRect(tbX - u(3), tbY - u(3), tbW + u(6), tbH + u(6), u(4)); ctx.fill();
        ctx.strokeStyle = LINE; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(tbX - u(3) + 0.5, tbY - u(3) + 0.5, tbW + u(6) - 1, tbH + u(6) - 1, u(4)); ctx.stroke();

        const fill = tbH * t;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = ACCENT;
        ctx.fillRect(tbX, tbY + tbH - fill, tbW, fill);
        ctx.globalAlpha = 1;

        // метка 50 %
        ctx.strokeStyle = 'rgba(242,245,247,0.35)';
        ctx.beginPath();
        ctx.moveTo(tbX - u(6), tbY + tbH / 2); ctx.lineTo(tbX, tbY + tbH / 2);
        ctx.stroke();
        ctx.restore();
    }

    // ── FPS (право-верх) ─────────────────────────────────────────────────────
    if (typeof fps === 'number') {
        const fpsVal = Math.round(fps);
        const fCol = fpsVal >= 55 ? TEXT : fpsVal >= 35 ? WARN : DANGER;
        const w = u(96), h = u(32), x = W - M - w, y = TOP;
        ctx.save();
        panel(ctx, x, y, w, h, { accent: false });
        text(ctx, 'FPS', x + w - u(12), y + h / 2, { size: 10.5, weight: 600, color: DIM, align: 'right', base: 'middle', spacing: 1.2 });
        text(ctx, `${fpsVal}`, x + w - u(12) - measure(ctx, 'FPS', 10.5, 600, true, 1.2) - u(6), y + h / 2,
            { size: 15, weight: 700, color: fCol, align: 'right', base: 'middle' });
        ctx.restore();
    }

    // ── Сообщение по снаряду ─────────────────────────────────────────────────
    if (bombEvent) drawOsdToast(ctx, W, H, bombEvent, bombEventTone);

    // ── Краш ─────────────────────────────────────────────────────────────────
    if (isCrashed && !turtleMode) {
        ctx.save();
        ctx.fillStyle = 'rgba(120,0,0,0.20)';
        ctx.fillRect(0, 0, W, H);

        const bw = u(440), bh = u(92), bx = cx - bw / 2, by = cy - bh / 2;
        panel(ctx, bx, by, bw, bh, { color: DANGER });
        text(ctx, 'СИСТЕМНЫЙ СБОЙ', cx, by + u(40), {
            size: 24, weight: 700, color: DANGER, align: 'center', spacing: 2,
        });
        text(ctx, 'НАЖМИТЕ [R] ДЛЯ ВОССТАНОВЛЕНИЯ', cx, by + u(68), {
            size: 12.5, weight: 500, color: MUTED, align: 'center', spacing: 1,
        });
        ctx.restore();
    }
}