const BACKEND = 'http://localhost:5000';
const SECTOR_DIVIDERS = [0.33, 0.67];

export class RaceManager {
    constructor() {
        this.nextGateIdx = 0;
        this.gateGlowTime = 0;
        this.gateObjects = [];
        this.raceTimer = {
            running: false,
            startTime: 0,
            elapsed: 0,
            finished: false,
            lapTime: null,
            lapCount: 0,
            bestLap: null,
            lapHistory: [],
            sectorStart: 0,
            sectorTimes: [],
            bestSectors: [],
            currentSector: 0,
        };
        this._isSubmitting = false;
    }

    setGates(gates) {
        this.gateObjects = gates;
        this.nextGateIdx = 0;
    }

    resetTimer() {
        const rt = this.raceTimer;
        rt.running = false; rt.finished = false; rt.elapsed = 0;
        rt.lapTime = null; rt.lapCount = 0; rt.bestLap = null;
        rt.lapHistory = []; rt.sectorStart = 0;
        rt.sectorTimes = []; rt.currentSector = 0;
        rt.bestSectors = [];          // иначе после сброса висели сектора прошлого заезда
        this.nextGateIdx = 0;
        for (const g of this.gateObjects) { g.inside = false; g.pop = 0; g.flash = 0; }
    }

    _sectorForGate(idx) {
        const frac = idx / Math.max(1, this.gateObjects.length);
        if (frac < SECTOR_DIVIDERS[0]) return 0;
        if (frac < SECTOR_DIVIDERS[1]) return 1;
        return 2;
    }

    async _submitRecord(engineConfig, lapMs) {
        if (this._isSubmitting) return;
        this._isSubmitting = true;
        try {
            const res = await fetch(`${BACKEND}/api/leaderboard`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    playerName: engineConfig.playerName || 'AnonymousPilot',
                    droneClass: engineConfig.droneClass || 'freestyle_5',
                    mapName: engineConfig.map || 'hangar',
                    lapTimeMs: Math.round(lapMs),
                }),
            });
            const data = await res.json();
            console.log('✅ Рекорд сохранён:', data);
        } catch (e) {
            console.warn('⚠️  Бэкенд недоступен, рекорд не сохранён:', e.message);
        } finally {
            this._isSubmitting = false;
        }
    }

    // ── Возвращает материал рамки кольца независимо от версии track.js ────────
    // Старый track.js клал torusMat, новый кладёт frameMat.
    _mat(g) {
        return g.frameMat ?? g.torusMat ?? null;
    }

    update(delta, droneState, playCheckpoint, engineConfig) {
        this.gateGlowTime += delta;

        for (let i = 0; i < this.gateObjects.length; i++) {
            const g = this.gateObjects[i];
            const mat = this._mat(g);
            const active = i === this.nextGateIdx;

            // ── «Хлопок» после пролёта (как в детской «Академии») ─────────────
            if (g.pop > 0) {
                g.pop = Math.max(0, g.pop - delta * 1.5);
                g.group.scale.setScalar(1 + 0.28 * Math.sin((1 - g.pop) * Math.PI));
            } else if (g.group.scale.x !== 1) {
                g.group.scale.setScalar(1);
            }

            if (active) {
                // ── Активное кольцо — яркая пульсация ─────────────────────────
                const pulse = 0.5 + 0.5 * Math.sin(this.gateGlowTime * 5);
                if (mat) {
                    mat.emissive.setHex(g.baseColor);
                    mat.emissiveIntensity = 1.6 + pulse * 1.1;
                }

                // ── Детект пролёта ────────────────────────────────────────────
                // Зона — вертикальный цилиндр: радиус кольца и допуск по высоте
                // ~0.85 радиуса (раньше было ±4.5 м, то есть «пролететь мимо»).
                const gp = g.position, dp = droneState.position;
                const hDist = Math.sqrt((dp.x - gp.x) ** 2 + (dp.z - gp.z) ** 2);
                const vTol = (g.innerR ?? 2.2) * 0.85;
                const inZone = hDist < g.innerR && Math.abs(dp.y - gp.y) < vTol;

                // Засчитываем только ВХОД в зону: иначе, например, на трассе из
                // одного кольца круг закрывался бы каждый кадр (спам рекордов).
                if (inZone && !g.inside) {
                    const prevIdx = this.nextGateIdx;
                    this.nextGateIdx = (this.nextGateIdx + 1) % this.gateObjects.length;
                    g.pop = 1;
                    g.flash = 0.55;
                    if (playCheckpoint) playCheckpoint();

                    // Старт гонки на первом кольце
                    if (prevIdx === 0 && !this.raceTimer.running) {
                        const rt = this.raceTimer;
                        rt.running = true; rt.finished = false; rt.lapTime = null;
                        rt.startTime = performance.now(); rt.elapsed = 0;
                        rt.sectorStart = rt.startTime; rt.sectorTimes = []; rt.currentSector = 0;
                    }

                    // Смена сектора. На финише круга сектор пишет отдельная ветка
                    // ниже, иначе в истории появлялась «пустая» запись 0 мс.
                    if (this.raceTimer.running && this.nextGateIdx !== 0) {
                        const rt = this.raceTimer;
                        const newSector = this._sectorForGate(this.nextGateIdx);
                        if (newSector !== rt.currentSector) {
                            rt.sectorTimes.push({ sector: rt.currentSector, ms: performance.now() - rt.sectorStart });
                            rt.sectorStart = performance.now();
                            rt.currentSector = newSector;
                        }
                    }

                    // Завершение круга
                    if (this.raceTimer.running && this.nextGateIdx === 0) {
                        const rt = this.raceTimer;
                        const lapMs = performance.now() - rt.startTime;
                        rt.sectorTimes.push({ sector: rt.currentSector, ms: performance.now() - rt.sectorStart });

                        rt.lapTime = lapMs; rt.lapCount++; rt.finished = true;

                        const prevBest = rt.bestLap;
                        const lapDelta = prevBest !== null ? lapMs - prevBest : null;
                        if (prevBest === null || lapMs < prevBest) {
                            rt.bestLap = lapMs;
                            rt.bestSectors = rt.sectorTimes.map(s => s.ms);
                        }

                        rt.lapHistory.push({
                            lap: rt.lapCount,
                            time: lapMs,
                            delta: lapDelta,
                            sectors: rt.sectorTimes.map(s => s.ms),
                            isBest: lapMs === rt.bestLap,
                        });
                        rt.lapHistory.forEach(r => { r.isBest = r.time === rt.bestLap; });

                        this._submitRecord(engineConfig, lapMs);

                        rt.running = true; rt.finished = false;
                        rt.startTime = performance.now(); rt.elapsed = 0;
                        rt.sectorStart = rt.startTime; rt.sectorTimes = []; rt.currentSector = 0;
                    }
                }

                // Запоминаем, что дрон внутри зоны: следующий пролёт — только
                // после того, как он из неё выйдет
                g.inside = inZone;

            } else if (mat) {
                // ── Пройденное кольцо: зелёная вспышка, затем спокойное свечение ──
                if (g.flash > 0) {
                    g.flash = Math.max(0, g.flash - delta);
                    const k = g.flash / 0.55;
                    mat.emissive.setHex(0x00ff88);
                    mat.emissiveIntensity = 1.2 + k * 2.4;
                } else {
                    mat.emissive.setHex(g.baseColor);
                    mat.emissiveIntensity = 0.45;
                }
            }
        }

        if (this.raceTimer.running) {
            this.raceTimer.elapsed = performance.now() - this.raceTimer.startTime;
        }
    }
}