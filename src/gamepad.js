// ── gamepad.js ────────────────────────────────────────────────────────────────

import { AXIS_INFO as AX } from './config/axes.js';
import { readChannels, isValidAxisMap } from './config/controlMap.js';

let infoElement = null;
let canvasElement = null;
let ctx = null;

const RADIUS = 38;
const PADDING = 66;
const BAR_W = 14;

let leftCenterX = 0;
let rightCenterX = 0;
let centerY = 0;

if (window.__gamepadAnimFrame__) {
    cancelAnimationFrame(window.__gamepadAnimFrame__);
    window.__gamepadAnimFrame__ = null;
}

// ── Публичное состояние ───────────────────────────────────────────────────────
export const gamepadState = {
    connected: false,     // Есть ли ФИЗИЧЕСКИЙ геймпад
    touch: false,         // Управление с экранных стиков (мобильная версия)
    usingKeyboard: true,   // Используем ли мы плавную клавиатуру
    id: '',
    type: 'keyboard',
    roll: 0,
    pitch: 0,
    yaw: 0,
    throttle: 0,
    arcadeMode: false,
    justPressedSquare: false,
    // Защёлки для интерфейса (LB/RB/Y): выставляются по фронту кнопки и
    // сбрасываются тем, кто их прочитал — так нажатие не теряется между кадрами
    uiPrev: false,
    uiNext: false,
    uiAction: false,
};

let _lastBtn2 = false;
let _lastBtn3 = false;
let _lastBtn4 = false;
let _lastBtn5 = false;

let _controllerType = 'gamepad';

// ── Раскладка осей (из настроек / мастера калибровки) ────────────────────────
let _axisMap = null;

// ── Сенсорное управление (мобильная версия) ──────────────────────────────────
let _touchActive = false;
let _touch = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
const _touchQueue = [];

// ── Сглаженные значения для отображения (анимация стиков) ────────────────────
let _dispLX = 0, _dispLY = 0, _dispRX = 0, _dispRY = 0;
const DISP_SMOOTH = 0.18;

// ── Сглаженные значения управления ГЕЙМПАДА ──────────────────────────────────
let _sRoll = 0, _sPitch = 0, _sYaw = 0, _sThrottle = 0;
const CTRL_SMOOTH = 0.10;

// ── КЛАВИАТУРА (Плавные виртуальные стики) ───────────────────────────────────
const keys = new Set();
let _kbRoll = 0, _kbPitch = 0, _kbYaw = 0, _kbThrottle = 0;

// Настройки плавности клавиатуры:
const KB_PRESS = 0.08;  // Скорость наклона стика (чем меньше, тем плавнее)
const KB_RELEASE = 0.15;  // Скорость возврата в центр (чуть быстрее)
const KB_THROTTLE_SPEED = 0.012; // Скорость набора газа (W/S)

// Подключаем слушатели клавы прямо здесь
window.addEventListener('keydown', e => keys.add(e.code));
window.addEventListener('keyup', e => keys.delete(e.code));
// Alt+Tab с зажатой клавишей иначе оставит её «залипшей»
window.addEventListener('blur', () => keys.clear());

// ── Утилиты ───────────────────────────────────────────────────────────────────
function detectType(id = '') {
    const s = id.toLowerCase();
    if (s.includes('dji') || s.includes('rc-n') || s.includes('rc 2') || s.includes('rc 3') || s.includes('rm330')) return 'dji';
    if (s.includes('dual') || s.includes('playstation') || s.includes('054c')) return 'dualshock';
    if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) return 'xbox';
    return 'generic';
}

function dz(v, threshold = 0.12) {
    if (Math.abs(v) < threshold) return 0;
    return (v - Math.sign(v) * threshold) / (1 - threshold);
}

function expo(v, e = 0.45) { return v * (e * v * v + (1 - e)); }
function dzExpo(v, threshold = 0.12, e = 0.45) { return expo(dz(v, threshold), e); }
function lerp(a, b, t) { return a + (b - a) * t; }

