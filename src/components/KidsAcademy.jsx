import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import T from '../styles/tokens.js';
import { Key } from './ui/index.jsx';
import { AcademyStage } from '../academy/AcademyStage.js';
import { gamepadState } from '../gamepad.js';
import { ACADEMY_LESSONS, AXIS_INFO, DRONE_PARTS, SAFETY_RULES, tiltText } from '../academy/lessons.js';

// ══════════════════════════════════════════════════════════════════════════════
//  АКАДЕМИЯ FPV — режим обучения для детей
// ══════════════════════════════════════════════════════════════════════════════
//
//  Экраны режима:
//   • слева  — карточка урока (что это / как делать / подсказки);
//   • справа — список уроков и телеметрия (тангаж, крен, рыскание, газ, высота);
//   • снизу  — живая схема стиков: они двигаются точно так же, как анимация
//              дрона, и подсвечивают ось текущего урока;
//   • в центре — дрон от третьего лица с циклической анимацией.
// ══════════════════════════════════════════════════════════════════════════════

// ── Звук (короткие «пики», чтобы ребёнку было веселее) ────────────────────────
let actx = null;
let mutedFlag = false;
function beep(freq = 660, dur = 0.12, type = 'sine', vol = 0.14) {
    if (mutedFlag) return;
    try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        if (actx.state === 'suspended') actx.resume();
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.value = vol;
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.start();
        gain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
        osc.stop(actx.currentTime + dur + 0.03);
    } catch (e) { /* звук не критичен */ }
}
function playGoal() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.16, 'triangle', 0.16), i * 110));
}

// ── Живая схема стиков ────────────────────────────────────────────────────────
//  Значения берём прямо из 3D-сцены в своём requestAnimationFrame — так схема
//  движется синхронно с анимацией дрона и не тормозит React.

const STICK_SIZE = 118;
const DOT_RANGE = STICK_SIZE * 0.30;

function AxisLabel({ labelRef, text, color, style }) {
    return (
        <div
            ref={labelRef}
            style={{
                fontFamily: T.mono, fontSize: 8.5, letterSpacing: 0.6,
                color: 'rgba(255,255,255,0.28)', whiteSpace: 'nowrap',
                transition: 'color 0.2s, transform 0.2s, text-shadow 0.2s',
                ...style,
            }}
        >{text}</div>
    );
}

