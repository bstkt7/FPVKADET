import React, { useEffect, useMemo, useRef, useState } from 'react';
import { initDuoEngine } from '../duo/duoEngine.js';
import { DUO_PLAYER_COLORS } from '../duo/duoInput.js';
import { DUO_LAYOUTS, formatDuoTime } from '../duo/duoLayout.js';
import {
    DUO_TRACKS, DUO_TRACK_ORDER, DUO_DEFAULT_TRACK,
    DUO_DIFFICULTIES, DUO_DIFFICULTY_ORDER,
} from '../duo/duoCourse.js';

// ══════════════════════════════════════════════════════════════════════════════
//  Режим «Дуэль двух пилотов»: экранная оболочка вокруг duoEngine.
//  Вся 3D-сцена, HUD и геймпады — в src/duo/*; здесь только:
//    • стартовый экран с проверкой двух DualShock;
//    • верхняя панель (расположение видов / выход в меню);
//    • окно результата и кнопка «Ещё раз».
// ══════════════════════════════════════════════════════════════════════════════

const MONO = '"JetBrains Mono", "Consolas", monospace';
const SANS = '"DM Sans", "Segoe UI", system-ui, sans-serif';
const CYAN = DUO_PLAYER_COLORS[0];
const AMBER = DUO_PLAYER_COLORS[1];
const GREEN = '#7dffae';
const TEXT = '#f4f9ff';
const MUTED = 'rgba(235,246,255,0.64)';
const DIM = 'rgba(235,246,255,0.38)';
const LINE = 'rgba(255,255,255,0.13)';
const CHOICE_KEY = 'fpv_duo_choice_v1';

function loadDuoChoice() {
    const fallback = { trackId: DUO_DEFAULT_TRACK, difficultyId: 'normal' };
    try {
        const raw = JSON.parse(localStorage.getItem(CHOICE_KEY) || 'null');
        return {
            trackId: raw && DUO_TRACKS[raw.trackId] ? raw.trackId : fallback.trackId,
            difficultyId: raw && DUO_DIFFICULTIES[raw.difficultyId] ? raw.difficultyId : fallback.difficultyId,
        };
    } catch (e) {
        return fallback;
    }
}

function saveDuoChoice(trackId, difficultyId) {
    try {
        localStorage.setItem(CHOICE_KEY, JSON.stringify({ trackId, difficultyId }));
    } catch (e) { /* localStorage может быть недоступен */ }
}