// ── Нормализация осей Геймпада ────────────────────────────────────────────────
function normalizeAxes(gp) {
    const a = gp.axes;
    const b = gp.buttons;
    const type = detectType(gp.id);
    let raw;

    if (isValidAxisMap(_axisMap)) {
        // Раскладка задана явно (пресет или мастер калибровки) — она главнее
        // любых типов контроллера. Это лечит перепутанные оси у DJI RC 2/3.
        const ch = readChannels(gp, _axisMap);
        raw = {
            roll:     dzExpo(ch.roll),
            pitch:    dzExpo(ch.pitch),
            yaw:      dzExpo(ch.yaw),
            throttle: ch.throttle,
        };
    } else if (_controllerType === 'fpv') {
        raw = {
            roll: dzExpo(a[0] ?? 0),
            pitch: -dzExpo(a[1] ?? 0),
            throttle: (-(a[2] ?? 0) + 1) / 2,
            yaw: dzExpo(a[3] ?? 0),
        };
    } else if (type === 'dualshock' && gamepadState.arcadeMode) {
        const r2 = b[7]?.value ?? 0;
        const l2 = b[6]?.value ?? 0;
        raw = {
            roll: dzExpo(a[2] ?? 0),
            pitch: -dzExpo(a[3] ?? 0),
            yaw: dzExpo(a[0] ?? 0),
            throttle: (r2 - l2 + 1) / 2,
        };
    } else {
        // Mode 2: левый стик = газ (LY инв.) + рысканье (LX)
        //          правый стик = pitch (RY инв.) + roll (RX)
        raw = {
            yaw:      dzExpo(a[0] ?? 0, 0.12, 0.35),          // LX → рысканье
            throttle: (-dz(a[1] ?? 0) + 1) / 2,               // LY инв. → газ 0..1
            roll:     dzExpo(a[2] ?? 0),                       // RX → крен
            pitch:    -dzExpo(a[3] ?? 0),                      // RY инв. → тангаж
        };
    }

    _sRoll = lerp(_sRoll, raw.roll, CTRL_SMOOTH);
    _sPitch = lerp(_sPitch, raw.pitch, CTRL_SMOOTH);
    _sYaw = lerp(_sYaw, raw.yaw, CTRL_SMOOTH);
    _sThrottle = lerp(_sThrottle, raw.throttle, CTRL_SMOOTH);

    return { roll: _sRoll, pitch: _sPitch, yaw: _sYaw, throttle: _sThrottle };
}

// ── Обработка Виртуальной Клавиатуры ──────────────────────────────────────────
function processKeyboard() {
    // Газ: плавно растет/падает
    if (keys.has('KeyW')) _kbThrottle += KB_THROTTLE_SPEED;
    if (keys.has('KeyS')) _kbThrottle -= KB_THROTTLE_SPEED;
    _kbThrottle = Math.max(0, Math.min(1, _kbThrottle));

    // Целевые значения для стиков (-1 .. 1).
    // Соглашение единое для всего проекта: стик ВВЕРХ = +1 («нос вниз/вперёд»),
    // стик ВПРАВО = +1 («крен вправо»).
    const tPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
    const tRoll = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    const tYaw = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

    // Плавное интерполирование (чтобы не было резких дерганий)
    _kbPitch = lerp(_kbPitch, tPitch, tPitch === 0 ? KB_RELEASE : KB_PRESS);
    _kbRoll = lerp(_kbRoll, tRoll, tRoll === 0 ? KB_RELEASE : KB_PRESS);
    _kbYaw = lerp(_kbYaw, tYaw, tYaw === 0 ? KB_RELEASE : KB_PRESS);

    gamepadState.roll = _kbRoll;
    gamepadState.pitch = _kbPitch;
    gamepadState.yaw = _kbYaw;
    gamepadState.throttle = _kbThrottle;
    gamepadState.type = 'keyboard';
    gamepadState.usingKeyboard = true;
}

// ── Canvas отрисовка ──────────────────────────────────────────────────────────
function clearCanvas() {
    if (!ctx || !canvasElement) return;
    ctx.clearRect(0, 0, canvasElement.width, canvasElement.height);
}

