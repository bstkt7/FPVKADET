import React, { useCallback, useEffect, useRef, useState } from 'react';
import T from '../styles/tokens.js';
import { AXIS_INFO } from '../config/axes.js';
import { setTouchInput, clearTouchInput, pushTouchAction } from '../gamepad.js';

// ══════════════════════════════════════════════════════════════════════════════
//  СЕНСОРНОЕ УПРАВЛЕНИЕ (мобильная версия)
// ══════════════════════════════════════════════════════════════════════════════
//  Левый круг: вертикаль — газ (абсолютный, как настоящая аппаратура: отпустил —
//  газ остался), горизонталь — рысканье (возвращается в центр).
//  Правый круг: тангаж (вертикаль) + крен (горизонталь), с возвратом в центр.
//  Кнопки: сброс/подрыв снаряда, смена вида, тип снаряда, выход.
// ══════════════════════════════════════════════════════════════════════════════

const PAD_MAX = 210;   // максимальный диаметр круга, px
const PAD_MIN = 132;

function usePadSize() {
    const [size, setSize] = useState(() => {
        const v = Math.min(window.innerWidth, window.innerHeight) * 0.34;
        return Math.max(PAD_MIN, Math.min(PAD_MAX, v));
    });
    useEffect(() => {
        const onResize = () => {
            const v = Math.min(window.innerWidth, window.innerHeight) * 0.34;
            setSize(Math.max(PAD_MIN, Math.min(PAD_MAX, v)));
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('orientationchange', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('orientationchange', onResize);
        };
    }, []);
    return size;
}

/** Один виртуальный стик: считает нормализованные смещения -1..1 */
function VirtualStick({ side, size, onMove, throttleHold, value }) {
    const padRef = useRef(null);
    const pointerId = useRef(null);
    const [knob, setKnob] = useState({ x: 0, y: 0 });   // -1..1, y вверх = +
    const [active, setActive] = useState(false);
    // Пока палец не касается, ручка стоит там, где ей велели снаружи (кнопка «50 %»)
    const shown = active ? knob : (value || knob);

    const compute = useCallback((clientX, clientY) => {
        const el = padRef.current;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const R = r.width / 2;
        let dx = (clientX - cx) / R;
        let dy = (cy - clientY) / R;      // вверх = +
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        return { x: dx, y: dy };
    }, []);

    const handleDown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerId.current = e.pointerId;
        padRef.current?.setPointerCapture?.(e.pointerId);
        setActive(true);
        const p = compute(e.clientX, e.clientY);
        if (p) { setKnob(p); onMove(p, true); }
    };

    const handleMove = (e) => {
        if (pointerId.current !== e.pointerId) return;
        e.preventDefault();
        const p = compute(e.clientX, e.clientY);
        if (p) { setKnob(p); onMove(p, false); }
    };

    const handleUp = (e) => {
        if (pointerId.current !== e.pointerId) return;
        pointerId.current = null;
        setActive(false);
        // Газ остаётся там, где отпустили; остальное возвращается в центр
        const rest = throttleHold ? { x: 0, y: knob.y } : { x: 0, y: 0 };
        setKnob(rest);
        onMove(rest, true, true);
    };

    const R = size / 2;
    const knobSize = Math.round(size * 0.36);
    const px = shown.x * (R - knobSize / 2 - 4);
    const py = -shown.y * (R - knobSize / 2 - 4);

    const isLeft = side === 'L';
    const vColor = isLeft ? AXIS_INFO.throttle.color : AXIS_INFO.pitch.color;
    const hColor = isLeft ? AXIS_INFO.yaw.color : AXIS_INFO.roll.color;

    return (
        <div
            ref={padRef}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerCancel={handleUp}
            style={{
                position: 'relative', width: size, height: size, borderRadius: '50%',
                touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
                background: active
                    ? 'radial-gradient(circle, rgba(0,0,0,0.42), rgba(0,0,0,0.18))'
                    : 'radial-gradient(circle, rgba(0,0,0,0.3), rgba(0,0,0,0.12))',
                border: `2px solid ${active ? vColor + 'aa' : 'rgba(255,255,255,0.22)'}`,
                boxShadow: active ? `0 0 26px ${vColor}33` : '0 8px 24px rgba(0,0,0,0.35)',
                transition: 'border-color 0.12s, box-shadow 0.12s',
            }}
        >
            {/* Перекрестие */}
            <div style={{ position: 'absolute', left: '50%', top: 8, bottom: 8, width: 1, background: 'rgba(255,255,255,0.10)' }} />
            <div style={{ position: 'absolute', top: '50%', left: 8, right: 8, height: 1, background: 'rgba(255,255,255,0.10)' }} />

            {/* Подписи осей */}
            <span style={{ position: 'absolute', top: 4, left: 0, right: 0, textAlign: 'center', fontFamily: T.mono, fontSize: 9.5, color: vColor, opacity: 0.75 }}>
                {isLeft ? 'ГАЗ ▲' : 'НОС ▲'}
            </span>
            <span style={{ position: 'absolute', bottom: 4, left: 0, right: 0, textAlign: 'center', fontFamily: T.mono, fontSize: 9.5, color: vColor, opacity: 0.75 }}>
                {isLeft ? 'ГАЗ ▼' : 'НОС ▼'}
            </span>
            <span style={{ position: 'absolute', left: 4, top: '50%', transform: 'translateY(-50%)', fontFamily: T.mono, fontSize: 9.5, color: hColor, opacity: 0.75 }}>
                {isLeft ? '◀' : '◀'}
            </span>
            <span style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', fontFamily: T.mono, fontSize: 9.5, color: hColor, opacity: 0.75 }}>
                {isLeft ? '▶' : '▶'}
            </span>

            {/* Ручка */}
            <div style={{
                position: 'absolute', left: '50%', top: '50%',
                width: knobSize, height: knobSize, borderRadius: '50%',
                marginLeft: -knobSize / 2, marginTop: -knobSize / 2,
                transform: `translate(${px}px, ${py}px)`,
                background: active
                    ? `radial-gradient(circle at 35% 30%, ${vColor}ee, ${vColor}66)`
                    : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55), rgba(255,255,255,0.18))',
                border: `1px solid ${active ? vColor : 'rgba(255,255,255,0.3)'}`,
                boxShadow: active ? `0 0 18px ${vColor}66` : 'none',
                transition: 'background 0.12s, transform 0.06s linear',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
                <span style={{ fontFamily: T.mono, fontSize: 10, color: active ? '#04140a' : 'rgba(0,0,0,0.55)', fontWeight: 700 }}>
                    {isLeft ? '⇕⇔' : '✛'}
                </span>
            </div>
        </div>
    );
}