const STYLES = `
  .duo-root {
    position: fixed; inset: 0; z-index: 90; overflow: hidden;
    background: #02070d; color: ${TEXT};
    font-family: ${SANS};
    -webkit-user-select: none; user-select: none;
  }
  .duo-root canvas { display: block; }
  .duo-topbar {
    position: absolute; top: 0; left: 0; right: 0; height: 52px;
    z-index: 50; pointer-events: none;
    display: flex; align-items: center; justify-content: center;
    padding: 0 16px;
    background: linear-gradient(180deg, rgba(2,7,13,0.74), rgba(2,7,13,0));
  }
  .duo-brand {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 7px 16px; border-radius: 5px;
    background: rgba(3,10,18,0.80); border: 1px solid rgba(255,255,255,0.14);
    font-family: ${MONO}; font-size: 11px; font-weight: 700; letter-spacing: 2px;
    color: ${TEXT}; white-space: nowrap;
  }
  .duo-brand i {
    width: 7px; height: 7px; border-radius: 50%;
    background: linear-gradient(90deg, ${CYAN} 50%, ${AMBER} 50%);
    box-shadow: 0 0 10px rgba(255,255,255,0.45);
  }
  .duo-top-actions {
    position: absolute; top: 10px; right: 16px;
    display: flex; align-items: center; gap: 8px; pointer-events: auto;
  }
  .duo-top-btn {
    min-height: 34px; padding: 0 12px; border-radius: 5px; cursor: pointer;
    border: 1px solid rgba(255,255,255,0.16); background: rgba(4,12,21,0.82);
    color: ${MUTED}; font-family: ${MONO}; font-size: 9.5px; font-weight: 600;
    letter-spacing: 1.1px; white-space: nowrap; transition: all .14s ease;
  }
  .duo-top-btn:hover { color: #fff; border-color: rgba(255,255,255,0.4); background: rgba(12,24,38,0.94); }
  .duo-top-btn.danger:hover { color: #ffd6da; border-color: rgba(255,100,115,0.65); }
  .duo-layer {
    position: absolute; inset: 0; z-index: 40;
    display: flex; align-items: center; justify-content: center;
    padding: 66px 18px 24px; overflow-y: auto;
    background: radial-gradient(ellipse at 50% 45%, rgba(4,12,22,0.72), rgba(1,5,10,0.92));
  }
  .duo-stage {
    width: min(900px, 100%); margin: auto; padding: 24px 28px 22px;
    border-radius: 10px; border: 1px solid rgba(255,255,255,0.15);
    background: linear-gradient(160deg, rgba(10,22,36,0.94), rgba(4,10,18,0.96));
    box-shadow: 0 28px 90px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06);
    position: relative;
  }
  .duo-stage::before {
    content: ''; position: absolute; left: 28px; top: -1px; width: 120px; height: 3px;
    background: linear-gradient(90deg, ${CYAN}, ${AMBER});
  }
  .duo-kicker {
    font-family: ${MONO}; font-size: 9.5px; font-weight: 600; letter-spacing: 2.6px;
    color: ${CYAN}; margin-bottom: 10px;
  }
  .duo-title {
    margin: 0; font-family: ${MONO}; font-weight: 700; line-height: 1.08;
    font-size: clamp(25px, 3.4vw, 42px); letter-spacing: 1.5px; color: #fff;
  }
  .duo-sub {
    margin: 11px 0 0; max-width: 720px; font-size: 13px; line-height: 1.55;
    color: ${MUTED};
  }
  .duo-facts { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 15px; }
  .duo-fact {
    padding: 6px 10px; border: 1px solid rgba(255,255,255,0.12); border-radius: 3px;
    background: rgba(255,255,255,0.035); font-family: ${MONO}; font-size: 9.5px;
    font-weight: 600; letter-spacing: 1.1px; color: ${MUTED};
  }
  .duo-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; }
  .duo-card {
    --c: ${CYAN};
    display: flex; align-items: center; gap: 15px; min-width: 0;
    padding: 16px 17px; border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--c) 42%, transparent);
    background: linear-gradient(135deg, color-mix(in srgb, var(--c) 10%, transparent), rgba(4,12,22,0.6));
  }
  .duo-card.p2 { --c: ${AMBER}; }
  .duo-card-avatar {
    flex: 0 0 auto; width: 48px; height: 48px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-family: ${MONO}; font-weight: 700; font-size: 15px; color: #06131d;
    background: var(--c); box-shadow: 0 0 26px color-mix(in srgb, var(--c) 35%, transparent);
  }
  .duo-card-info { flex: 1; min-width: 0; }
  .duo-card-name {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-family: ${MONO}; font-size: 11px; font-weight: 700; letter-spacing: 1.6px; color: var(--c);
  }
  .duo-card-pad {
    margin-top: 5px; font-family: ${MONO}; font-size: clamp(13px, 1.45vw, 18px);
    font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .duo-card-hint { margin-top: 4px; font-size: 11.5px; line-height: 1.4; color: ${MUTED}; }
  .duo-status { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-size: 9px; letter-spacing: 1.1px; }
  .duo-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
  .duo-dot.ok { background: ${GREEN}; box-shadow: 0 0 9px ${GREEN}; }
  .duo-dot.wait { background: #ffb44a; box-shadow: 0 0 9px #ffb44a; animation: duo-pulse 1.2s ease-in-out infinite; }
  @keyframes duo-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .3; } }
  .duo-help {
    display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin-top: 12px;
  }
  .duo-help-item {
    padding: 9px 10px; border: 1px solid rgba(255,255,255,0.09); border-radius: 6px;
    background: rgba(255,255,255,0.028);
  }
  .duo-help-key {
    font-family: ${MONO}; font-size: 9px; font-weight: 600; letter-spacing: 0.65px; color: ${TEXT};
    margin-bottom: 4px; white-space: nowrap;
  }
  .duo-help-text { font-size: 11px; line-height: 1.36; color: ${MUTED}; }
  .duo-choice-panel {
    margin-top: 12px; padding: 10px 12px 9px; border-radius: 7px;
    border: 1px solid rgba(255,255,255,0.10); background: rgba(255,255,255,0.028);
  }
  .duo-select-row {
    display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-bottom: 8px;
  }
  .duo-select-label {
    min-width: 92px; font-family: ${MONO}; font-size: 9.5px; font-weight: 600;
    letter-spacing: 1.2px; color: ${DIM};
  }
  .duo-select-row .duo-chip { font-size: 10px; }
  .duo-choice-info {
    margin-top: 2px; font-size: 11.5px; line-height: 1.5; color: ${MUTED};
  }
  .duo-choice-info b {
    font-family: ${MONO}; font-size: 10px; font-weight: 600; letter-spacing: 0.9px; color: ${TEXT};
  }
  .duo-choice-info span { color: ${DIM}; }
  .duo-layout-row {
    display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 11px;
    font-family: ${MONO}; font-size: 9.5px; letter-spacing: 1.2px; color: ${DIM};
  }
  .duo-chip {
    min-height: 32px; padding: 0 12px; border-radius: 4px; cursor: pointer;
    border: 1px solid ${LINE}; background: rgba(255,255,255,0.03); color: ${MUTED};
    font-family: ${MONO}; font-size: 9.5px; font-weight: 600; letter-spacing: 1px;
    transition: all .14s ease;
  }
  .duo-chip:hover { border-color: rgba(255,255,255,0.35); color: #fff; }
  .duo-chip.active {
    border-color: ${CYAN}; color: ${TEXT}; background: rgba(45,226,255,0.10);
    box-shadow: inset 0 0 20px rgba(45,226,255,0.07);
  }
  .duo-start-btn {
    width: 100%; min-height: 60px; margin-top: 13px; border-radius: 7px; cursor: pointer;
    border: 1px solid ${CYAN};
    background: linear-gradient(90deg, rgba(45,226,255,0.19), rgba(255,180,74,0.19));
    color: #fff; font-family: ${MONO}; font-size: clamp(13px, 1.5vw, 17px);
    font-weight: 700; letter-spacing: 1.8px;
    box-shadow: inset 0 0 34px rgba(255,255,255,0.035), 0 12px 34px rgba(0,0,0,0.28);
    transition: all .16s ease;
  }
  .duo-start-btn:hover:not(:disabled) {
    background: linear-gradient(90deg, rgba(45,226,255,0.3), rgba(255,180,74,0.3));
    transform: translateY(-1px);
  }
  .duo-start-btn:disabled {
    cursor: not-allowed; border-color: rgba(255,255,255,0.15); color: ${DIM};
    background: rgba(255,255,255,0.035); box-shadow: none; letter-spacing: 1.1px;
  }
  .duo-start-note {
    margin-top: 8px; text-align: center; font-family: ${MONO}; font-size: 9.5px;
    letter-spacing: 1px; color: ${DIM}; line-height: 1.6;
  }
  .duo-start-note b { color: ${MUTED}; font-weight: 600; }
  .duo-result {
    width: min(690px, 100%); padding: 26px 26px 24px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,0.17);
    background: linear-gradient(160deg, rgba(10,22,36,0.97), rgba(4,10,18,0.98));
    box-shadow: 0 30px 100px rgba(0,0,0,0.62);
    position: relative; overflow: hidden;
  }
  .duo-result::before {
    content: ''; position: absolute; inset: 0 0 auto 0; height: 4px;
    background: linear-gradient(90deg, ${CYAN}, #ffffff, ${AMBER});
  }
  .duo-result-kicker {
    font-family: ${MONO}; font-size: 10px; font-weight: 600; letter-spacing: 2.6px;
    color: ${DIM}; margin-bottom: 9px;
  }
  .duo-result-title {
    margin: 0; font-family: ${MONO}; font-size: clamp(25px, 3.5vw, 40px);
    line-height: 1.1; font-weight: 700; letter-spacing: 1.3px;
  }
  .duo-result-delta {
    margin-top: 8px; font-family: ${MONO}; font-size: 11px; letter-spacing: 1.2px; color: ${MUTED};
  }
  .duo-result-rows { display: grid; gap: 9px; margin-top: 19px; }
  .duo-result-row {
    --c: ${CYAN};
    display: flex; align-items: center; gap: 12px; padding: 13px 15px; border-radius: 7px;
    border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
    background: rgba(255,255,255,0.03);
  }
  .duo-result-row.p2 { --c: ${AMBER}; }
  .duo-result-row.win {
    border-color: color-mix(in srgb, var(--c) 68%, transparent);
    background: color-mix(in srgb, var(--c) 10%, transparent);
  }
  .duo-result-pos {
    flex: 0 0 auto; width: 30px; height: 30px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: var(--c); color: #06131d; font-family: ${MONO}; font-weight: 700; font-size: 12px;
  }
  .duo-result-who { flex: 1; min-width: 0; }
  .duo-result-name { font-family: ${MONO}; font-size: 11px; font-weight: 700; letter-spacing: 1.3px; color: var(--c); }
  .duo-result-progress { margin-top: 3px; font-size: 11.5px; color: ${MUTED}; }
  .duo-result-time {
    font-family: ${MONO}; font-size: clamp(17px, 2.2vw, 24px); font-weight: 700; white-space: nowrap;
    color: #fff;
  }
  .duo-result-time.dnf { font-size: 12px; color: ${MUTED}; letter-spacing: 1px; }
  .duo-result-actions { display: grid; grid-template-columns: 1.25fr 1fr 0.8fr; gap: 9px; margin-top: 19px; }
  .duo-result-btn {
    min-height: 52px; border-radius: 6px; cursor: pointer;
    padding: 0 10px;
    font-family: ${MONO}; font-size: 12px; font-weight: 700; letter-spacing: 1.4px;
    transition: all .14s ease;
  }
  .duo-result-btn.primary {
    border: 1px solid ${CYAN}; background: rgba(45,226,255,0.14); color: #fff;
  }
  .duo-result-btn.primary:hover { background: rgba(45,226,255,0.25); }
  .duo-result-btn.secondary {
    border: 1px solid ${LINE}; background: rgba(255,255,255,0.035); color: ${MUTED};
  }
  .duo-result-btn.secondary:hover { color: #fff; border-color: rgba(255,255,255,0.32); }
  .duo-error { width: min(560px, 100%); padding: 26px; border-radius: 9px; border: 1px solid rgba(255,100,115,0.5); background: rgba(10,18,28,0.97); }
  .duo-error h2 { margin: 0 0 10px; font-family: ${MONO}; font-size: 18px; letter-spacing: 1px; }
  .duo-error p { margin: 0 0 18px; font-size: 13px; line-height: 1.55; color: ${MUTED}; }
  .duo-error button {
    min-height: 44px; padding: 0 18px; border-radius: 5px; cursor: pointer;
    border: 1px solid ${LINE}; background: rgba(255,255,255,0.06); color: #fff;
    font-family: ${MONO}; font-size: 11px; font-weight: 600; letter-spacing: 1.2px;
  }
  .duo-loading {
    position: absolute; inset: 0; z-index: 25; display: flex; align-items: center; justify-content: center;
    font-family: ${MONO}; font-size: 12px; letter-spacing: 2px; color: ${MUTED};
    background: #02070d; pointer-events: none;
  }
  @media (max-width: 760px) {
    .duo-brand { display: none; }
    .duo-topbar { justify-content: flex-end; }
    .duo-stage { padding: 20px 16px 18px; }
    .duo-cards { grid-template-columns: 1fr; }
    .duo-help { grid-template-columns: 1fr; }
    .duo-result { padding: 21px 17px 18px; }
    .duo-result-actions { grid-template-columns: 1fr; }
  }
  @media (max-width: 1020px) {
    .duo-brand { display: none; }
    .duo-help { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-height: 700px) {
    .duo-layer { padding-top: 58px; align-items: flex-start; }
    .duo-stage { padding-top: 20px; padding-bottom: 18px; }
    .duo-facts { display: none; }
    .duo-cards { margin-top: 13px; }
    .duo-help { margin-top: 10px; }
    .duo-start-btn { min-height: 54px; margin-top: 12px; }
  }
`;

