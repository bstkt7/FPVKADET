import React, { useEffect, useRef, useState } from 'react';
import T from '../styles/tokens.js';
import { Modal, ModalHeader } from './ui/Modal.jsx';
import {
    CALIBRATION_STEPS, AXIS_ROLE_LABELS, isValidAxisMap, matchPreset, AXIS_PRESETS,
} from '../config/controlMap.js';

// ══════════════════════════════════════════════════════════════════════════════
//  МАСТЕР КАЛИБРОВКИ СТИКОВ
// ══════════════════════════════════════════════════════════════════════════════
//  Определяет раскладку осей автоматически: просит отклонить конкретный стик
//  в конкретную сторону, ловит ось с максимальным отклонением и запоминает знак.
//  Так лечится перепутанный тангаж/крен/рысканье у DJI RC и любых пультов.
// ══════════════════════════════════════════════════════════════════════════════

function getPad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const p of pads) if (p && p.connected) return p;
    return null;
}

const AXIS_COLORS = ['#00e664', '#38b6ff', '#ff7cc8', '#ffd166', '#b392f0', '#ff8844', '#7ef9ff', '#ffffff'];

function AxisBar({ index, value }) {
    const w = Math.min(50, Math.abs(value) * 50);
    const color = AXIS_COLORS[index % AXIS_COLORS.length];
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span style={{ fontFamily: T.mono, fontSize: 12, color: 'rgba(255,255,255,0.5)', width: 58 }}>
                ОСЬ {index}
            </span>
            <div style={{
                position: 'relative', flex: 1, height: 12, borderRadius: 6,
                background: 'rgba(255,255,255,0.07)',
            }}>
                <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.18)' }} />
                <div style={{
                    position: 'absolute', top: 0, bottom: 0,
                    left: value >= 0 ? '50%' : `${50 - w}%`,
                    width: `${w}%`, borderRadius: 6,
                    background: color, opacity: 0.85,
                    transition: 'left 0.08s linear, width 0.08s linear',
                }} />
            </div>
            <span style={{
                fontFamily: T.mono, fontSize: 12, width: 46, textAlign: 'right',
                color: Math.abs(value) > 0.5 ? color : 'rgba(255,255,255,0.55)',
                fontWeight: Math.abs(value) > 0.5 ? 700 : 400,
            }}>{value.toFixed(2)}</span>
        </div>
    );
}

