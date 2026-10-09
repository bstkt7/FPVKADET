// ══════════════════════════════════════════════════════════════════════════════
//  uiNav.js — управление ИНТЕРФЕЙСОМ одним геймпадом / FPV-пультом
// ══════════════════════════════════════════════════════════════════════════════
//
//  Задача: одним и тем же геймпадом можно было пройти весь путь — меню, настройки,
//  «Академия», боевой полёт — не переключаясь на клавиатуру и не перенастраивая
//  ничего. Управление дроном при этом остаётся на стиках, поэтому навигация
//  повешена ТОЛЬКО на крестовину (D-pad) и кнопки A/B — они в полёте свободны.
//
//  Что делает модуль:
//   • сам находит все видимые интерактивные элементы (button, select, input,
//     а также всё с атрибутом [data-nav]) — то есть работает во ВСЕХ окнах
//     приложения без правки каждого компонента;
//   • крестовина ←/→/↑/↓ — переход по элементам (с автоповтором при удержании);
//   • A (кнопка 0) — нажать/переключить (select — следующее значение,
//     range — шаг вправо);
//   • B (кнопка 1) — «назад»: клик по [data-nav-back], иначе синтетический Esc;
//   • для input[type=range] стрелки меняют значение (это удобно в «Настройках»).
//
//  Подсветка фокуса включается только после первого нажатия на крестовину и
//  гаснет, когда пользователь берёт мышь или клавиатуру.
// ══════════════════════════════════════════════════════════════════════════════

const POLL_MS = 80;          // период опроса геймпада
const REPEAT_MS = 170;       // автоповтор при удержании крестовины
const FOCUS_CLASS = 'gp-nav-focus';

const SEL = 'button, select, input, [data-nav]';
const SKIP_SEL = '[data-nav-skip]';

let installed = false;
let timer = null;
let focused = null;

let prevDir = 0;
let prevA = false;
let prevB = false;
let lastMoveAt = 0;

// Кэш списка элементов: перебирать DOM с getBoundingClientRect каждый тик
// (80 мс) — это принудительный layout во время полёта, поэтому список
// пересобирается только когда он реально нужен.
let cache = [];
let cacheAt = 0;
const CACHE_MS = 400;

// ── Вспомогательное ───────────────────────────────────────────────────────────

function pad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const p of pads) if (p && p.connected) return p;
    return null;
}