function LayoutChips({ layout, onChange }) {
    return (
        <div className="duo-layout-row">
            <span>РАСПОЛОЖЕНИЕ ВИДОВ:</span>
            {Object.values(DUO_LAYOUTS).map(item => (
                <button
                    key={item.id}
                    type="button"
                    className={`duo-chip${layout === item.id ? ' active' : ''}`}
                    onClick={() => onChange(item.id)}
                    title={`${item.hint} (клавиша L)`}
                >
                    {item.label}
                </button>
            ))}
        </div>
    );
}

function PlayerCard({ index, player }) {
    const color = DUO_PLAYER_COLORS[index];
    const connected = Boolean(player?.connected);
    const displayName = connected
        ? (player?.displayName || (player?.isDualShock ? 'DualShock' : 'Геймпад'))
        : (index === 0 ? 'DualShock 4 / DualSense' : 'Второй DualShock 4 / DualSense');
    return (
        <div className={`duo-card${index === 1 ? ' p2' : ''}`} style={{ '--c': color }}>
            <div className="duo-card-avatar">P{index + 1}</div>
            <div className="duo-card-info">
                <div className="duo-card-name">
                    <span>ИГРОК {index + 1}</span>
                    <span className="duo-status">
                        <i className={`duo-dot ${connected ? 'ok' : 'wait'}`} />
                        {connected ? 'ГОТОВ' : 'ЖДЁМ'}
                    </span>
                </div>
                <div className="duo-card-pad" title={connected ? player?.displayName : undefined}>
                    {displayName}
                </div>
                <div className="duo-card-hint">
                    {connected
                        ? `Слот P${index + 1}${player?.padIndex !== null && player?.padIndex !== undefined ? ` · геймпад #${player.padIndex + 1}` : ''} — можно стартовать`
                        : 'Подключите по USB или Bluetooth и нажмите любую кнопку'}
                </div>
            </div>
        </div>
    );
}