function ControllerPad({ stageRef, phase }) {
    const dotL = useRef(null);
    const dotR = useRef(null);
    const ringL = useRef(null);
    const ringR = useRef(null);
    const thrBar = useRef(null);
    const labels = useRef({});
    const lastFocus = useRef('__none__');

    useEffect(() => {
        let raf = null;
        const tick = () => {
            raf = requestAnimationFrame(tick);
            const stage = stageRef.current;
            if (!stage) return;
            const s = stage.getSticks();
            const rd = stage.getReadout();

            if (dotL.current) dotL.current.style.transform = `translate(-50%,-50%) translate(${s.lx * DOT_RANGE}px, ${-s.ly * DOT_RANGE}px)`;
            if (dotR.current) dotR.current.style.transform = `translate(-50%,-50%) translate(${s.rx * DOT_RANGE}px, ${-s.ry * DOT_RANGE}px)`;
            if (thrBar.current) thrBar.current.style.height = `${Math.round(s.throttle * 100)}%`;

            const focus = rd.focus || null;
            if (focus !== lastFocus.current) {
                lastFocus.current = focus;
                const set = (key, active, color) => {
                    const el = labels.current[key];
                    if (!el) return;
                    el.style.color = active ? color : 'rgba(255,255,255,0.28)';
                    el.style.textShadow = active ? `0 0 10px ${color}` : 'none';
                    el.style.transform = active ? 'scale(1.08)' : 'scale(1)';
                };
                set('throttle_up', focus === 'throttle', AXIS_INFO.throttle.color);
                set('throttle_down', focus === 'throttle', AXIS_INFO.throttle.color);
                set('yaw_left', focus === 'yaw', AXIS_INFO.yaw.color);
                set('yaw_right', focus === 'yaw', AXIS_INFO.yaw.color);
                set('pitch_up', focus === 'pitch', AXIS_INFO.pitch.color);
                set('pitch_down', focus === 'pitch', AXIS_INFO.pitch.color);
                set('roll_left', focus === 'roll', AXIS_INFO.roll.color);
                set('roll_right', focus === 'roll', AXIS_INFO.roll.color);

                const ring = (el, color) => {
                    if (!el) return;
                    el.style.borderColor = color ? `${color}cc` : 'rgba(255,255,255,0.12)';
                    el.style.boxShadow = color ? `0 0 22px ${color}55, inset 0 0 26px ${color}22` : 'none';
                };
                ring(ringL.current, focus === 'throttle' || focus === 'yaw'
                    ? (focus === 'throttle' ? AXIS_INFO.throttle.color : AXIS_INFO.yaw.color) : null);
                ring(ringR.current, focus === 'pitch' || focus === 'roll'
                    ? (focus === 'pitch' ? AXIS_INFO.pitch.color : AXIS_INFO.roll.color) : null);
            }
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [stageRef]);

    const active = phase === 'try';

    return (
        <div style={{
            display: 'flex', alignItems: 'flex-end', gap: 18,
            padding: '12px 16px', borderRadius: 10,
            background: 'rgba(6,10,16,0.82)',
            border: `1px solid ${active ? 'rgba(0,230,100,0.35)' : T.border}`,
            backdropFilter: 'blur(10px)',
        }}>
            {/* Левый стик */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <AxisLabel labelRef={el => { labels.current.throttle_up = el; }} text={AXIS_INFO.throttle.up} color={AXIS_INFO.throttle.color} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AxisLabel labelRef={el => { labels.current.yaw_left = el; }} text="◀" color={AXIS_INFO.yaw.color} />
                    <div ref={ringL} style={circleStyle}>
                        <div style={crossH} /><div style={crossV} />
                        <div ref={dotL} style={{ ...dotStyle, background: '#7fe9ff', boxShadow: '0 0 12px #7fe9ff' }} />
                    </div>
                    <AxisLabel labelRef={el => { labels.current.yaw_right = el; }} text="▶" color={AXIS_INFO.yaw.color} />
                </div>
                <AxisLabel labelRef={el => { labels.current.throttle_down = el; }} text={AXIS_INFO.throttle.down} color={AXIS_INFO.throttle.color} />
                <div style={{ fontFamily: T.mono, fontSize: 8, color: 'rgba(255,255,255,0.35)', letterSpacing: 1 }}>
                    ЛЕВЫЙ: ВЫСОТА + ПОВОРОТ
                </div>
            </div>

            {/* Полоска газа */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ fontFamily: T.mono, fontSize: 8, color: T.muted }}>ГАЗ</div>
                <div style={{
                    width: 12, height: STICK_SIZE, borderRadius: 6,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'flex-end',
                }}>
                    <div ref={thrBar} style={{
                        width: '100%', height: '50%',
                        background: `linear-gradient(to top, ${AXIS_INFO.throttle.color}, #7fe9ff)`,
                    }} />
                </div>
            </div>

            {/* Правый стик */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <AxisLabel labelRef={el => { labels.current.pitch_up = el; }} text={AXIS_INFO.pitch.up} color={AXIS_INFO.pitch.color} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AxisLabel labelRef={el => { labels.current.roll_left = el; }} text="◀" color={AXIS_INFO.roll.color} />
                    <div ref={ringR} style={circleStyle}>
                        <div style={crossH} /><div style={crossV} />
                        <div ref={dotR} style={{ ...dotStyle, background: '#ffd166', boxShadow: '0 0 12px #ffd166' }} />
                    </div>
                    <AxisLabel labelRef={el => { labels.current.roll_right = el; }} text="▶" color={AXIS_INFO.roll.color} />
                </div>
                <AxisLabel labelRef={el => { labels.current.pitch_down = el; }} text={AXIS_INFO.pitch.down} color={AXIS_INFO.pitch.color} />
                <div style={{ fontFamily: T.mono, fontSize: 8, color: 'rgba(255,255,255,0.35)', letterSpacing: 1 }}>
                    ПРАВЫЙ: НАКЛОН
                </div>
            </div>
        </div>
    );
}

const circleStyle = {
    position: 'relative', width: STICK_SIZE, height: STICK_SIZE, borderRadius: '50%',
    background: 'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.07), rgba(0,0,0,0.55))',
    border: '1px solid rgba(255,255,255,0.12)',
    transition: 'border-color 0.25s, box-shadow 0.25s',
    flexShrink: 0,
};
const crossH = { position: 'absolute', left: '12%', right: '12%', top: '50%', height: 1, background: 'rgba(255,255,255,0.10)' };
const crossV = { position: 'absolute', top: '12%', bottom: '12%', left: '50%', width: 1, background: 'rgba(255,255,255,0.10)' };
const dotStyle = { position: 'absolute', left: '50%', top: '50%', width: 16, height: 16, borderRadius: '50%', transform: 'translate(-50%,-50%)' };

// ── Панель телеметрии ─────────────────────────────────────────────────────────

function Bar({ barRef, textRef, color, startCenter }) {
    return (
        <div style={{ marginBottom: 9 }}>
            <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                {startCenter && <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.25)' }} />}
                <div ref={barRef} style={{
                    position: 'absolute', top: 0, bottom: 0, left: 0, width: '0%',
                    background: `linear-gradient(to right, ${color}88, ${color})`,
                }} />
            </div>
            <div ref={textRef} style={{
                fontFamily: T.mono, fontSize: 9.5, color: 'rgba(255,255,255,0.55)',
                marginTop: 3, minHeight: 12,
            }} />
        </div>
    );
}

function ReadoutPanel({ stageRef, lesson }) {
    const rows = lesson.readout || ['pitch', 'roll', 'yaw', 'throttle', 'alt', 'speed'];
    const showMode = !!lesson.modeSwitch;

    const pitchBar = useRef(null), pitchTxt = useRef(null);
    const rollBar = useRef(null), rollTxt = useRef(null);
    const yawBar = useRef(null), yawTxt = useRef(null);
    const thrBar = useRef(null), thrTxt = useRef(null);
    const altTxt = useRef(null), spdTxt = useRef(null);
    const modeTxt = useRef(null);

    useEffect(() => {
        let raf = null;
        let frame = 0;
        const tick = () => {
            raf = requestAnimationFrame(tick);
            // Приборы обновляем ~30 раз в секунду: DOM-записей вдвое меньше,
            // а глаз разницы не видит (схема стиков ниже обновляется каждый кадр).
            if ((frame++ & 1) === 1) return;
            const stage = stageRef.current;
            if (!stage) return;
            const rd = stage.getReadout();
            const st = stage.getSticks();

            const center = (bar, v, color) => {
                if (!bar) return;
                const w = Math.min(50, Math.abs(v) * 50);
                bar.style.width = `${w}%`;
                if (v >= 0) { bar.style.left = '50%'; bar.style.right = 'auto'; }
                else { bar.style.left = `${50 - w}%`; bar.style.right = 'auto'; }
                bar.style.background = `linear-gradient(to right, ${color}88, ${color})`;
            };

            center(pitchBar.current, rd.pitchDeg / 30, AXIS_INFO.pitch.color);
            if (pitchTxt.current) pitchTxt.current.textContent = `ТАНГАЖ: ${tiltText(rd.pitchDeg, 'pitch')}`;

            center(rollBar.current, rd.rollDeg / 30, AXIS_INFO.roll.color);
            if (rollTxt.current) rollTxt.current.textContent = `КРЕН: ${tiltText(rd.rollDeg, 'roll')}`;

            center(yawBar.current, st.lx, AXIS_INFO.yaw.color);
            if (yawTxt.current) {
                const dir = Math.abs(st.lx) < 0.08 ? 'держим курс' : (st.lx > 0 ? 'поворот вправо' : 'поворот влево');
                yawTxt.current.textContent = `РЫСКАНИЕ: ${dir} · курс ${Math.round(rd.headingDeg)}°`;
            }

            if (thrBar.current) {
                const w = Math.round(rd.throttlePct);
                thrBar.current.style.width = `${w}%`;
                thrBar.current.style.left = '0%';
                thrBar.current.style.background = `linear-gradient(to right, ${AXIS_INFO.throttle.color}88, ${AXIS_INFO.throttle.color})`;
            }
            if (thrTxt.current) thrTxt.current.textContent = `ГАЗ: ${rd.throttlePct}%`;

            if (altTxt.current) altTxt.current.textContent = `${rd.alt.toFixed(1)} м`;
            if (spdTxt.current) spdTxt.current.textContent = `${(rd.speed * 3.6).toFixed(0)} км/ч`;

            if (modeTxt.current && showMode) {
                const angle = rd.modePhase === 'angle';
                modeTxt.current.textContent = angle ? 'РЕЖИМ ANGLE — дрон сам выравнивается' : 'РЕЖИМ ACRO — дрон держит наклон';
                modeTxt.current.style.color = angle ? T.accent : T.amber;
                modeTxt.current.style.borderColor = angle ? 'rgba(0,230,100,0.4)' : 'rgba(245,166,35,0.4)';
            }
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [stageRef, showMode]);

    const rowLabel = (title, extra) => (
        <div style={{
            fontFamily: T.mono, fontSize: 10.5, color: T.muted,
            letterSpacing: 1.4, marginBottom: 5, display: 'flex', justifyContent: 'space-between',
        }}>
            <span>{title}</span><span>{extra}</span>
        </div>
    );

    return (
        <div style={{
            padding: '14px 16px', borderRadius: 12,
            background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}`,
            backdropFilter: 'blur(10px)', width: 264, boxSizing: 'border-box',
        }}>
            <div style={{ fontFamily: T.mono, fontSize: 11, color: T.accent, letterSpacing: 2.5, marginBottom: 12 }}>
                ПРИБОРЫ ДРОНА
            </div>

            {rows.includes('pitch') && (<>{rowLabel('ТАНГАЖ ↕')}<Bar barRef={pitchBar} textRef={pitchTxt} color={AXIS_INFO.pitch.color} startCenter /></>)}
            {rows.includes('roll') && (<>{rowLabel('КРЕН ↔')}<Bar barRef={rollBar} textRef={rollTxt} color={AXIS_INFO.roll.color} startCenter /></>)}
            {rows.includes('yaw') && (<>{rowLabel('РЫСКАНИЕ ↔')}<Bar barRef={yawBar} textRef={yawTxt} color={AXIS_INFO.yaw.color} startCenter /></>)}

            {rows.includes('throttle') && (
                <>
                    {rowLabel('ГАЗ', '0–100%')}
                    <Bar barRef={thrBar} textRef={thrTxt} color={AXIS_INFO.throttle.color} />
                </>
            )}

            {(rows.includes('alt') || rows.includes('speed')) && (
                <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                    {rows.includes('alt') && (
                        <div style={{ flex: 1 }}>
                            <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.muted, letterSpacing: 1.2 }}>ВЫСОТА</div>
                            <div ref={altTxt} style={{ fontFamily: T.mono, fontSize: 19, color: '#cfe9ff', fontWeight: 700 }}>0.0 м</div>
                        </div>
                    )}
                    {rows.includes('speed') && (
                        <div style={{ flex: 1 }}>
                            <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.muted, letterSpacing: 1.2 }}>СКОРОСТЬ</div>
                            <div ref={spdTxt} style={{ fontFamily: T.mono, fontSize: 19, color: '#cfe9ff', fontWeight: 700 }}>0 км/ч</div>
                        </div>
                    )}
                </div>
            )}

            {showMode && (
                <div ref={modeTxt} style={{
                    marginTop: 10, padding: '6px 8px', borderRadius: 5,
                    border: '1px solid rgba(0,230,100,0.4)',
                    fontFamily: T.mono, fontSize: 9, color: T.accent, lineHeight: 1.4,
                }}>РЕЖИМ ANGLE</div>
            )}
        </div>
    );
}

// ── Блок практики: цель и прогресс ────────────────────────────────────────────

function PracticeBox({ practiceRef, lesson, phase }) {
    const [state, setState] = useState({ progress: 0, done: false });
    useEffect(() => {
        const id = setInterval(() => {
            const p = practiceRef.current;
            setState(prev => (Math.abs(prev.progress - p.progress) > 0.01 || prev.done !== p.done
                ? { progress: p.progress, done: p.done } : prev));
        }, 100);
        return () => clearInterval(id);
    }, [practiceRef, lesson.id, phase]);

    const pct = Math.round(state.progress * 100);
    const color = state.done ? T.accent : T.amber;
    // У урока «ANGLE и ACRO» нет измеримой цели — показываем только текст
    const measurable = lesson.practice?.type !== 'none';

    return (
        <div style={{
            marginTop: 14, padding: '10px 12px', borderRadius: 8,
            border: `1px solid ${color}55`, background: `${color}12`,
        }}>
            <div style={{ fontFamily: T.mono, fontSize: 8.5, color, letterSpacing: 2, marginBottom: 6 }}>
                {phase === 'try' ? '✋ ТВОЯ ОЧЕРЕДЬ — ЗАДАНИЕ' : (state.done ? '✅ ЗАДАНИЕ ВЫПОЛНЕНО' : '🎯 ЗАДАНИЕ')}
            </div>
            <div style={{ fontFamily: T.sans, fontSize: 13, color: T.text, marginBottom: 8, lineHeight: 1.4 }}>
                {lesson.practice?.text}
            </div>
            {measurable && (
                <div style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                    <div style={{
                        width: `${pct}%`, height: '100%',
                        background: `linear-gradient(to right, ${color}88, ${color})`,
                        transition: 'width 0.15s linear',
                    }} />
                </div>
            )}
            <div style={{ fontFamily: T.mono, fontSize: 9, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
                {!measurable
                    ? 'Тренируйся и жми «ДАЛЬШЕ», когда почувствуешь разницу'
                    : (state.done ? 'МОЛОДЕЦ! Жми «Дальше»' : `выполнено на ${pct}%`)}
            </div>
        </div>
    );
}

// ── Конфетти при выполнении задания ───────────────────────────────────────────

function Confetti() {
    const items = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 1.2,
        dur: 1.8 + Math.random() * 1.4,
        emoji: ['🎉', '⭐', '✨', '🚁', '🏆', '💚'][i % 6],
        size: 16 + Math.random() * 18,
    })), []);
    return (
        <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 400, overflow: 'hidden' }}>
            {items.map((it, i) => (
                <span key={i} style={{
                    position: 'absolute', left: `${it.left}%`, top: -40,
                    fontSize: it.size,
                    animation: `academyFall ${it.dur}s linear ${it.delay}s forwards`,
                }}>{it.emoji}</span>
            ))}
        </div>
    );
}

// ── Кнопка режима (ANGLE / ACRO) ──────────────────────────────────────────────

function Btn({ children, onClick, color = T.accent, filled = false, small = false, title, ...rest }) {
    return (
        <button
            {...rest}
            title={title}
            onClick={onClick}
            style={{
                padding: small ? '6px 12px' : '10px 16px',
                borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${filled ? color : color + '55'}`,
                background: filled ? color : `${color}14`,
                color: filled ? '#03130a' : color,
                fontFamily: T.mono, fontSize: small ? 9.5 : 11, fontWeight: 700,
                letterSpacing: 1.2, transition: 'all 0.15s', whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.background = filled ? color : `${color}26`; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.background = filled ? color : `${color}14`; }}
        >{children}</button>
    );
}

// ══════════════════════════════════════════════════════════════════════════════
//  Главный компонент
// ══════════════════════════════════════════════════════════════════════════════

export function KidsAcademy({ onExit, onFly, controllerType = 'gamepad', invertPitch = false }) {
    const hostRef = useRef(null);
    const stageRef = useRef(null);
    const practiceRef = useRef({ progress: 0, done: false, label: '' });
    const lessonIdxRef = useRef(0);

    const [lessonIdx, setLessonIdx] = useState(0);
    const [phase, setPhase] = useState('demo');
    const [celebrate, setCelebrate] = useState(false);
    const [finished, setFinished] = useState(false);
    const [highlight, setHighlight] = useState(0);
    const [muted, setMuted] = useState(false);
    const [flightMode, setFlightMode] = useState('angle');
    const [padName, setPadName] = useState('КЛАВИАТУРА');
    const [modelReady, setModelReady] = useState(false);

    const lesson = ACADEMY_LESSONS[lessonIdx];

    useEffect(() => { mutedFlag = muted; }, [muted]);
    useEffect(() => { lessonIdxRef.current = lessonIdx; }, [lessonIdx]);

    // ── Инициализация 3D-сцены ───────────────────────────────────────────────
    //  Canvas создаём сами и вкладываем в контейнер: при повторном входе в
    //  режим (и при hot-reload) всегда получается свежий WebGL-контекст.
    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        host.appendChild(canvas);

        const stage = new AcademyStage(canvas, {
            onEvent: (type) => {
                if (type === 'goal') { setCelebrate(true); playGoal(); }
                else if (type === 'ring') beep(980, 0.09, 'triangle', 0.15);
            },
            onHighlight: (i) => setHighlight(i),
            onPractice: (p) => { practiceRef.current = p; },
        });
        stageRef.current = stage;
        // Сбрасываем «защёлки» кнопок геймпада, нажатых до входа в академию
        gamepadState.uiPrev = false;
        gamepadState.uiNext = false;
        gamepadState.uiAction = false;
        // То же управление, что и в боевом режиме: тип контроллера + инверсия тангажа
        stage.configureInput({ controllerType, invertPitch });
        const ph = stage.setLesson(0);
        setPhase(ph);
        stage.start();

        return () => {
            stage.dispose();
            stageRef.current = null;
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        };
    }, []);

    // ── Настройки управления могут прийти позже (без пересоздания сцены) ─────
    useEffect(() => {
        stageRef.current?.configureInput({ controllerType, invertPitch });
    }, [controllerType, invertPitch]);

    // ── Имя подключённого пульта и готовность модели ─────────────────────────
    useEffect(() => {
        const id = setInterval(() => {
            const s = stageRef.current;
            if (!s) return;
            const rd = s.getReadout();
            setPadName(rd.padName || 'КЛАВИАТУРА');
            setModelReady(!!rd.ready);
        }, 500);
        return () => clearInterval(id);
    }, []);

    // ── Переходы по урокам ───────────────────────────────────────────────────
    const goLesson = useCallback((idx) => {
        const stage = stageRef.current;
        if (!stage) return;
        const clamped = Math.max(0, Math.min(ACADEMY_LESSONS.length - 1, idx));
        const ph = stage.setLesson(clamped);
        stage.setFlightMode('angle');
        setFlightMode('angle');
        setLessonIdx(clamped);
        setPhase(ph);
        setCelebrate(false);
        setFinished(false);
        setHighlight(0);
        beep(560, 0.07, 'sine', 0.1);
    }, []);

    const startTry = useCallback(() => {
        const stage = stageRef.current;
        if (!stage) return;
        stage.setFlightMode(flightMode);
        stage.setPhase('try');
        setPhase('try');
        setCelebrate(false);
        beep(720, 0.1, 'triangle', 0.13);
    }, [flightMode]);

    const restartDemo = useCallback(() => {
        const stage = stageRef.current;
        if (!stage) return;
        stage.restart();
        beep(440, 0.07, 'square', 0.08);
    }, []);

    const nextLesson = useCallback(() => {
        const cur = lessonIdxRef.current;
        if (cur < ACADEMY_LESSONS.length - 1) {
            goLesson(cur + 1);
        } else {
            // Последний урок пройден — показываем финальную карточку курса
            setCelebrate(false);
            setFinished(true);
            stageRef.current?.idle();   // дрон сам аккуратно сядет на площадку
            playGoal();
        }
    }, [goLesson]);

    const prevLesson = useCallback(() => {
        const cur = lessonIdxRef.current;
        if (cur > 0) goLesson(cur - 1);
    }, [goLesson]);

    const changeMode = useCallback((mode) => {
        const stage = stageRef.current;
        setFlightMode(mode);
        if (stage) stage.setFlightMode(mode);
        beep(mode === 'acro' ? 520 : 660, 0.08, 'sine', 0.1);
    }, []);

    // ── Автопереход «посмотрел → попробуй сам» ───────────────────────────────
    useEffect(() => {
        if (phase !== 'demo') return;
        if (!lesson.practice || !lesson.demoTime) return;
        const id = setTimeout(() => startTry(), Math.round(lesson.demoTime * 1000) + 600);
        return () => clearTimeout(id);
    }, [lessonIdx, phase, lesson, startTry]);

    // ── Кнопки геймпада для урока: LB/RB — уроки, Y — «попробовать самому» ────
    //  Чтобы ребёнку не нужно было «водить» фокус по интерфейсу крестовиной.
    //  (Объявлено после prevLesson/nextLesson/startTry — иначе TDZ в зависимостях.)
    useEffect(() => {
        const id = setInterval(() => {
            if (gamepadState.uiPrev) { gamepadState.uiPrev = false; prevLesson(); }
            if (gamepadState.uiNext) { gamepadState.uiNext = false; nextLesson(); }
            if (gamepadState.uiAction) {
                gamepadState.uiAction = false;
                if (finished) { /* на финальной карточке — только кнопки */ }
                else if (phase === 'demo' && lesson.practice) startTry();
                else nextLesson();
            }
        }, 100);
        return () => clearInterval(id);
    }, [phase, lesson, finished, startTry, nextLesson, prevLesson]);

    // ── Горячие клавиши интерфейса ───────────────────────────────────────────
    useEffect(() => {
        const onKey = (e) => {
            if (e.repeat) return;   // удержание Space/Enter не должно проматывать уроки
            // На финальной карточке курса работает только выход в меню
            if (finished) {
                if (e.code === 'Escape') { e.preventDefault(); onExit(); }
                return;
            }
            switch (e.code) {
                case 'Escape': e.preventDefault(); onExit(); break;
                case 'Space':
                    e.preventDefault();
                    // «Попробовать самому» — только там, где есть задание-практика
                    if (phase === 'demo' && lesson.practice) startTry();
                    else nextLesson();
                    break;
                case 'Enter': e.preventDefault(); nextLesson(); break;
                case 'KeyQ': prevLesson(); break;
                case 'KeyE': nextLesson(); break;
                case 'KeyR': e.preventDefault(); restartDemo(); break;
                case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight':
                    e.preventDefault(); break;
                default: break;
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onExit, phase, lesson, finished, startTry, nextLesson, prevLesson, restartDemo]);

    // ── Рендер ───────────────────────────────────────────────────────────────
    const showTryButton = phase === 'demo' && !!lesson.practice;

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: T.bg, overflow: 'hidden' }}>
            <style>{`
                @keyframes academyFall {
                    0%   { transform: translateY(-40px) rotate(0deg); opacity: 0; }
                    10%  { opacity: 1; }
                    100% { transform: translateY(105vh) rotate(420deg); opacity: 0.9; }
                }
                @keyframes academyPulse {
                    0%, 100% { transform: scale(1); opacity: 1; }
                    50%      { transform: scale(1.05); opacity: 0.75; }
                }
                @keyframes academyIn {
                    from { opacity: 0; transform: translateY(8px); }
                    to   { opacity: 1; transform: translateY(0); }
                }
                .academy-card-in { animation: academyIn 0.35s ease forwards; }
            `}</style>

            {/* 3D-сцена (canvas создаётся и вкладывается в этот контейнер) */}
            <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />

            {/* ── Верхняя панель ── */}
            <div style={{
                position: 'absolute', top: 10, left: 12, right: 12, zIndex: 5,
                display: 'flex', alignItems: 'center', gap: 12,
            }}>
                <div style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '8px 14px', borderRadius: 8,
                    background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}`,
                    backdropFilter: 'blur(10px)',
                }}>
                    <span style={{ fontSize: 18 }}>🎓</span>
                    <div>
                        <div style={{ fontFamily: T.mono, fontSize: 11.5, color: T.accent, letterSpacing: 2.5 }}>
                            АКАДЕМИЯ FPV — УЧИМСЯ ЛЕТАТЬ
                        </div>
                        <div style={{ fontFamily: T.mono, fontSize: 8.5, color: T.muted, letterSpacing: 1.6 }}>
                            ДЕТСКИЙ РЕЖИМ ОБУЧЕНИЯ · ШАГ {lessonIdx + 1} ИЗ {ACADEMY_LESSONS.length}
                        </div>
                    </div>
                </div>

                {/* Фаза занятия */}
                <div style={{
                    padding: '7px 14px', borderRadius: 8,
                    background: phase === 'try' ? 'rgba(0,230,100,0.16)' : 'rgba(56,182,255,0.14)',
                    border: `1px solid ${phase === 'try' ? 'rgba(0,230,100,0.45)' : 'rgba(56,182,255,0.4)'}`,
                    fontFamily: T.mono, fontSize: 10, letterSpacing: 1.6,
                    color: phase === 'try' ? T.accent : T.blue,
                    animation: phase === 'try' ? 'academyPulse 2s ease-in-out infinite' : 'none',
                }}>
                    {phase === 'try' ? '✋ ТВОЯ ОЧЕРЕДЬ' : '👀 СМОТРИ И ЗАПОМИНАЙ'}
                </div>

                {lesson.modeSwitch && phase === 'try' && (
                    <div style={{ display: 'flex', gap: 6, padding: 4, borderRadius: 8, background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}` }}>
                        {['angle', 'acro'].map(m => (
                            <button
                                key={m}
                                onClick={() => changeMode(m)}
                                style={{
                                    padding: '6px 12px', borderRadius: 5, cursor: 'pointer',
                                    border: `1px solid ${flightMode === m ? (m === 'angle' ? T.accent : T.amber) : 'transparent'}`,
                                    background: flightMode === m ? (m === 'angle' ? 'rgba(0,230,100,0.18)' : 'rgba(245,166,35,0.18)') : 'transparent',
                                    color: flightMode === m ? (m === 'angle' ? T.accent : T.amber) : T.muted,
                                    fontFamily: T.mono, fontSize: 10, letterSpacing: 1.4, fontWeight: 700,
                                }}
                            >{m.toUpperCase()}</button>
                        ))}
                    </div>
                )}

                <div style={{ flex: 1 }} />

                {!modelReady && (
                    <div style={{
                        padding: '7px 12px', borderRadius: 8,
                        background: 'rgba(245,166,35,0.14)', border: '1px solid rgba(245,166,35,0.4)',
                        fontFamily: T.mono, fontSize: 9, color: T.amber, letterSpacing: 1.2,
                        animation: 'academyPulse 2s ease-in-out infinite',
                    }}>
                        ⏳ ЗАГРУЖАЕМ ДРОН…
                    </div>
                )}

                <div style={{
                    padding: '7px 12px', borderRadius: 8,
                    background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}`,
                    fontFamily: T.mono, fontSize: 9, color: T.muted, letterSpacing: 1.2,
                }}>
                    🎮 {padName}
                </div>

                <Btn small color="#9aa4ad" onClick={() => setMuted(m => !m)} title="Звук обучения">
                    {muted ? '🔇' : '🔊'}
                </Btn>
                <Btn small color={T.blue} onClick={onExit} data-nav-back>ВЫЙТИ В МЕНЮ</Btn>
                {onFly && <Btn small filled onClick={onFly}>СВОБОДНЫЙ ПОЛЁТ В ИГРЕ →</Btn>}
            </div>

            {/* ── Карточка урока ── */}
            <div
                key={lesson.id}
                className="academy-card-in"
                style={{
                    position: 'absolute', top: 78, left: 12, zIndex: 5,
                    width: 372, maxHeight: 'calc(100vh - 320px)', overflowY: 'auto',
                    padding: '16px 18px', borderRadius: 12,
                    background: 'rgba(6,10,16,0.86)', border: `1px solid ${T.border}`,
                    borderTop: `2px solid ${lesson.color}`,
                    backdropFilter: 'blur(12px)',
                    boxShadow: '0 10px 40px rgba(0,0,0,0.55)',
                }}
            >
                <div style={{ fontFamily: T.mono, fontSize: 9, color: lesson.color, letterSpacing: 2.4, marginBottom: 4 }}>
                    УРОК {lessonIdx + 1} · {lesson.subtitle.toUpperCase()}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <span style={{ fontSize: 30 }}>{lesson.icon}</span>
                    <div style={{ fontFamily: T.sans, fontSize: 20, fontWeight: 700, color: '#eaf7ee', lineHeight: 1.15 }}>
                        {lesson.title}
                    </div>
                </div>

                {/* Знакомство с частями дрона */}
                {lesson.id === 'intro' && (
                    <div style={{
                        marginBottom: 12, padding: '10px 12px', borderRadius: 8,
                        border: `1px solid ${lesson.color}55`, background: `${lesson.color}12`,
                    }}>
                        <div style={{ fontFamily: T.mono, fontSize: 9, color: lesson.color, letterSpacing: 1.8, marginBottom: 6 }}>
                            {DRONE_PARTS[highlight]?.icon} {DRONE_PARTS[highlight]?.label}
                        </div>
                        <div style={{ fontFamily: T.sans, fontSize: 13, color: T.text, lineHeight: 1.5 }}>
                            {DRONE_PARTS[highlight]?.text}
                        </div>
                    </div>
                )}

                <div style={{ marginBottom: 14 }}>
                    <div style={{ fontFamily: T.mono, fontSize: 11, color: T.blue, letterSpacing: 2, marginBottom: 7 }}>
                        🤔 ЧТО ЭТО
                    </div>
                    <div style={{ fontFamily: T.sans, fontSize: 14.5, color: T.text, lineHeight: 1.55 }}>{lesson.what}</div>
                </div>

                <div style={{ marginBottom: 14 }}>
                    <div style={{ fontFamily: T.mono, fontSize: 11, color: T.accent, letterSpacing: 2, marginBottom: 7 }}>
                        🕹 КАК ДЕЛАТЬ
                    </div>
                    <div style={{ fontFamily: T.sans, fontSize: 14.5, color: T.text, lineHeight: 1.55 }}>{lesson.how}</div>
                </div>

                {lesson.keys?.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 10px', marginBottom: 12 }}>
                        {lesson.keys.map(([k, v]) => (
                            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <Key>{k}</Key>
                                <span style={{ fontFamily: T.sans, fontSize: 11, color: T.muted }}>{v}</span>
                            </div>
                        ))}
                    </div>
                )}

                {lesson.bullets?.length > 0 && (
                    <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {lesson.bullets.map((b, i) => (
                            <div key={i} style={{
                                display: 'flex', gap: 7, alignItems: 'flex-start',
                                fontFamily: T.sans, fontSize: 12.5, color: 'rgba(220,235,225,0.9)', lineHeight: 1.4,
                            }}>
                                <span style={{ color: lesson.color }}>▸</span>{b}
                            </div>
                        ))}
                    </div>
                )}

                {lesson.id === 'safety' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                        {SAFETY_RULES.map((r, i) => (
                            <div key={i} style={{
                                display: 'flex', gap: 8, alignItems: 'flex-start',
                                padding: '7px 9px', borderRadius: 6,
                                background: 'rgba(255,255,255,0.035)',
                                border: '1px solid rgba(255,255,255,0.05)',
                            }}>
                                <span style={{ fontSize: 14 }}>{r.icon}</span>
                                <span style={{ fontFamily: T.sans, fontSize: 12.5, color: T.text, lineHeight: 1.45 }}>{r.text}</span>
                            </div>
                        ))}
                    </div>
                )}

                {lesson.practice && phase === 'try' && (
                    <PracticeBox practiceRef={practiceRef} lesson={lesson} phase={phase} />
                )}

                <div style={{
                    marginTop: 4, padding: '9px 11px', borderRadius: 8,
                    background: 'rgba(245,166,35,0.08)', border: '1px solid rgba(245,166,35,0.25)',
                    fontFamily: T.sans, fontSize: 12.5, color: 'rgba(255,235,200,0.92)', lineHeight: 1.5,
                }}>
                    💡 {lesson.fun}
                </div>
            </div>

            {/* ── Список уроков ── */}
            <div style={{
                position: 'absolute', top: 78, right: 12, zIndex: 5, width: 268,
                display: 'flex', flexDirection: 'column', gap: 10,
            }}>
                <div style={{
                    padding: '12px 14px', borderRadius: 12,
                    background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}`,
                    backdropFilter: 'blur(10px)',
                }}>
                    <div style={{ fontFamily: T.mono, fontSize: 11, color: T.accent, letterSpacing: 2.2, marginBottom: 10 }}>
                        ПРОГРАММА ОБУЧЕНИЯ
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {ACADEMY_LESSONS.map((l, i) => {
                            const active = i === lessonIdx;
                            const passed = i < lessonIdx;
                            return (
                                <button
                                    key={l.id}
                                    onClick={() => goLesson(i)}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: 9,
                                        padding: '9px 10px', borderRadius: 8, cursor: 'pointer',
                                        border: `1px solid ${active ? l.color + '88' : 'transparent'}`,
                                        background: active ? `${l.color}18` : 'transparent',
                                        textAlign: 'left',
                                    }}
                                >
                                    <span style={{ fontSize: 15 }}>{l.icon}</span>
                                    <span style={{
                                        fontFamily: T.mono, fontSize: 11.5,
                                        color: active ? l.color : (passed ? 'rgba(255,255,255,0.5)' : T.muted),
                                        letterSpacing: 0.6, flex: 1, lineHeight: 1.25,
                                    }}>{l.title}</span>
                                    {passed && <span style={{ fontSize: 12, color: 'rgba(0,230,100,0.75)' }}>✓</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <ReadoutPanel stageRef={stageRef} lesson={lesson} />
            </div>

            {/* ── Низ: стики и кнопки ── */}
            <div style={{
                position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)',
                zIndex: 6, display: 'flex', alignItems: 'flex-end', gap: 12,
            }}>
                <ControllerPad stageRef={stageRef} phase={phase} />

                <div style={{
                    display: 'flex', flexDirection: 'column', gap: 8,
                    padding: '12px 14px', borderRadius: 10,
                    background: 'rgba(6,10,16,0.82)', border: `1px solid ${T.border}`,
                    backdropFilter: 'blur(10px)',
                }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                        <Btn small color="#9aa4ad" onClick={prevLesson} title="Предыдущий урок (Q)">◀ НАЗАД</Btn>
                        <Btn small color={T.blue} onClick={restartDemo} title="Ещё раз (R)">🔁 ЕЩЁ РАЗ</Btn>
                    </div>
                    {showTryButton
                        ? <Btn filled onClick={startTry} title="Попробовать самому (Пробел)">✋ ПОПРОБОВАТЬ САМОМУ</Btn>
                        : <Btn filled onClick={nextLesson} title="Следующий урок (Пробел / Enter)">ДАЛЬШЕ ▶</Btn>}
                    <div style={{ fontFamily: T.mono, fontSize: 8.5, color: T.muted, letterSpacing: 0.6, textAlign: 'center', lineHeight: 1.5 }}>
                        {showTryButton
                            ? 'ПРОБЕЛ — попробовать самому · Q / E — уроки · R — заново · ESC — меню'
                            : 'ПРОБЕЛ — дальше · Q / E — уроки · R — заново · ESC — меню'}
                        <br />
                        <span style={{ color: 'rgba(0,230,100,0.55)' }}>
                            ГЕЙМПАД: крестовина — выбор · A — нажать · B — назад · LB / RB — уроки · Y — дальше
                        </span>
                    </div>
                </div>
            </div>

            {/* ── Успех ── */}
            {celebrate && <Confetti />}
            {celebrate && (
                <div style={{
                    position: 'absolute', bottom: 250, left: '50%', transform: 'translateX(-50%)',
                    zIndex: 410, display: 'flex', alignItems: 'center', gap: 14,
                    padding: '14px 22px', borderRadius: 12,
                    background: 'linear-gradient(135deg, rgba(0,230,100,0.95), rgba(0,180,90,0.95))',
                    boxShadow: '0 10px 50px rgba(0,230,100,0.45)',
                    animation: 'academyPulse 1.6s ease-in-out infinite',
                }}>
                    <span style={{ fontSize: 30 }}>🏆</span>
                    <div>
                        <div style={{ fontFamily: T.mono, fontSize: 15, fontWeight: 700, color: '#03130a', letterSpacing: 1.5 }}>
                            МОЛОДЕЦ! ЗАДАНИЕ ВЫПОЛНЕНО
                        </div>
                        <div style={{ fontFamily: T.sans, fontSize: 12, color: 'rgba(3,19,10,0.8)' }}>
                            Ты настоящий пилот. Продолжай тренироваться!
                        </div>
                    </div>
                    <Btn small color="#03130a" onClick={nextLesson}>ДАЛЬШЕ ▶</Btn>
                    <Btn small color="#03130a" onClick={() => { setCelebrate(false); restartDemo(); }}>ЕЩЁ РАЗ</Btn>
                </div>
            )}

            {/* ── Курс пройден ── */}
            {finished && (
                <>
                    <Confetti />
                    <div style={{
                        position: 'absolute', inset: 0, zIndex: 420,
                        background: 'rgba(3,6,10,0.72)', backdropFilter: 'blur(6px)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                        <div className="academy-card-in" style={{
                            width: 560, padding: '28px 30px', borderRadius: 16, textAlign: 'center',
                            background: 'linear-gradient(160deg, rgba(8,26,16,0.98), rgba(6,12,20,0.98))',
                            border: '1px solid rgba(0,230,100,0.45)',
                            boxShadow: '0 20px 70px rgba(0,230,100,0.25)',
                        }}>
                            <div style={{ fontSize: 54, marginBottom: 6 }}>🎓</div>
                            <div style={{ fontFamily: T.mono, fontSize: 20, color: T.accent, letterSpacing: 3, marginBottom: 10 }}>
                                КУРС ПРОЙДЕН!
                            </div>
                            <div style={{ fontFamily: T.sans, fontSize: 14.5, color: T.text, lineHeight: 1.6, marginBottom: 18 }}>
                                Ты выучил газ, рыскание, тангаж и крен, разобрался с режимами ANGLE и ACRO
                                и знаешь правила безопасности. Теперь ты настоящий пилот — попробуй свои силы
                                на настоящей трассе!
                            </div>
                            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                                {onFly && <Btn filled onClick={onFly}>🚁 ЛЕТЕТЬ НА ТРАССУ</Btn>}
                                <Btn color={T.blue} onClick={() => goLesson(0)}>🔁 ПРОЙТИ ЗАНОВО</Btn>
                                <Btn color="#9aa4ad" onClick={onExit}>← В МЕНЮ</Btn>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export default KidsAcademy;