function isVisible(el) {
    if (!el || !document.contains(el)) return false;
    if (el.disabled) return false;
    if (el.closest(SKIP_SEL)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;

    // Достаточно, чтобы элемент ХОТЬ ЧАСТИЧНО попадал в окно: иначе нижняя часть
    // длинных списков (настройки, стартовый экран) была бы недостижима с геймпада —
    // долистать до неё нечем, scrollIntoView работает только для уже выбранного.
    if (r.bottom < 1 || r.top > window.innerHeight - 1) return false;
    if (r.right < 1 || r.left > window.innerWidth - 1) return false;

    // И элемент должен быть СВЕРХУ: под открытой модалкой фон в обход не берём.
    // Точку для проверки прижимаем к видимой области (центр может быть за краем).
    const px = Math.min(window.innerWidth - 2, Math.max(2, r.left + r.width / 2));
    const py = Math.min(window.innerHeight - 2, Math.max(2, r.top + r.height / 2));
    const top = document.elementFromPoint(px, py);
    if (top && top !== el && !el.contains(top) && !top.contains(el)) return false;
    return true;
}

function candidates() {
    const now = performance.now();
    if (cache.length && now - cacheAt < CACHE_MS) return cache;
    const out = [];
    for (const el of document.querySelectorAll(SEL)) {
        if (isVisible(el)) out.push(el);
    }
    cache = out;
    cacheAt = now;
    return cache;
}

function applyFocus(el) {
    if (focused === el) return;
    if (focused) focused.classList.remove(FOCUS_CLASS);
    focused = el;
    if (focused) {
        focused.classList.add(FOCUS_CLASS);
        try { focused.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* старые браузеры */ }
    }
    cacheAt = 0;   // интерфейс мог измениться (модалка/экран) — перечитаем при следующем шаге
}

function clearFocus() {
    if (focused) focused.classList.remove(FOCUS_CLASS);
    focused = null;
}

/** Значение для React-контролируемых input (иначе React не увидит изменение) */
function setNativeValue(el, value) {
    const proto = el instanceof window.HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
}

function stepRange(el, dir) {
    const min = parseFloat(el.min || '0');
    const max = parseFloat(el.max || '100');
    const step = parseFloat(el.step || '1') || 1;
    const val = parseFloat(el.value || '0');
    const next = Math.min(max, Math.max(min, val + step * dir));
    if (next !== val) setNativeValue(el, String(next));
}

function stepSelect(el, dir) {
    const count = el.options?.length || 0;
    if (count < 2) return;
    const idx = (el.selectedIndex + (dir > 0 ? 1 : count - 1)) % count;
    el.selectedIndex = idx;
    el.dispatchEvent(new Event('change', { bubbles: true }));
}

function reactRoot() {
    return document.getElementById('root') || document.body;
}

// ── Действия ──────────────────────────────────────────────────────────────────

function move(dir) {
    const list = candidates();
    if (!list.length) return;

    // Внутри слайдера/списка стрелки меняют значение, а не фокус
    if (focused && focused.tagName === 'INPUT' && focused.type === 'range') { stepRange(focused, dir); return; }
    if (focused && focused.tagName === 'SELECT') { stepSelect(focused, dir); return; }

    let idx = focused ? list.indexOf(focused) : -1;
    if (idx < 0) idx = dir > 0 ? -1 : 0;
    idx = (idx + dir + list.length) % list.length;
    applyFocus(list[idx]);
}

function activate() {
    const el = focused;
    if (!el) {
        // Первое нажатие A без фокуса — встаём на первый элемент
        const list = candidates();
        if (list.length) applyFocus(list[0]);
        return;
    }
    if (el.tagName === 'SELECT') { stepSelect(el, 1); return; }
    el.focus?.();
    el.click();
}

function back() {
    for (const el of document.querySelectorAll('[data-nav-back]')) {
        if (isVisible(el)) { el.click(); return; }
    }
    // Синтетический Esc: событие шлём в корень React, иначе обработчики не увидят
    const root = reactRoot();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
}

// ── Опрос ─────────────────────────────────────────────────────────────────────

function pressed(gp, i) {
    const b = gp.buttons && gp.buttons[i];
    if (!b) return false;
    return !!(b.pressed || b.value > 0.5);
}

function poll() {
    const gp = pad();
    if (!gp) {
        if (focused) clearFocus();
        prevDir = 0; prevA = false; prevB = false;
        return;
    }

    const now = performance.now();
    const left = pressed(gp, 14), right = pressed(gp, 15);
    const up = pressed(gp, 12), down = pressed(gp, 13);
    const dir = (right || down) ? 1 : (left || up) ? -1 : 0;

    if (dir !== prevDir) {
        if (dir !== 0) { move(dir); lastMoveAt = now; }
    } else if (dir !== 0 && now - lastMoveAt > REPEAT_MS) {
        move(dir);
        lastMoveAt = now;
    }
    prevDir = dir;

    const a = pressed(gp, 0);
    const b = pressed(gp, 1);
    if (a && !prevA) activate();
    if (b && !prevB) back();
    prevA = a;
    prevB = b;

    // React может перерисовать элемент и потерять класс подсветки.
    // Проверка дешёвая (isConnected вместо layout-вычислений).
    if (focused) {
        if (!focused.isConnected) { clearFocus(); cacheAt = 0; }
        else if (!focused.classList.contains(FOCUS_CLASS)) focused.classList.add(FOCUS_CLASS);
    }
}

// ── Установка ─────────────────────────────────────────────────────────────────

const STYLE = `
.gp-nav-focus {
  /* Белая рамка читается и на тёмном стекле, и на яркой зелёной кнопке */
  outline: 3px solid rgba(255,255,255,0.95) !important;
  outline-offset: 3px !important;
  box-shadow: 0 0 0 6px rgba(0,230,100,0.28), 0 10px 34px rgba(0,0,0,0.45) !important;
  position: relative;
  z-index: 2;
  transform: translateZ(0);
  transition: outline-color 0.12s ease, box-shadow 0.12s ease;
}
`;

export function installUiNav() {
    if (installed) return () => { };
    installed = true;

    const style = document.createElement('style');
    style.setAttribute('data-ui-nav', '1');
    style.textContent = STYLE;
    document.head.appendChild(style);

    // Мышь/клавиатура — значит подсветка геймпада больше не нужна
    const drop = () => clearFocus();
    window.addEventListener('mousedown', drop, true);
    window.addEventListener('keydown', drop, true);

    const onConnect = () => { lastMoveAt = 0; };
    window.addEventListener('gamepadconnected', onConnect);

    // Интерфейс перерисовался (открылась модалка, сменился экран) —
    // список элементов нужно перечитать, иначе одно нажатие уйдёт «в пустоту»
    const observer = new MutationObserver(() => { cacheAt = 0; });
    observer.observe(document.body, { childList: true, subtree: true });

    timer = setInterval(poll, POLL_MS);

    return () => {
        installed = false;
        if (timer) { clearInterval(timer); timer = null; }
        window.removeEventListener('mousedown', drop, true);
        window.removeEventListener('keydown', drop, true);
        window.removeEventListener('gamepadconnected', onConnect);
        observer.disconnect();
        clearFocus();
        style.remove();
    };
}