export function DuoRace({ onExit }) {
    const rootRef = useRef(null);
    const canvasRef = useRef(null);
    const hudRef = useRef(null);
    const engineRef = useRef(null);
    const [snapshot, setSnapshot] = useState(null);
    const [layout, setLayout] = useState('columns');
    const [trackId, setTrackId] = useState(() => loadDuoChoice().trackId);
    const [difficultyId, setDifficultyId] = useState(() => loadDuoChoice().difficultyId);
    // При смене трассы/сложности сцена пересоздаётся. WebGL-контекст нельзя
    // повторно получить на том же canvas, поэтому новому движку даём новый
    // элемент canvas (React пересоздаёт его по key до запуска эффекта).
    const [engineKey, setEngineKey] = useState(0);
    const [error, setError] = useState(null);
    const [showStage, setShowStage] = useState(true);
    const snapshotRef = useRef(null);
    const layoutRef = useRef(layout);

    useEffect(() => {
        snapshotRef.current = snapshot;
    }, [snapshot]);

    // ── Движок пересоздаётся при смене трассы/сложности (только до старта) ────
    // Трасса — это отдельная 3D-арена со своими коллайдерами, поэтому выбор
    // новой трассы перезапускает сцену. Сложность передаётся в движок.
    useEffect(() => {
        let alive = true;
        let engine = null;
        setError(null);
        setSnapshot(null);
        try {
            engine = initDuoEngine({
                canvas: canvasRef.current,
                hudCanvas: hudRef.current,
                config: {
                    quality: 'medium',
                    layout: layoutRef.current,
                    trackId,
                    difficultyId,
                    debug: new URLSearchParams(window.location.search).has('duoDebug'),
                },
                onState: next => { if (alive) setSnapshot(next); },
            });
            engineRef.current = engine;
            const debugApi = engine.getDebugApi?.();
            if (debugApi) {
                window.__duoRaceDebug = { engine, ...debugApi };
            }
        } catch (err) {
            console.error('[duel] init error', err);
            if (alive) setError(err?.message || 'Не удалось запустить 3D-сцену');
        }

        return () => {
            alive = false;
            if (window.__duoRaceDebug && window.__duoRaceDebug.engine === engine) {
                delete window.__duoRaceDebug;
            }
            if (engineRef.current === engine) engineRef.current = null;
            if (engine) engine.dispose();
        };
    }, [trackId, difficultyId, engineKey]);

    // ── Смена расположения видов на лету ───────────────────────────────────────
    useEffect(() => {
        layoutRef.current = layout;
        engineRef.current?.setLayout(layout);
    }, [layout, trackId, difficultyId]);

    // Выбор трассы и сложности запоминается между запусками режима.
    useEffect(() => {
        saveDuoChoice(trackId, difficultyId);
    }, [trackId, difficultyId]);

    // ── Клавиатура: L — раскладка, Enter/Space — старт, R — заново ────────────
    useEffect(() => {
        const onKeyDown = e => {
            if (e.repeat) return;
            if (e.code === 'KeyL') {
                e.preventDefault();
                setLayout(v => (v === 'columns' ? 'rows' : 'columns'));
                return;
            }
            const snap = snapshotRef.current;
            const phase = snap?.phase;
            const ready = Boolean(snap?.players?.[0]?.connected && snap?.players?.[1]?.connected);
            if (!ready) return;
            if (e.code === 'KeyR' && phase === 'racing') {
                e.preventDefault();
                engineRef.current?.startCountdown();
                return;
            }
            if (e.code === 'Enter' || e.code === 'Space') {
                const tag = e.target?.tagName;
                if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
                if (phase === 'waiting' || phase === 'finished') {
                    e.preventDefault();
                    engineRef.current?.startCountdown();
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const ready = Boolean(snapshot?.players?.[0]?.connected && snapshot?.players?.[1]?.connected);
    const phase = snapshot?.phase || 'waiting';

    // После автоматического старта по ✕ на геймпаде стартовая карточка убирается.
    // Если отсчёт отменился (отключился геймпад), ожидание и стартовая карточка
    // должны вернуться снова.
    useEffect(() => {
        setShowStage(phase === 'waiting');
    }, [phase]);

    const startRace = () => {
        const started = engineRef.current?.startCountdown();
        if (started) setShowStage(false);
    };

    const toggleLayout = () => setLayout(v => (v === 'columns' ? 'rows' : 'columns'));
    const chooseTrack = id => {
        if (id === trackId) return;
        setTrackId(id);
        setEngineKey(k => k + 1);
    };
    const chooseDifficulty = id => {
        if (id === difficultyId) return;
        setDifficultyId(id);
        setEngineKey(k => k + 1);
    };
    const currentLayout = DUO_LAYOUTS[layout] || DUO_LAYOUTS.columns;
    const trackInfo = DUO_TRACKS[trackId] || DUO_TRACKS[DUO_DEFAULT_TRACK];
    const difficultyInfo = DUO_DIFFICULTIES[difficultyId] || DUO_DIFFICULTIES.normal;
    const summary = trackInfo.summary;

    /** Вернуться со страницы результата к выбору трассы/сложности. */
    const changeSetup = () => {
        engineRef.current?.returnToWaiting();
        setShowStage(true);
    };

    const result = useMemo(() => {
        if (!snapshot || snapshot.phase !== 'finished') return null;
        const players = snapshot.players || [];
        const winnerIndex = snapshot.winner;
        const winnerPlayer = winnerIndex !== null && winnerIndex !== undefined ? players[winnerIndex] : null;
        const bothFinished = players.length === 2 && players.every(p => p.finished);
        let deltaMs = null;
        if (bothFinished) {
            deltaMs = Math.abs((players[0].finishTimeMs ?? 0) - (players[1].finishTimeMs ?? 0));
        }
        return { players, winnerIndex, winnerPlayer, bothFinished, deltaMs };
    }, [snapshot]);

    const showStageOverlay = phase === 'waiting' && showStage && !error;
    const showResult = phase === 'finished' && !error;

    return (
        <div ref={rootRef} className="duo-root" data-nav-skip="1" data-duo-mode="1">
            <style>{STYLES}</style>

            <canvas
                key={`duo-gl-${engineKey}`}
                ref={canvasRef}
                id="duo-gl"
                aria-label="Дуэль двух пилотов — два вида от третьего лица"
                style={{
                    position: 'absolute', inset: 0, width: '100vw', height: '100vh',
                    zIndex: 1, background: '#02070d', touchAction: 'none',
                }}
            />
            <canvas
                key={`duo-hud-${engineKey}`}
                ref={hudRef}
                id="duo-hud"
                style={{
                    position: 'absolute', inset: 0, width: '100vw', height: '100vh',
                    zIndex: 2, pointerEvents: 'none',
                }}
            />

            {!snapshot && !error && <div className="duo-loading">ЗАПУСК АРЕНЫ…</div>}

            <div className="duo-topbar" data-nav-skip="1">
                <div className="duo-brand" title={`${trackInfo.name} · сложность ${difficultyInfo.label}`}>
                    <i />ДУЭЛЬ · {trackInfo.shortName} · {difficultyInfo.shortLabel}
                </div>
                <div className="duo-top-actions">
                    <button
                        type="button"
                        className="duo-top-btn"
                        onClick={toggleLayout}
                        title={`${currentLayout.hint}. Клавиша L`}
                    >
                        ВИД: {currentLayout.label}
                    </button>
                    <button
                        type="button"
                        className="duo-top-btn danger"
                        onClick={onExit}
                        title="Вернуться в главное меню"
                    >
                        В МЕНЮ
                    </button>
                </div>
            </div>

            {showStageOverlay && (
                <div className="duo-layer" data-nav-skip="1">
                    <div className="duo-stage">
                        <div className="duo-kicker">// НОВЫЙ РЕЖИМ · ДЛЯ ДВОИХ</div>
                        <h1 className="duo-title">ДУЭЛЬ ДВУХ ПИЛОТОВ</h1>
                        <p className="duo-sub">
                            Два ребёнка, два DualShock и два вида от третьего лица. Управление простое
                            и отзывчивое, повреждений нет. Выбери трассу и сложность — кто первым
                            пролетит все ворота?
                        </p>
                        <div className="duo-facts">
                            <span className="duo-fact">{summary.checkpoints} ВОРОТ</span>
                            <span className="duo-fact">{summary.lengthRounded} М</span>
                            <span className="duo-fact">{summary.turns > 0 ? `${summary.turns} ПОВОРОТА` : 'ПРЯМАЯ ТРАССА'}</span>
                            <span className="duo-fact">{summary.rings} КОЛЕЦ</span>
                            <span className="duo-fact">ПРОСТОЕ УПРАВЛЕНИЕ</span>
                            <span className="duo-fact">БЕЗ ПОВРЕЖДЕНИЙ</span>
                        </div>

                        <div className="duo-cards">
                            <PlayerCard index={0} player={snapshot?.players?.[0]} />
                            <PlayerCard index={1} player={snapshot?.players?.[1]} />
                        </div>

                        <div className="duo-help">
                            <div className="duo-help-item">
                                <div className="duo-help-key">ЛЕВЫЙ СТИК</div>
                                <div className="duo-help-text">Вверх / вниз — вперёд и назад. Влево / вправо — вбок.</div>
                            </div>
                            <div className="duo-help-item">
                                <div className="duo-help-key">ПРАВЫЙ СТИК</div>
                                <div className="duo-help-text">Вверх / вниз — выше или ниже. В центре дрон сам держит высоту.</div>
                            </div>
                            <div className="duo-help-item">
                                <div className="duo-help-key">R1 · КУВЫРОК</div>
                                <div className="duo-help-text">Полный оборот дрона на 360° вокруг своей оси — можно крутить прямо в полёте.</div>
                            </div>
                            <div className="duo-help-item">
                                <div className="duo-help-key">L1 · СТОП И ВЫРОВНЯТЬ</div>
                                <div className="duo-help-text">Мгновенно остановить инерцию, выровнять дрон и зависнуть на месте.</div>
                            </div>
                            <div className="duo-help-item">
                                <div className="duo-help-key">OPTIONS / R3</div>
                                <div className="duo-help-text">Вернуть дрон к воротам. Он не ломается: урона нет, краша тоже.</div>
                            </div>
                        </div>

                        <div className="duo-choice-panel">
                            <div className="duo-select-row">
                                <span className="duo-select-label">ТРАССА</span>
                                {DUO_TRACK_ORDER.map(id => {
                                    const t = DUO_TRACKS[id];
                                    return (
                                        <button
                                            key={id}
                                            type="button"
                                            className={`duo-chip${trackId === id ? ' active' : ''}`}
                                            onClick={() => chooseTrack(id)}
                                            title={t.description}
                                        >
                                            {t.shortName} · {t.summary.lengthRounded} М
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="duo-select-row">
                                <span className="duo-select-label">СЛОЖНОСТЬ</span>
                                {DUO_DIFFICULTY_ORDER.map(id => {
                                    const d = DUO_DIFFICULTIES[id];
                                    return (
                                        <button
                                            key={id}
                                            type="button"
                                            className={`duo-chip${difficultyId === id ? ' active' : ''}`}
                                            onClick={() => chooseDifficulty(id)}
                                            title={d.hint}
                                        >
                                            {d.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="duo-choice-info">
                                <b>{trackInfo.name}</b> — {trackInfo.description}{' '}
                                <span>Сложность «{difficultyInfo.label}»: {difficultyInfo.hint.toLowerCase()}.</span>
                            </div>
                        </div>

                        <LayoutChips layout={layout} onChange={setLayout} />

                        <button
                            type="button"
                            className="duo-start-btn"
                            disabled={!ready}
                            onClick={startRace}
                        >
                            {ready
                                ? '▶  СТАРТ ЗАЕЗДА  ·  ИЛИ ✕ НА DUALSHOCK'
                                : `ПОДКЛЮЧИТЕ ДВА ГЕЙМПАДА  ·  ГОТОВО ${snapshot?.players?.filter(p => p.connected).length || 0} / 2`}
                        </button>
                        <div className="duo-start-note">
                            <b>Первый подключённый геймпад — Игрок 1, второй — Игрок 2.</b><br />
                            Кнопка ✕ / A на геймпаде запускает заезд. <b>L</b> — сменить расположение видов.
                        </div>
                    </div>
                </div>
            )}

            {showResult && result && (
                <div className="duo-layer" data-nav-skip="1">
                    <div className="duo-result">
                        <div className="duo-result-kicker">// ЗАЕЗД ЗАВЕРШЁН · {snapshot?.courseName || 'ДЛИННАЯ ТРАССА'}</div>
                        <h1
                            className="duo-result-title"
                            style={{
                                color: result.winnerPlayer
                                    ? DUO_PLAYER_COLORS[result.winnerPlayer.index]
                                    : '#fff',
                            }}
                        >
                            {result.winnerPlayer
                                ? `ПОБЕДА · ИГРОК ${result.winnerPlayer.index + 1}!`
                                : 'ЗАЕЗД ЗАВЕРШЁН'}
                        </h1>
                        <div className="duo-result-delta">
                            {result.bothFinished
                                ? `Оба пилота финишировали. Разрыв: ${formatDuoTime(result.deltaMs)}`
                                : 'Второй пилот не успел финишировать за отведённое время.'}
                        </div>
                        <div className="duo-result-rows">
                            {(result.players || []).map((p, i) => {
                                const isWinner = p.index === result.winnerIndex;
                                const passed = Math.min(p.nextCheckpointIndex, p.checkpointTotal);
                                return (
                                    <div
                                        key={p.index}
                                        className={`duo-result-row${i === 1 ? ' p2' : ''}${isWinner ? ' win' : ''}`}
                                        style={{ '--c': DUO_PLAYER_COLORS[p.index] }}
                                    >
                                        <div className="duo-result-pos">{p.rank || '—'}</div>
                                        <div className="duo-result-who">
                                            <div className="duo-result-name">
                                                ИГРОК {p.index + 1}{isWinner ? ' · ПОБЕДИТЕЛЬ' : ''}
                                            </div>
                                            <div className="duo-result-progress">
                                                {p.finished
                                                    ? `Финиш · ${passed} / ${p.checkpointTotal} ворот`
                                                    : `Не финишировал · ${passed} / ${p.checkpointTotal} ворот`}
                                                {' · '}{p.displayName || 'Геймпад'}
                                            </div>
                                        </div>
                                        {p.finished
                                            ? <div className="duo-result-time">{formatDuoTime(p.finishTimeMs)}</div>
                                            : <div className="duo-result-time dnf">НЕ ФИНИШ</div>}
                                    </div>
                                );
                            })}
                        </div>
                        <div className="duo-result-actions">
                            <button
                                type="button"
                                className="duo-result-btn primary"
                                disabled={!ready}
                                onClick={startRace}
                            >
                                {ready ? '↻ ЕЩЁ РАЗ' : 'НУЖНЫ ОБА ГЕЙМПАДА'}
                            </button>
                            <button type="button" className="duo-result-btn secondary" onClick={changeSetup}>
                                СМЕНИТЬ ТРАССУ
                            </button>
                            <button type="button" className="duo-result-btn secondary" onClick={onExit}>
                                В МЕНЮ
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {error && (
                <div className="duo-layer" data-nav-skip="1" style={{ background: 'rgba(2,7,13,0.94)', zIndex: 60 }}>
                    <div className="duo-error">
                        <h2>НЕ УДАЛОСЬ ЗАПУСТИТЬ ДУЭЛЬ</h2>
                        <p>{error}. Проверьте, что в браузере включён WebGL и аппаратное ускорение.</p>
                        <button type="button" onClick={onExit}>ВЕРНУТЬСЯ В МЕНЮ</button>
                    </div>
                </div>
            )}
        </div>
    );
}