function drawStick(cx, cy, rawX, rawY, side) {
    const R = RADIUS;
    if (side === 'L') {
        _dispLX = lerp(_dispLX, rawX, DISP_SMOOTH);
        _dispLY = lerp(_dispLY, rawY, DISP_SMOOTH);
    } else {
        _dispRX = lerp(_dispRX, rawX, DISP_SMOOTH);
        _dispRY = lerp(_dispRY, rawY, DISP_SMOOTH);
    }
    const dx = side === 'L' ? _dispLX : _dispRX;
    const dy = side === 'L' ? _dispLY : _dispRY;

    const px = cx + dx * R;
    const py = cy - dy * R;

    const colV = side === 'L' ? AX.throttle.color : AX.pitch.color;  // вертикаль
    const colH = side === 'L' ? AX.yaw.color : AX.roll.color;        // горизонталь
    const aV = axisAlpha(rawY), aH = axisAlpha(rawX);
    const ringCol = aV >= aH ? colV : colH;
    const ringA = Math.max(aV, aH);

    ctx.save();

    // Фон-«стакан»
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R + 8);
    grad.addColorStop(0, 'rgba(255,255,255,0.055)');
    grad.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

    // Рамка: подсвечивается цветом активной оси
    ctx.globalAlpha = 0.18 + ringA * 0.82;
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;

    // Крест
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.82, cy); ctx.lineTo(cx + R * 0.82, cy);
    ctx.moveTo(cx, cy - R * 0.82); ctx.lineTo(cx, cy + R * 0.82);
    ctx.stroke();

    // Отрезок от центра к точке стика
    const dist = Math.hypot(dx, dy);
    if (dist > 0.01) {
        const lineGrad = ctx.createLinearGradient(cx, cy, px, py);
        lineGrad.addColorStop(0, 'rgba(255,255,255,0.05)');
        lineGrad.addColorStop(1, ringCol + 'cc');
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
    }

    // Точка стика
    const dotCol = side === 'L' ? '#7fe9ff' : '#ffd166';
    if (dist > 0.02) {
        const trail = ctx.createRadialGradient(px, py, 0, px, py, 16);
        trail.addColorStop(0, dotCol + '40');
        trail.addColorStop(1, 'transparent');
        ctx.fillStyle = trail;
        ctx.beginPath(); ctx.arc(px, py, 16, 0, Math.PI * 2); ctx.fill();
    }
    const dotGrad = ctx.createRadialGradient(px, py, 0, px, py, 7.5);
    dotGrad.addColorStop(0, '#ffffff');
    dotGrad.addColorStop(0.35, dotCol);
    dotGrad.addColorStop(1, dotCol + '00');
    ctx.fillStyle = dotGrad;
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
}

/** Яркость подписи оси: 0 — стик в центре, 1 — отклонён */
function axisAlpha(v) {
    return Math.min(1, Math.abs(v) * 2.4);
}

/** Подпись оси вокруг стика (как в детской «Академии») */
function axisLabel(text, x, y, color, active) {
    ctx.save();
    ctx.font = `bold 8px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = active ? color : 'rgba(255,255,255,0.30)';
    if (active) { ctx.shadowColor = color; ctx.shadowBlur = 8; }
    ctx.fillText(text, x, y);
    ctx.restore();
}

function drawThrottleBar(x, y, w, h, value, color) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.fill();

    const fillH = h * value;
    const barGrad = ctx.createLinearGradient(x, y + h, x, y);
    barGrad.addColorStop(0, color + '44');
    barGrad.addColorStop(1, color);
    ctx.fillStyle = barGrad;
    ctx.beginPath(); ctx.roundRect(x + 1.5, y + h - fillH, w - 3, fillH, 4); ctx.fill();

    ctx.strokeStyle = color + '80';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.stroke();

    for (let i = 1; i < 4; i++) {
        const ly = y + h * (1 - i * 0.25);
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(x + 2, ly); ctx.lineTo(x + w - 2, ly); ctx.stroke();
    }

    ctx.fillStyle = color;
    ctx.font = `bold 9px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(value * 100) + '%', x + w / 2, y - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `8px "JetBrains Mono", monospace`;
    ctx.fillText(AX.throttle.name, x + w / 2, y + h + 12);
    ctx.restore();
}

