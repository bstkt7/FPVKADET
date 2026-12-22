// ══════════════════════════════════════════════════════════════════════════════
//  Ввод для двух игроков: каждый DualShock назначается своему пилоту.
//
//  Почему отдельный менеджер, а не общий gamepad.js:
//    • gamepad.js обслуживает один пульт и визуализатор стиков;
//    • здесь нужны ДВА независимых набора осей и стабильные слоты P1 / P2;
//    • DualShock 4/5 в Chrome/Edge отдаются в стандартном mapping:
//      axes[0..3] = LX, LY, RX, RY, Options = buttons[9], R3 = buttons[11].
//
//  Упрощённая детская раскладка (не Mode 2 — газ, тангаж, крен и рысканье
//  дрон стабилизирует сам):
//    левый стик ↕  — вперёд / назад;
//    левый стик ↔  — влево / вправо;
//    правый стик ↕ — выше / ниже (горизонталь правого стика не используется).
// ══════════════════════════════════════════════════════════════════════════════

export const DUO_PLAYER_COLORS = Object.freeze(['#2de2ff', '#ffb44a']);
export const DUO_NEUTRAL_INPUT = Object.freeze({
    advance: 0, strafe: 0, lift: 0, throttle: 0.24,
});

function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}

function deadzone(v, zone = 0.08) {
    if (Math.abs(v) < zone) return 0;
    return (v - Math.sign(v) * zone) / (1 - zone);
}

function expo(v, amount = 0.35) {
    return v * (amount * v * v + (1 - amount));
}

function stick(v, zone = 0.08) {
    // Небольшая экспонента около центра — проще целиться в окна и кольца,
    // но край стика по-прежнему даёт полную скорость без «вязкости».
    return clamp(expo(deadzone(clamp(v, -1, 1), zone), 0.18), -1, 1);
}

/** Тип подключённого контроллера по его id (Chromium отдаёт id в нижнем регистре). */
export function detectControllerFamily(id = '') {
    const s = String(id).toLowerCase();
    if (s.includes('dualsense') || /\(0ce6\)/i.test(s) || /vendor:\s*054c.*product:\s*0ce6/.test(s)) {
        return 'dualsense';
    }
    if (
        s.includes('dualshock') || s.includes('playstation') || s.includes('sony') ||
        s.includes('wireless controller') || /vendor:\s*054c/.test(s) || /054c-/.test(s)
    ) {
        return 'dualshock';
    }
    if (s.includes('xbox') || s.includes('xinput') || s.includes('microsoft') || /vendor:\s*045e/.test(s)) {
        return 'xbox';
    }
    return 'generic';
}

export function controllerDisplayName(id = '') {
    const family = detectControllerFamily(id);
    if (family === 'dualshock') return 'DualShock 4';
    if (family === 'dualsense') return 'DualSense';
    if (family === 'xbox') return 'Xbox-геймпад';
    if (!id) return 'Геймпад';
    const clean = String(id).replace(/\s*\(.*standard gamepad.*\)/i, '').trim();
    return clean.length > 0 ? clean.slice(0, 28) : 'Геймпад';
}

/**
 * Преобразовать стандартные оси геймпада в УПРОЩЁННОЕ управление дуэли.
 * advance — вперёд/назад, strafe — влево/вправо, lift — вверх/вниз.
 * throttle здесь не управляет тягой (дрон держит высоту сам), а только
 * задаёт обороты винтов для звука и анимации.
 * Чистая функция — удобно проверять и переиспользовать.
 */
export function mapStandardAxes(axes = []) {
    const lx = Number(axes[0]) || 0;
    const ly = Number(axes[1]) || 0;
    const ry = Number(axes[3]) || 0;

    const advance = -stick(ly) || 0;
    const strafe = stick(lx);
    const lift = -stick(ry) || 0;
    const activity = Math.min(1, Math.max(Math.abs(advance), Math.abs(strafe), Math.abs(lift)));
    return {
        advance,
        strafe,
        lift,
        throttle: 0.24 + 0.66 * activity,
    };
}

function buttonDown(gp, index) {
    const b = gp?.buttons?.[index];
    if (!b) return false;
    return typeof b === 'object' ? Boolean(b.pressed || (b.value ?? 0) > 0.5) : Boolean(b);
}

function emptySlot() {
    return {
        index: null,
        connected: false,
        id: '',
        family: 'generic',
        displayName: '',
        isDualShock: false,
        advance: 0,
        strafe: 0,
        lift: 0,
        throttle: 0.24,
        resetPressed: false,
        rollPressed: false,
        alignPressed: false,
        _prevReset: false,
        _prevCross: false,
        _prevRoll: false,
        _prevAlign: false,
    };
}

/**
 * Создаёт менеджер ввода для двух игроков.
 * getGamepads можно подменить в тестах; по умолчанию используется браузерный API.
 */
