import React, { useEffect, useRef, useState, useCallback } from 'react';
// НОВОЕ: Импортируем updateEngineConfig
import { initEngine, updateEngineConfig } from './engine.js';
import { initGamepadVisualizer, gamepadState, setAxisMap } from './gamepad.js';
import { tryAudioInit } from './audio.js';
import { globalStyles } from './styles/global.js';
import { InstructionModal } from './components/modals/InstructionModal.jsx';
import { SettingsModal } from './components/modals/SettingsModal.jsx';
import { InGameButtons } from './components/GameOverlay.jsx';
import { StartScreen } from './components/StartScreen.jsx';
import { LeaderboardModal } from './components/modals/LeaderboardModal.jsx';
import { KidsAcademy } from './components/KidsAcademy.jsx';
import { DuoRace } from './components/DuoRace.jsx';
import { TouchControls } from './components/TouchControls.jsx';
import { StickCalibration } from './components/StickCalibration.jsx';
import { installUiNav } from './uiNav.js';
import { MAP_LABELS, PAYLOAD_LABELS } from './config/labels.js';
import { DRONE_CLASSES } from './physics.js';

// ── Дефолтные настройки ───────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
    playerName: 'СпидиГонщик',
    droneClass: 'freestyle_5',
    droneMode: 'angle',
    flightMode: 'medium',
    controllerType: 'gamepad',
    map: 'hangar',
    weather: 'clear',
    fov: 90,
    sensitivity: 5,
    groundFriction: 5,
    invertPitch: false,
    vignette: true,
    chromatic: true,
    glitch: true,
    arcadeMode: false,
    quality: 'medium',
    cameraMode: 'fpv',
    payload: 'bomb',          // 'bomb' (сброс) | 'contact' (контактный взрыватель) | 'none'
    axisMap: null,            // раскладка осей геймпада (пресет или калибровка)
    pid: null,
};

function loadSettings() {
    try {
        const saved = localStorage.getItem('fpv_settings');
        if (saved) {
            const parsed = JSON.parse(saved);
            // Старое обучение (карта 'tutorial') удалено — уводим такие настройки в ангар
            if (!MAP_LABELS[parsed.map]) {
                parsed.map = DEFAULT_SETTINGS.map;
            }
            // Режим вида: из UI выбираются только FPV и GOV, а в старых настройках
            // мог остаться 'third' (камера третьего лица в движке не обновляется)
            if (parsed.cameraMode !== 'fpv' && parsed.cameraMode !== 'gov') {
                parsed.cameraMode = DEFAULT_SETTINGS.cameraMode;
            }
            // Тип снаряда: если значение неизвестное — берём сброс
            if (!PAYLOAD_LABELS[parsed.payload]) {
                parsed.payload = DEFAULT_SETTINGS.payload;
            }
            return { ...DEFAULT_SETTINGS, ...parsed };
        }
    } catch (e) { /* ignore */ }
    return { ...DEFAULT_SETTINGS };
}

function saveSettings(s) {
    try { localStorage.setItem('fpv_settings', JSON.stringify(s)); } catch (e) { /* ignore */ }
}

/** Телефон/планшет: узкий экран или сенсорный ввод без мыши */
function detectMobile() {
    if (typeof window === 'undefined') return false;
    const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    return window.innerWidth <= 860 || (touch && window.innerWidth <= 1100);
}