export function StickCalibration({ currentMap, onSave, onClose }) {
    const [padName, setPadName] = useState('');
    const [axes, setAxes] = useState([0, 0, 0, 0, 0, 0, 0, 0]);
    const [buttons, setButtons] = useState([]);
    const [step, setStep] = useState(0);
    const [map, setMap] = useState({});
    const [phaseText, setPhaseText] = useState('Отпустите стики в центр');

    const stepRef = useRef(0);
    const phaseRef = useRef('idle');      // 'idle' — ждём возврата в центр, 'wait' — ждём отклонения
    const mapRef = useRef({});

    useEffect(() => {
        const id = setInterval(() => {
            const p = getPad();
            if (!p) {
                setPadName('');
                return;
            }
            setPadName(p.id || 'Геймпад');

            const a = Array.from(p.axes || []).slice(0, 8).map(v => Math.round(v * 100) / 100);
            while (a.length < 8) a.push(0);
            setAxes(a);
            setButtons(Array.from(p.buttons || []).slice(0, 8).map(b => !!b.pressed));

            const s = stepRef.current;
            if (s >= CALIBRATION_STEPS.length) return;

            const maxAbs = Math.max(...a.map(Math.abs));

            if (phaseRef.current === 'idle') {
                if (maxAbs < 0.25) {
                    phaseRef.current = 'wait';
                    setPhaseText('Отклоните стик до упора');
                }
                return;
            }

            if (maxAbs > 0.6) {
                let idx = 0, best = -1;
                a.forEach((v, i) => { if (Math.abs(v) > best) { best = Math.abs(v); idx = i; } });
                const role = CALIBRATION_STEPS[s].role;
                const sign = a[idx] > 0 ? 1 : -1;
                mapRef.current[role] = role === 'throttle'
                    ? { axis: idx, sign, absolute: true }
                    : { axis: idx, sign };

                setMap({ ...mapRef.current });
                stepRef.current = s + 1;
                setStep(s + 1);
                phaseRef.current = 'idle';
                setPhaseText(s + 1 < CALIBRATION_STEPS.length
                    ? 'Отпустите стик в центр'
                    : 'Все стики определены');
            }
        }, 60);
        return () => clearInterval(id);
    }, []);

    const restart = () => {
        mapRef.current = {};
        stepRef.current = 0;
        phaseRef.current = 'idle';
        setMap({});
        setStep(0);
        setPhaseText('Отпустите стики в центр');
    };

    const done = step >= CALIBRATION_STEPS.length;
    const valid = isValidAxisMap(map);
    const axesUsed = Object.values(map).map(e => e.axis);
    const hasDuplicate = new Set(axesUsed).size !== axesUsed.length;
    const currentStep = done ? null : CALIBRATION_STEPS[step];
    const presetId = matchPreset(map);

    return (
        <Modal onClose={onClose} maxWidth={820}>
            <ModalHeader title="Калибровка стиков" subtitle="Подключённый пульт" onClose={onClose} />

            <div style={{ padding: 'clamp(18px, 2.4vh, 28px) clamp(20px, 2vw, 36px)' }}>
                {!padName ? (
                    <div style={{
                        textAlign: 'center', padding: '34px 20px',
                        fontFamily: T.mono, fontSize: 15, color: T.amber, lineHeight: 1.7,
                    }}>
                        Геймпад или пульт не найден.<br />
                        <span style={{ fontSize: 13, color: T.muted }}>
                            Нажмите любую кнопку на пульте, чтобы браузер его увидел.
                        </span>
                    </div>
                ) : (
                    <>
                        <div style={{
                            fontFamily: T.mono, fontSize: 12, color: 'rgba(255,255,255,0.45)',
                            letterSpacing: 1.4, marginBottom: 16, whiteSpace: 'nowrap',
                            overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>
                            {padName}
                        </div>

                        {/* ── Инструкция по шагу ── */}
                        <div style={{
                            padding: 'clamp(14px, 2vh, 20px) clamp(16px, 1.6vw, 24px)', borderRadius: 14,
                            border: `1px solid ${done ? 'rgba(0,230,100,0.4)' : 'rgba(255,209,102,0.4)'}`,
                            background: done ? 'rgba(0,230,100,0.08)' : 'rgba(255,209,102,0.07)',
                            marginBottom: 18,
                        }}>
                            {done ? (
                                <>
                                    <div style={{ fontFamily: T.mono, fontSize: 16, color: T.accent, fontWeight: 700, marginBottom: 8 }}>
                                        РАСКЛАДКА ОПРЕДЕЛЕНА
                                    </div>
                                    <div style={{ fontFamily: T.sans, fontSize: 14, color: T.muted, lineHeight: 1.5 }}>
                                        Газ — ось {map.throttle?.axis}, рысканье — {map.yaw?.axis},
                                        тангаж — {map.pitch?.axis}, крен — {map.roll?.axis}.
                                        {hasDuplicate && (
                                            <span style={{ color: T.red }}> Оси повторяются — пройдите калибровку заново.</span>
                                        )}
                                        {!hasDuplicate && presetId === 'custom' && ' Это ваша раскладка, она сохранится в настройках.'}
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div style={{
                                        fontFamily: T.mono, fontSize: 11, color: T.amber,
                                        letterSpacing: 2, marginBottom: 8,
                                    }}>
                                        ШАГ {step + 1} ИЗ {CALIBRATION_STEPS.length} · {AXIS_ROLE_LABELS[currentStep.role]}
                                    </div>
                                    <div style={{ fontFamily: T.sans, fontSize: 16, color: '#fff', lineHeight: 1.45, fontWeight: 600 }}>
                                        {currentStep.text}
                                    </div>
                                    <div style={{ fontFamily: T.sans, fontSize: 13, color: T.muted, marginTop: 6 }}>
                                        {currentStep.hint} · {phaseText}
                                    </div>
                                </>
                            )}
                        </div>

                        {/* ── Живой монитор осей ── */}
                        <div style={{
                            padding: 'clamp(12px, 1.6vh, 18px) clamp(14px, 1.4vw, 22px)', borderRadius: 14,
                            background: 'rgba(6,10,16,0.6)', border: `1px solid ${T.border}`, marginBottom: 16,
                        }}>
                            <div style={{
                                fontFamily: T.mono, fontSize: 10.5, color: T.muted,
                                letterSpacing: 2, marginBottom: 10,
                            }}>ЖИВЫЕ ЗНАЧЕНИЯ ОСЕЙ</div>
                            {axes.map((v, i) => <AxisBar key={i} index={i} value={v} />)}
                            <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                                {buttons.map((pressed, i) => (
                                    <span key={i} style={{
                                        fontFamily: T.mono, fontSize: 10.5,
                                        padding: '3px 8px', borderRadius: 5,
                                        border: `1px solid ${pressed ? T.accent : 'rgba(255,255,255,0.12)'}`,
                                        background: pressed ? 'rgba(0,230,100,0.16)' : 'transparent',
                                        color: pressed ? T.accent : 'rgba(255,255,255,0.35)',
                                    }}>{i}</span>
                                ))}
                            </div>
                        </div>

                        {/* ── Прогресс по шагам ── */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
                            {CALIBRATION_STEPS.map((st, i) => {
                                const doneStep = !!map[st.role];
                                return (
                                    <span key={st.role} style={{
                                        fontFamily: T.mono, fontSize: 11.5, padding: '5px 11px', borderRadius: 6,
                                        border: `1px solid ${doneStep ? T.accent + '88' : i === step ? T.amber + '88' : 'rgba(255,255,255,0.12)'}`,
                                        background: doneStep ? 'rgba(0,230,100,0.12)' : 'transparent',
                                        color: doneStep ? T.accent : i === step ? T.amber : 'rgba(255,255,255,0.35)',
                                    }}>
                                        {doneStep ? '✓ ' : ''}{AXIS_ROLE_LABELS[st.role]}
                                        {map[st.role] ? ` · ${map[st.role].axis}` : ''}
                                    </span>
                                );
                            })}
                        </div>

                        {/* ── Кнопки ── */}
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <button
                                onClick={() => { if (valid && !hasDuplicate) onSave(map); }}
                                disabled={!valid || hasDuplicate}
                                style={{
                                    flex: 1, minWidth: 180, padding: '15px 22px', borderRadius: 12,
                                    border: 'none', cursor: valid && !hasDuplicate ? 'pointer' : 'not-allowed',
                                    background: valid && !hasDuplicate
                                        ? `linear-gradient(135deg, ${T.accent}, #00b356)`
                                        : 'rgba(255,255,255,0.08)',
                                    color: valid && !hasDuplicate ? '#04140a' : 'rgba(255,255,255,0.35)',
                                    fontFamily: T.mono, fontSize: 14, fontWeight: 700, letterSpacing: 2,
                                }}
                            >СОХРАНИТЬ</button>
                            <button
                                onClick={restart}
                                style={{
                                    padding: '15px 22px', borderRadius: 12,
                                    border: `1px solid ${T.border}`, cursor: 'pointer',
                                    background: 'rgba(255,255,255,0.05)',
                                    color: T.text, fontFamily: T.mono, fontSize: 14, letterSpacing: 1.5,
                                }}
                            >ЗАНОВО</button>
                            {currentMap && (
                                <button
                                    onClick={() => onSave(currentMap)}
                                    style={{
                                        padding: '15px 22px', borderRadius: 12,
                                        border: `1px solid ${T.border}`, cursor: 'pointer',
                                        background: 'transparent',
                                        color: T.muted, fontFamily: T.mono, fontSize: 14, letterSpacing: 1.5,
                                    }}
                                >ОСТАВИТЬ КАК БЫЛО</button>
                            )}
                        </div>

                        <div style={{
                            marginTop: 14, fontFamily: T.sans, fontSize: 12.5,
                            color: 'rgba(255,255,255,0.35)', lineHeight: 1.5,
                        }}>
                            Пресеты: {Object.values(AXIS_PRESETS).filter(p => p.map).map(p => p.label).join(' · ')}.
                            Если пульт определяется как «standard gamepad», но стики ведут себя странно —
                            калибровка решит это за одну минуту.
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
}