export function createDuoInputManager({ getGamepads } = {}) {
    const readPads = typeof getGamepads === 'function'
        ? getGamepads
        : () => (typeof navigator !== 'undefined' && navigator.getGamepads
            ? navigator.getGamepads()
            : []);
    const slots = [emptySlot(), emptySlot()];
    let startEdge = false;

    function poll(dt = 1 / 60) {
        const raw = readPads();
        const pads = raw ? Array.from(raw) : [];

        // 1. Оставляем уже назначенные геймпады на своих местах (P1/P2 не
        //    «перескакивают» при подключении третьего устройства).
        const claimed = new Set();
        const using = [null, null];
        for (let s = 0; s < 2; s++) {
            const idx = slots[s].index;
            const gp = idx !== null ? pads[idx] : null;
            if (gp && gp.connected && !claimed.has(idx)) {
                using[s] = gp;
                claimed.add(idx);
            }
        }

        // 2. Свободные слоты занимают первые незанятые подключённые геймпады.
        //    Если один из двух отключился и подключили новый — новый займёт
        //    именно освободившийся слот, второй игрок останется на своём.
        for (let s = 0; s < 2; s++) {
            if (using[s]) continue;
            for (let i = 0; i < pads.length; i++) {
                const gp = pads[i];
                if (!gp || !gp.connected || claimed.has(i)) continue;
                claimed.add(i);
                slots[s].index = i;
                using[s] = gp;
                break;
            }
        }

        // Быстрое, но не рваное сглаживание сырых осей: ~35 мс до 95 % отклика.
        const smooth = 1 - Math.exp(-Math.max(0, dt) * 28);
        const crossEdges = [false, false];

        for (let s = 0; s < 2; s++) {
            const slot = slots[s];
            const gp = using[s];

            if (!gp) {
                slot.connected = false;
                slot.id = '';
                slot.family = 'generic';
                slot.displayName = '';
                slot.isDualShock = false;
                slot.advance += (0 - slot.advance) * smooth;
                slot.strafe += (0 - slot.strafe) * smooth;
                slot.lift += (0 - slot.lift) * smooth;
                slot.throttle += (0.24 - slot.throttle) * smooth;
                slot.resetPressed = false;
                slot.rollPressed = false;
                slot.alignPressed = false;
                slot._prevReset = false;
                slot._prevCross = false;
                slot._prevRoll = false;
                slot._prevAlign = false;
                continue;
            }

            const target = mapStandardAxes(gp.axes || []);
            slot.advance += (target.advance - slot.advance) * smooth;
            slot.strafe += (target.strafe - slot.strafe) * smooth;
            slot.lift += (target.lift - slot.lift) * smooth;
            slot.throttle += (target.throttle - slot.throttle) * smooth;

            slot.connected = true;
            slot.id = gp.id || '';
            slot.family = detectControllerFamily(slot.id);
            slot.displayName = controllerDisplayName(slot.id);
            slot.isDualShock = slot.family === 'dualshock' || slot.family === 'dualsense';

            // Options (9) или R3 (11) — вернуть дрон к последним воротам.
            const resetDown = buttonDown(gp, 9) || buttonDown(gp, 11);
            slot.resetPressed = resetDown && !slot._prevReset;
            slot._prevReset = resetDown;

            // R1 (5) — кувырок вокруг своей оси, L1 (4) — остановить инерцию
            // и выровнять дрон на месте. Фронты кнопок, как у остальных действий.
            const rollDown = buttonDown(gp, 5);
            slot.rollPressed = rollDown && !slot._prevRoll;
            slot._prevRoll = rollDown;
            const alignDown = buttonDown(gp, 4);
            slot.alignPressed = alignDown && !slot._prevAlign;
            slot._prevAlign = alignDown;

            // ✕ / A (0) на стартовом экране запускает обратный отсчёт.
            const crossDown = buttonDown(gp, 0);
            crossEdges[s] = crossDown && !slot._prevCross;
            slot._prevCross = crossDown;
        }

        if (slots[0].connected && slots[1].connected && (crossEdges[0] || crossEdges[1])) {
            startEdge = true;
        }
        return { slots, bothConnected: slots[0].connected && slots[1].connected };
    }

    function consumeStartPress() {
        const value = startEdge;
        startEdge = false;
        return value;
    }

    function clearEdges() {
        startEdge = false;
        for (const slot of slots) {
            slot.resetPressed = false;
            slot.rollPressed = false;
            slot.alignPressed = false;
        }
    }

    function getSnapshot() {
        return slots.map((slot, i) => ({
            index: i,
            connected: slot.connected,
            displayName: slot.displayName,
            family: slot.family,
            isDualShock: slot.isDualShock,
            padIndex: slot.index,
            advance: Math.round(slot.advance * 1000) / 1000,
            strafe: Math.round(slot.strafe * 1000) / 1000,
            lift: Math.round(slot.lift * 1000) / 1000,
            color: DUO_PLAYER_COLORS[i],
        }));
    }

    return { poll, consumeStartPress, clearEdges, getSnapshot, slots };
}