export function TouchControls({ onExit }) {
    const size = usePadSize();
    const state = useRef({ yaw: 0, throttle: 0.5, pitch: 0, roll: 0 });
    const [throttlePct, setThrottlePct] = useState(50);
    // Положение ручки левого стика (нужно, чтобы «50 %» двигала её, а не только цифры)
    const [leftKnob, setLeftKnob] = useState({ x: 0, y: 0 });

    // Отправляем значения в общий gamepadState
    const push = useCallback(() => {
        setTouchInput({
            yaw: state.current.yaw,
            throttle: state.current.throttle,
            pitch: state.current.pitch,
            roll: state.current.roll,
        });
        setThrottlePct(Math.round(state.current.throttle * 100));
    }, []);

    useEffect(() => {
        push();
        return () => clearTouchInput();
    }, [push]);

    const onLeft = useCallback((p, initial, released) => {
        if (released) {
            // Газ остаётся, рысканье в центр
            state.current.yaw = 0;
            setLeftKnob({ x: 0, y: state.current.throttle * 2 - 1 });
        } else {
            state.current.yaw = Math.max(-1, Math.min(1, p.x));
            state.current.throttle = Math.max(0, Math.min(1, (p.y + 1) / 2));
            setLeftKnob({ x: p.x, y: p.y });
        }
        push();
    }, [push]);

    const onRight = useCallback((p) => {
        state.current.roll = Math.max(-1, Math.min(1, p.x));
        state.current.pitch = Math.max(-1, Math.min(1, p.y));
        push();
    }, [push]);

    const btn = (label, color, action, hint) => (
        <button
            onPointerDown={e => { e.preventDefault(); e.stopPropagation(); action(); }}
            style={{
                minWidth: 74, height: 54, borderRadius: 12, cursor: 'pointer',
                border: `1px solid ${color}66`,
                background: `linear-gradient(180deg, ${color}2a, ${color}12)`,
                color, fontFamily: T.mono, fontSize: 11.5, fontWeight: 700,
                letterSpacing: 0.6, lineHeight: 1.15,
                touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
                backdropFilter: 'blur(10px)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                gap: 2,
            }}
        >
            <span>{label}</span>
            {hint && <span style={{ fontSize: 9, opacity: 0.6, fontWeight: 400 }}>{hint}</span>}
        </button>
    );

    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 130, pointerEvents: 'none',
            fontFamily: T.sans,
        }}>
            {/* ── Стики ── */}
            <div style={{
                position: 'absolute', bottom: 14, left: 14, pointerEvents: 'auto',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            }}>
                <span style={{
                    fontFamily: T.mono, fontSize: 10.5, color: AXIS_INFO.throttle.color,
                    letterSpacing: 1.5, background: 'rgba(0,0,0,0.45)',
                    padding: '3px 8px', borderRadius: 6,
                }}>ГАЗ {throttlePct}%</span>
                <VirtualStick side="L" size={size} onMove={onLeft} throttleHold value={leftKnob} />
            </div>

            <div style={{
                position: 'absolute', bottom: 14, right: 14, pointerEvents: 'auto',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            }}>
                <span style={{
                    fontFamily: T.mono, fontSize: 10.5, color: AXIS_INFO.pitch.color,
                    letterSpacing: 1.5, background: 'rgba(0,0,0,0.45)',
                    padding: '3px 8px', borderRadius: 6,
                }}>ТАНГАЖ / КРЕН</span>
                <VirtualStick side="R" size={size} onMove={onRight} />
            </div>

            {/* ── Кнопки: над стиками, чтобы не перехватывать касания ── */}
            <div style={{
                position: 'absolute', bottom: size + 26, left: '50%', transform: 'translateX(-50%)',
                display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8,
                pointerEvents: 'auto', maxWidth: '94vw',
            }}>
                {btn('СБРОС', '#ff7cc8', () => pushTouchAction('drop'), 'N')}
                {btn('ВИД', '#38b6ff', () => pushTouchAction('camera'), 'Tab')}
                {btn('СНАРЯД', '#ffd166', () => pushTouchAction('payload'), 'V')}
                {btn('РЕСТАРТ', '#ff8844', () => pushTouchAction('restart'), 'R')}
                {btn('50%', '#00e664', () => {
                    state.current.throttle = 0.5;
                    setLeftKnob({ x: 0, y: 0 });
                    push();
                }, 'висение')}
            </div>

            {/* ── Выход ── */}
            <div style={{ position: 'absolute', top: 12, left: 12, pointerEvents: 'auto' }}>
                {btn('◀ ВЫХОД', '#ff3c3c', onExit, 'в меню')}
            </div>
        </div>
    );
}