function drawVisualizer(lx, ly, rx, ry, throttleVal, labelStr, accent) {
    if (!ctx || !canvasElement) return;
    const W = canvasElement.width;
    clearCanvas();

    const gap = RADIUS + 11;

    // Что за пульт подключён
    ctx.save();
    ctx.font = `bold 9px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.fillText(labelStr, W / 2, 12);
    ctx.restore();

    drawStick(leftCenterX, centerY, lx, ly, 'L');
    drawStick(rightCenterX, centerY, rx, ry, 'R');
    drawThrottleBar(W / 2 - BAR_W / 2, centerY - RADIUS, BAR_W, RADIUS * 2, throttleVal, AX.throttle.color);

    // Подписи вокруг левого стика: высота (газ) и поворот (рыскание)
    const aLy = axisAlpha(ly), aLx = axisAlpha(lx);
    const aRy = axisAlpha(ry), aRx = axisAlpha(rx);
    axisLabel(AX.throttle.up, leftCenterX, centerY - gap, AX.throttle.color, aLy > 0.15);
    axisLabel(AX.throttle.down, leftCenterX, centerY + gap, AX.throttle.color, aLy > 0.15);
    axisLabel('◀', leftCenterX - gap - 7, centerY, AX.yaw.color, aLx > 0.15);
    axisLabel('▶', leftCenterX + gap + 7, centerY, AX.yaw.color, aLx > 0.15);

    // Подписи правого стика: тангаж (нос) и крен
    axisLabel('НОС ВНИЗ', rightCenterX, centerY - gap, AX.pitch.color, aRy > 0.15);
    axisLabel('НОС ВВЕРХ', rightCenterX, centerY + gap, AX.pitch.color, aRy > 0.15);
    axisLabel('◀', rightCenterX - gap - 7, centerY, AX.roll.color, aRx > 0.15);
    axisLabel('▶', rightCenterX + gap + 7, centerY, AX.roll.color, aRx > 0.15);

    // Пояснения снизу
    ctx.save();
    ctx.font = '8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillText('ВЫСОТА + ПОВОРОТ', leftCenterX, centerY + RADIUS + 24);
    ctx.fillText('НАКЛОН', rightCenterX, centerY + RADIUS + 24);
    ctx.restore();
}

// ── Поиск активного геймпада ──────────────────────────────────────────────────
function getActiveGamepad() {
    const pads = navigator.getGamepads();
    for (const pad of pads) if (pad && pad.connected) return pad;
    return null;
}

// ── Обновление состояния ──────────────────────────────────────────────────────
function updateStateOnly() {
    const gp = getActiveGamepad();

    if (!gp) {
        // СЕНСОРНЫЕ СТИКИ имеют приоритет над клавиатурой (мобильная версия)
        if (_touchActive) {
            gamepadState.connected = false;
            gamepadState.touch = true;
            gamepadState.usingKeyboard = false;
            gamepadState.type = 'touch';
            gamepadState.roll = _touch.roll;
            gamepadState.pitch = _touch.pitch;
            gamepadState.yaw = _touch.yaw;
            gamepadState.throttle = _touch.throttle;
            if (infoElement) infoElement.textContent = 'СЕНСОРНОЕ УПРАВЛЕНИЕ';
            drawVisualizer(
                _touch.yaw, _touch.throttle * 2 - 1, _touch.roll, _touch.pitch,
                _touch.throttle, 'СЕНСОР', '#00e664'
            );
            return;
        }

        // ЕСЛИ НЕТ ГЕЙМПАДА -> ПЛАВНАЯ КЛАВИАТУРА
        gamepadState.connected = false;
        gamepadState.touch = false;
        processKeyboard();

        if (infoElement) infoElement.textContent = 'КЛАВИАТУРА · WASD + СТРЕЛКИ';

        // Рисуем виртуальные стики
        const lx = _kbYaw;
        const ly = (_kbThrottle * 2) - 1; // визуальный стик газа (-1..1)
        const rx = _kbRoll;
        const ry = _kbPitch;              // вверх = +1 (нос вниз/вперёд) — как у геймпада

        drawVisualizer(lx, ly, rx, ry, _kbThrottle, 'КЛАВИАТУРА', '#ff00aa'); // Розовый цвет для клавы
        return;
    }

    // ЕСЛИ ЕСТЬ ГЕЙМПАД
    gamepadState.connected = true;
    gamepadState.touch = false;
    gamepadState.usingKeyboard = false;
    gamepadState.id = gp.id;
    gamepadState.type = detectType(gp.id);

    const norm = normalizeAxes(gp);
    gamepadState.roll = norm.roll;
    gamepadState.pitch = norm.pitch;
    gamepadState.yaw = norm.yaw;
    gamepadState.throttle = norm.throttle;

    const btn2 = gp.buttons[2]?.pressed || false;
    gamepadState.justPressedSquare = btn2 && !_lastBtn2;
    _lastBtn2 = btn2;

    // LB / RB / Y — для «Академии»: уроки и «попробовать самому»
    const b3 = gp.buttons[3]?.pressed || false;
    const b4 = gp.buttons[4]?.pressed || false;
    const b5 = gp.buttons[5]?.pressed || false;
    if (b3 && !_lastBtn3) gamepadState.uiAction = true;
    if (b4 && !_lastBtn4) gamepadState.uiPrev = true;
    if (b5 && !_lastBtn5) gamepadState.uiNext = true;
    _lastBtn3 = b3; _lastBtn4 = b4; _lastBtn5 = b5;

    if (infoElement) {
        infoElement.textContent = `${gamepadState.type.toUpperCase()}${gamepadState.arcadeMode ? ' · ARCADE' : ''} · D-PAD = МЕНЮ`;
    }

    const type = gamepadState.type;
    const accent = type === 'dualshock' ? '#00aaff' : type === 'xbox' ? '#00e664' : '#ffcc00';

    // Визуализация: левый стик = yaw(X)/throttle(Y), правый = roll(X)/pitch(Y).
    // В режиме FPV-пульта каналы приходят в другом порядке (a[2]/a[3] — левый
    // стик, a[0]/a[1] — правый, см. normalizeAxes), поэтому оси берём по смыслу.
    // Если задана раскладка (пресет/калибровка) — показываем по ней.
    let lx, ly, rx, ry;
    if (isValidAxisMap(_axisMap)) {
        const ch = readChannels(gp, _axisMap);
        lx = ch.yaw;
        ly = ch.throttle * 2 - 1;
        rx = ch.roll;
        ry = ch.pitch;
    } else {
        lx = _controllerType === 'fpv' ? dz(gp.axes[3] ?? 0) : dz(gp.axes[0] ?? 0);
        ly = _controllerType === 'fpv' ? -(dz(gp.axes[2] ?? 0)) : -(dz(gp.axes[1] ?? 0));
        rx = _controllerType === 'fpv' ? dz(gp.axes[0] ?? 0) : dz(gp.axes[2] ?? 0);
        ry = _controllerType === 'fpv' ? -(dz(gp.axes[1] ?? 0)) : -(dz(gp.axes[3] ?? 0));
    }

    drawVisualizer(lx, ly, rx, ry, gamepadState.throttle,
        gamepadState.arcadeMode ? 'ARCADE' : type.toUpperCase(), accent);
}

function loop() {
    window.__gamepadAnimFrame__ = requestAnimationFrame(loop);
    updateStateOnly();
}

// ── Публичное API ─────────────────────────────────────────────────────────────
export function toggleArcadeMode() {
    gamepadState.arcadeMode = !gamepadState.arcadeMode;
    return gamepadState.arcadeMode;
}

export function setControllerType(type) {
    _controllerType = type;
}

/** Задать раскладку осей (пресет или результат калибровки) */
export function setAxisMap(map) {
    _axisMap = isValidAxisMap(map) ? map : null;
}

export function getAxisMap() {
    return _axisMap;
}

// ── Сенсорное управление ─────────────────────────────────────────────────────

/** Обновить значения со экранных стиков (вызывается из TouchControls) */
export function setTouchInput(next) {
    _touchActive = true;
    _touch = {
        roll: next.roll ?? 0,
        pitch: next.pitch ?? 0,
        yaw: next.yaw ?? 0,
        throttle: Math.max(0, Math.min(1, next.throttle ?? 0)),
    };
}

/** Выключить сенсорное управление (когда стики скрыты) */
export function clearTouchInput() {
    _touchActive = false;
    _touch = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
}

export function isTouchActive() {
    return _touchActive;
}

/** Поставить действие в очередь (кнопки на экране) */
export function pushTouchAction(action) {
    _touchQueue.push(action);
}

/** Забрать и очистить очередь действий (читает движок) */
export function consumeTouchActions() {
    if (_touchQueue.length === 0) return null;
    const queued = _touchQueue.slice();
    _touchQueue.length = 0;
    return queued;
}

/** Сбросить накопленный клавиатурный газ (нужно «Академии» при старте урока) */
export function resetKeyboardThrottle() {
    _kbThrottle = 0;
}

export function initGamepadVisualizer(infoEl, canvasEl) {
    infoElement = infoEl;
    canvasElement = canvasEl;
    if (!canvasElement) return;

    ctx = canvasElement.getContext('2d');
    leftCenterX = PADDING;
    rightCenterX = canvasElement.width - PADDING;
    centerY = 74;

    updateStateOnly();
}

export function destroyGamepadVisualizer() {
    infoElement = null;
    canvasElement = null;
    ctx = null;
}

window.addEventListener('gamepadconnected', (e) => updateStateOnly());
window.addEventListener('gamepaddisconnected', (e) => updateStateOnly());
if (!window.__gamepadAnimFrame__) {
    loop();
}