export default function App() {
    const [settings, setSettings] = useState(loadSettings);
    // Какой режим запущен: null — главное меню, 'solo' — обычный полёт,
    // 'duo' — «Дуэль двух пилотов» (вертикальный сплитскрин, два DualShock).
    const [gameMode, setGameMode] = useState(null);
    const started = gameMode !== null;
    const [academy, setAcademy] = useState(false);      // детский режим обучения («Академия FPV»)
    const [showInstr, setShowInstr] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showLb, setShowLb] = useState(false);
    const [gpLabel, setGpLabel] = useState('НЕТ');
    const [gpConnected, setGpConnected] = useState(false);
    const [showCalib, setShowCalib] = useState(false);
    // Мобильный режим: узкий экран или сенсорный ввод
    const [isMobile, setIsMobile] = useState(() => detectMobile());

    const threeRef = useRef(null);      // контейнер, в который кладём свежий canvas
    const hudRef = useRef(null);
    const hudStaticRef = useRef(null);
    const gpCanvasRef = useRef(null);
    const gpInfoRef = useRef(null);
    const audioRef = useRef(null);
    const disposeRef = useRef(null);

    // ── НОВОЕ: Изменение настройки "На лету" ──────────────────────────────────
    const changeSetting = useCallback((key, val) => {
        setSettings(prev => {
            const next = { ...prev, [key]: val };
            saveSettings(next);

            // Отправляем новые настройки прямиком в запущенный 3D-движок!
            updateEngineConfig(next);

            return next;
        });
    }, []);

    // ── Навигация по интерфейсу геймпадом (крестовина + A/B) ────────────────
    useEffect(() => installUiNav(), []);

    // ── Раскладка осей: применяем сразу при загрузке и при смене ─────────────
    useEffect(() => {
        setAxisMap(settings.axisMap || null);
    }, [settings.axisMap]);

    // ── Мобильный режим: следим за размером окна и поворотом экрана ─────────
    useEffect(() => {
        const onResize = () => setIsMobile(detectMobile());
        window.addEventListener('resize', onResize);
        window.addEventListener('orientationchange', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('orientationchange', onResize);
        };
    }, []);

    // ── Геймпад-пульс ─────────────────────────────────────────────────────────
    useEffect(() => {
        const update = () => {
            setGpConnected(gamepadState.connected);
            if (gamepadState.connected) {
                setGpLabel(gamepadState.type.toUpperCase());
            } else {
                setGpLabel('НЕТ');
            }
        };
        const id = setInterval(update, 200);
        window.addEventListener('gamepadconnected', update);
        window.addEventListener('gamepaddisconnected', update);
        return () => {
            clearInterval(id);
            window.removeEventListener('gamepadconnected', update);
            window.removeEventListener('gamepaddisconnected', update);
        };
    }, []);

    // ── Фоновая музыка меню ───────────────────────────────────────────────────
    useEffect(() => {
        if (started || academy) {
            if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
            return;
        }
        const audio = new Audio('/assets/sounds/soundtrack.mp3');
        audio.loop = true;
        audio.volume = 0.25;
        audio.onerror = () => { audioRef.current = null; };
        audioRef.current = audio;
        const play = () => audio.play().catch(() => { });
        document.addEventListener('pointerdown', play, { once: true });
        document.addEventListener('keydown', play, { once: true });
        return () => {
            document.removeEventListener('pointerdown', play);
            document.removeEventListener('keydown', play);
            audio.pause(); audio.src = '';
        };
    }, [started, academy]);

    // ── Инициализация геймпад-визуализатора ───────────────────────────────────
    //  Перезапускаем и при смене карты/погоды: движок при своём dispose
    //  сбрасывает ссылки визуализатора.
    useEffect(() => {
        if (!started || gameMode !== 'solo') return;
        initGamepadVisualizer(gpInfoRef.current, gpCanvasRef.current);
        // isMobile нужен в зависимостях: при переходе desktop → mobile панель
        // скрывается и refs становятся null, при возврате канвас надо переподключить
    }, [started, gameMode, settings.map, settings.weather, isMobile]);

    // ── Запуск движка ─────────────────────────────────────────────────────────
    //  Карта и погода пересоздают сцену целиком (движок перезапускается), поэтому
    //  canvas каждый раз новый: второй WebGLRenderer на том же canvas нежелателен.
    useEffect(() => {
        if (!started || gameMode !== 'solo') return;
        const host = threeRef.current;
        if (!host) return;

        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block';
        host.appendChild(canvas);

        const cls = DRONE_CLASSES[settings.droneClass] || DRONE_CLASSES['freestyle_5'];
        const pid = (settings.pid && settings.pid._fromClass === settings.droneClass)
            ? settings.pid
            : cls.defaultPID;

        const dispose = initEngine({
            threeCanvas: canvas,
            hudCanvas: hudRef.current,
            hudStaticCanvas: hudStaticRef.current,
            infoElement: gpInfoRef.current,
            config: {
                ...settings,
                map: MAP_LABELS[settings.map] ? settings.map : DEFAULT_SETTINGS.map,
                fov: settings.fov,
                sensitivity: settings.sensitivity,
                groundFriction: settings.groundFriction,
                pid,
            },
        });
        disposeRef.current = dispose ?? null;

        return () => {
            if (typeof disposeRef.current === 'function') {
                disposeRef.current();
                disposeRef.current = null;
            }
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        };
        // settings.map / settings.weather — чтобы смена карты и погоды в настройках
        // применялась сразу (перезапуск сцены), а не после выхода в меню
    }, [started, gameMode, settings.map, settings.weather]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Обработчики ──────────────────────────────────────────────────────────
    const handleStart = useCallback(() => {
        tryAudioInit();
        setGameMode('solo');
    }, []);

    /** Отдельная кнопка главного меню: «Дуэль двух пилотов». */
    const handleStartDuo = useCallback(() => {
        tryAudioInit();
        setGameMode('duo');
    }, []);

    const handleExit = useCallback(() => {
        if (typeof disposeRef.current === 'function') {
            disposeRef.current();
            disposeRef.current = null;
        }
        setGameMode(null);
    }, []);

    // ── Детский режим обучения («Академия FPV») ───────────────────────────────
    const handleStartAcademy = useCallback(() => {
        setAcademy(true);
    }, []);

    const handleExitAcademy = useCallback(() => {
        setAcademy(false);
    }, []);

    /** Из академии — сразу в боевой полёт */
    const handleAcademyFly = useCallback(() => {
        setAcademy(false);
        handleStart();
    }, [handleStart]);

    // ── Рендер ───────────────────────────────────────────────────────────────
    return (
        <>
            <style>{globalStyles}</style>

            {/* 3D-сцена: canvas создаётся заново на каждый запуск движка */}
            <div
                ref={threeRef}
                id="threeCanvas"
                style={{
                    position: 'fixed', inset: 0,
                    display: started && gameMode === 'solo' ? 'block' : 'none',
                    zIndex: 1,
                }}
            />

            <canvas
                ref={hudRef}
                id="interface"
                style={{
                    position: 'fixed', inset: 0,
                    width: '100%', height: '100%',
                    pointerEvents: 'none',
                    display: started && gameMode === 'solo' ? 'block' : 'none',
                    zIndex: 11,
                }}
            />

            <canvas
                ref={hudStaticRef}
                id="static-interface"
                style={{
                    position: 'fixed', inset: 0,
                    width: '100%', height: '100%',
                    pointerEvents: 'none',
                    display: started && gameMode === 'solo' ? 'block' : 'none',
                    zIndex: 10,
                }}
            />

            {started && gameMode === 'solo' && !isMobile && (
                <div className="gamepad-info" style={{
                    position: 'fixed', bottom: 10, left: '50%',
                    transform: 'translateX(-50%)',
                    background: 'rgba(0,0,0,0.15)',
                    paddingTop: 10, zIndex: 20,
                }}>
                    <div
                        ref={gpInfoRef}
                        id="info"
                        style={{
                            maxWidth: 300, textAlign: 'center',
                            fontWeight: 700, color: 'white', zIndex: 2,
                            fontFamily: '"JetBrains Mono", monospace',
                            fontSize: 11,
                        }}
                    />
                    <canvas ref={gpCanvasRef} width={460} height={150} style={{ display: 'block' }} />
                </div>
            )}

            {!started && !academy && (
                <StartScreen
                    settings={settings}
                    gpConnected={gpConnected}
                    gpLabel={gpLabel}
                    onStart={handleStart}
                    onStartDuo={handleStartDuo}
                    onStartAcademy={handleStartAcademy}
                    onShowInstr={() => setShowInstr(true)}
                    onShowSettings={() => setShowSettings(true)}
                    onShowLeaderboard={() => setShowLb(true)}
                    onChange={changeSetting}
                    isMobile={isMobile}
                />
            )}

            {academy && (
                <KidsAcademy
                    onExit={handleExitAcademy}
                    onFly={handleAcademyFly}
                    controllerType={settings.controllerType}
                    invertPitch={settings.invertPitch}
                />
            )}

            {gameMode === 'duo' && (
                <DuoRace onExit={handleExit} />
            )}

            {started && gameMode === 'solo' && isMobile && <TouchControls onExit={handleExit} />}

            {started && gameMode === 'solo' && (
                <InGameButtons
                    onShowInstr={() => setShowInstr(true)}
                    onShowSettings={() => setShowSettings(true)}
                    onExit={handleExit}
                />
            )}

            {showInstr && (
                <InstructionModal onClose={() => setShowInstr(false)} />
            )}
            {showSettings && (
                <SettingsModal
                    settings={settings}
                    onChange={changeSetting}
                    onClose={() => setShowSettings(false)}
                    onOpenCalibration={() => { setShowSettings(false); setShowCalib(true); }}
                />
            )}
            {showCalib && (
                <StickCalibration
                    currentMap={settings.axisMap}
                    onSave={map => { changeSetting('axisMap', map); setShowCalib(false); }}
                    onClose={() => setShowCalib(false)}
                />
            )}
            {showLb && (
                <LeaderboardModal mapName={settings.map} onClose={() => setShowLb(false)} />
            )}
        </>
    );
}
