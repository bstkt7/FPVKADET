import * as THREE from 'three';
import { DronePhysics } from '../physics.js';
import { makeTextSprite } from '../environment/textSprite.js';
import { playCheckpoint, playCrash, updateAudio, disposeAudio, tryAudioInit } from '../audio.js';
import { buildDuoTrack } from './duoTrack.js';
import {
    getDuoCourse, getDuoDifficulty, checkpointCrossing,
} from './duoCourse.js';
import {
    createDuoInputManager, DUO_NEUTRAL_INPUT, DUO_PLAYER_COLORS,
} from './duoInput.js';
import { drawDuoHud } from './duoHud.js';
import { getViewports } from './duoLayout.js';

// ══════════════════════════════════════════════════════════════════════════════
//  «Дуэль двух пилотов» — самостоятельный игровой движок режима.
//
//  Почему отдельный движок:
//    • основной engine.js рассчитан на один дрон, один пульт и один вид;
//    • здесь одновременно живут два дрона, два независимых прогресса трассы
//      и две камеры от третьего лица, которые рендерятся в два viewport;
//    • основной полётный режим остаётся нетронутым.
//
//  Вид: «вертикальный» сплитскрин — два вертикальных вида слева и справа
//  (по умолчанию); дополнительно можно переключить на два вида сверху и снизу.
// ══════════════════════════════════════════════════════════════════════════════

const QUALITY_PROFILES = {
    low: { pixelRatio: 0.85, antialias: false, hudInterval: 3 },
    medium: { pixelRatio: 1.0, antialias: true, hudInterval: 2 },
    high: { pixelRatio: 1.3, antialias: true, hudInterval: 1 },
};

const CAMERA_PROFILES = {
    // Узкий вертикальный вид слева/справа: камера дальше и шире по вертикали.
    columns: { fov: 82, back: 9.4, up: 1.95, pivotUp: 1.0, lookAhead: 4.4, lookUp: 1.15 },
    // Широкий вид сверху/снизу: камера ближе, иначе коридор выглядит слишком мелким.
    rows: { fov: 52, back: 8.0, up: 1.9, pivotUp: 0.95, lookAhead: 4.0, lookUp: 1.05 },
};

const COUNTDOWN_SECONDS = 3.0;
const RESPAWN_DELAY_MS = 1600;
const CAMERA_COLLISION_PAD = 0.3;
const ROLL_DURATION_SEC = 0.62;
const ALIGN_LOCK_SEC = 0.28;

// ── Модель гоночного дрона (лёгкая, без асинхронной загрузки GLTF) ────────────
function createRacerVisual(colorHex) {
    const root = new THREE.Group();
    const props = [];

    const bodyMat = new THREE.MeshLambertMaterial({
        color: colorHex, emissive: colorHex, emissiveIntensity: 0.45,
    });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x111b26 });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0xb8c7d6 });
    const lightMat = new THREE.MeshLambertMaterial({
        color: 0xf7fbff, emissive: 0xb9e6ff, emissiveIntensity: 0.35,
    });
    const bladeMat = new THREE.MeshLambertMaterial({
        color: 0xe6eef6, emissive: 0x263544, emissiveIntensity: 0.25,
        transparent: true, opacity: 0.86,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const whiteGlow = new THREE.MeshBasicMaterial({ color: 0xfff8df });

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.72), darkMat);
    plate.position.y = -0.04;
    root.add(plate);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.17, 0.52), bodyMat);
    shell.position.set(0, 0.075, -0.02);
    root.add(shell);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), bodyMat);
    canopy.scale.set(1.08, 0.52, 1.38);
    canopy.position.set(0, 0.18, -0.06);
    root.add(canopy);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.085, 0.2), lightMat);
    nose.position.set(0, 0.07, -0.33);
    root.add(nose);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), darkMat);
    lens.position.set(0, 0.11, -0.44);
    root.add(lens);

    for (const sx of [-1, 1]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.055), whiteGlow);
        lamp.position.set(sx * 0.125, 0.065, -0.435);
        root.add(lamp);
    }

    const armGeo = new THREE.BoxGeometry(0.115, 0.055, 1.8);
    const armA = new THREE.Mesh(armGeo, darkMat);
    armA.rotation.y = Math.PI / 4;
    root.add(armA);
    const armB = new THREE.Mesh(armGeo, darkMat);
    armB.rotation.y = -Math.PI / 4;
    root.add(armB);

    const motorGeo = new THREE.CylinderGeometry(0.095, 0.09, 0.11, 8);
    const hubGeo = new THREE.SphereGeometry(0.06, 8, 6);
    const bladeGeo = new THREE.BoxGeometry(0.82, 0.018, 0.075);
    const rotors = [
        { x: -0.64, z: -0.64, dir: 1 }, { x: 0.64, z: -0.64, dir: -1 },
        { x: -0.64, z: 0.64, dir: -1 }, { x: 0.64, z: 0.64, dir: 1 },
    ];
    for (const r of rotors) {
        const motor = new THREE.Mesh(motorGeo, metalMat);
        motor.position.set(r.x, 0.04, r.z);
        root.add(motor);
        const hub = new THREE.Mesh(hubGeo, bodyMat);
        hub.position.set(r.x, 0.1, r.z);
        root.add(hub);

        const prop = new THREE.Group();
        prop.position.set(r.x, 0.115, r.z);
        for (let b = 0; b < 2; b++) {
            const blade = new THREE.Mesh(bladeGeo, bladeMat);
            blade.rotation.y = b * Math.PI / 2;
            prop.add(blade);
        }
        root.add(prop);
        props.push({ group: prop, dir: r.dir });
    }

    // Хвостовой киль и цветной маячок: хорошо видны с камеры от третьего лица.
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.26), bodyMat);
    fin.position.set(0, 0.25, 0.28);
    root.add(fin);
    const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.045, 0.06), glowMat);
    finTip.position.set(0, 0.43, 0.31);
    root.add(finTip);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.04), glowMat);
    tail.position.set(0, 0.08, 0.38);
    root.add(tail);

    // Светящееся кольцо под рамой — «свой» цвет пилота виден даже в тени.
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 24), glowMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -0.095;
    root.add(halo);

    // Тонкие боковые полосы на корпусе.
    for (const sx of [-1, 1]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.4), glowMat);
        stripe.position.set(sx * 0.208, 0.085, -0.02);
        root.add(stripe);
    }

    return { root, props };
}

function createTargetMarker(playerIndex) {
    const color = DUO_PLAYER_COLORS[playerIndex];
    const group = new THREE.Group();
    const label = makeTextSprite(`P${playerIndex + 1}`, '#06131d', color, 1.04);
    label.material.opacity = 0.96;
    group.add(label);
    const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 1.0, 4),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.94, depthTest: false }),
    );
    arrow.rotation.x = Math.PI;
    arrow.rotation.y = Math.PI / 4;
    arrow.position.y = -0.98;
    arrow.renderOrder = 19;
    group.add(arrow);
    group.traverse(o => o.layers.set(1 + playerIndex));
    return group;
}

function raySlab(origin, delta, c, pad) {
    let tMin = 0;
    let tMax = 1;
    // Переводим луч в локальные оси повёрнутого коллайдера (участки трассы
    // могут быть повёрнуты на 90° и более).
    const rot = c.rotY || 0;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const wx = origin.x - c.cx;
    const wz = origin.z - c.cz;
    const axes = [
        [cos * wx - sin * wz, cos * delta.x - sin * delta.z, c.hw],
        [origin.y - c.cy, delta.y, c.hh],
        [sin * wx + cos * wz, sin * delta.x + cos * delta.z, c.hd],
    ];
    for (const [o, d, half] of axes) {
        const h = half + pad;
        if (Math.abs(d) < 1e-9) {
            if (o < -h || o > h) return null;
            continue;
        }
        let t1 = (-h - o) / d;
        let t2 = (h - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return null;
    }
    return tMin;
}

/**
 * Запустить движок дуэли.
 * @param {{canvas: HTMLCanvasElement, hudCanvas?: HTMLCanvasElement, config?: object, onState?: Function}} opts
 */
export function initDuoEngine({ canvas, hudCanvas, config = {}, onState = () => {} } = {}) {
    if (!canvas) throw new Error('Не передан canvas для режима дуэли');

    const quality = QUALITY_PROFILES[config.quality] ? config.quality : 'medium';
    const profile = QUALITY_PROFILES[quality];
    const course = getDuoCourse(config.trackId);
    const difficulty = getDuoDifficulty(config.difficultyId);
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: profile.antialias,
            powerPreference: 'high-performance',
        });
    } catch (error) {
        throw new Error('WebGL недоступен: не удалось создать 3D-сцену для сплитскрина');
    }
    renderer.setClearColor(0xa8d8ec, 1);
    renderer.shadowMap.enabled = false;

    const scene = new THREE.Scene();
    const colliders = [];
    const track = buildDuoTrack(scene, colliders, { quality, course });
    const input = createDuoInputManager();
    const hudCtx = hudCanvas ? hudCanvas.getContext('2d') : null;

    let layout = config.layout === 'rows' ? 'rows' : 'columns';
    let phase = 'waiting'; // waiting | countdown | racing | finished
    let countdownRemaining = 0;
    let startBannerRemaining = 0;
    let finishGraceRemaining = 0;
    let winner = null;
    let announcement = null;
    let simTimeMs = 0;
    let disposed = false;
    let rafId = null;
    let lastTime = performance.now();
    let lastEmitAt = -Infinity;
    let lastEmitSig = '';
    let hudFrame = 0;
    let viewWidth = 1;
    let viewHeight = 1;
    let hudDpr = 1;

    const _delta = new THREE.Vector3();
    const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

    // ── Игроки ────────────────────────────────────────────────────────────────
    const players = [0, 1].map(index => {
        let player = null;
        const drone = new DronePhysics({
            onCrash: () => { if (player && !player.crashed) playCrash(); },
            onLand: () => {},
            scene,
            // Детская дуэль: удары не отнимают здоровье, не ломают винты и
            // не приводят к крашу. Управление — упрощённое (updateAssistedFlight).
            invulnerable: true,
        });

        const visual = createRacerVisual(index === 0 ? 0x2de2ff : 0xffb44a);
        scene.add(visual.root);
        const marker = createTargetMarker(index);
        scene.add(marker);

        const camera = new THREE.PerspectiveCamera(CAMERA_PROFILES[layout].fov, 1, 0.06, 900);
        camera.layers.set(0);
        camera.layers.enable(1 + index);

        player = {
            index,
            drone,
            visual,
            camera,
            marker,
            nextCheckpointIndex: 0,
            timerMs: 0,
            finished: false,
            finishTimeMs: null,
            rank: null,
            crashed: false,
            respawnRemainingMs: 0,
            resetCooldown: 0,
            rollActive: false,
            rollElapsed: 0,
            alignLockRemaining: 0,
            lastRespawn: { ...course.startGrid[index] },
            prevPosition: new THREE.Vector3(),
            camPos: new THREE.Vector3(),
            camLook: new THREE.Vector3(),
            camPivot: new THREE.Vector3(),
            camIdeal: new THREE.Vector3(),
            lookIdeal: new THREE.Vector3(),
            camReady: false,
        };
        return player;
    });

    // ── Вспомогательные функции камеры, визуала и рестарта ────────────────────
    function syncVisual(player) {
        player.visual.root.position.copy(player.drone.position);
        player.visual.root.quaternion.copy(player.drone.quaternion);
    }

    function clipCamera(pivot, desired) {
        _delta.subVectors(desired, pivot);
        let hitT = 1;
        for (const c of colliders) {
            const t = raySlab(pivot, _delta, c, CAMERA_COLLISION_PAD);
            if (t !== null && t < hitT) hitT = t;
        }
        if (hitT >= 1) return false;
        const len = _delta.length();
        if (len < 1e-6) return false;
        const allowed = Math.min(len, Math.max(0.22, len * hitT - 0.28));
        desired.copy(pivot).addScaledVector(_delta.normalize(), allowed);
        return true;
    }

    function updateCamera(player, dt, immediate = false) {
        const camInfo = CAMERA_PROFILES[layout];
        const p = player.drone.position;
        const yaw = _euler.setFromQuaternion(player.drone.quaternion, 'YXZ').y;
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        player.camPivot.set(p.x, p.y + camInfo.pivotUp, p.z);
        player.camIdeal.set(
            p.x + sinY * camInfo.back,
            p.y + camInfo.pivotUp + camInfo.up,
            p.z + cosY * camInfo.back,
        );
        clipCamera(player.camPivot, player.camIdeal);
        player.lookIdeal.set(
            p.x - sinY * camInfo.lookAhead,
            p.y + camInfo.lookUp,
            p.z - cosY * camInfo.lookAhead,
        );

        if (immediate || !player.camReady) {
            player.camPos.copy(player.camIdeal);
            player.camLook.copy(player.lookIdeal);
            player.camReady = true;
        } else {
            const kPos = 1 - Math.exp(-Math.max(0, dt) * 8);
            const kLook = 1 - Math.exp(-Math.max(0, dt) * 11);
            player.camPos.lerp(player.camIdeal, kPos);
            // Сдвинувшаяся камера тоже не должна оказаться внутри стены.
            clipCamera(player.camPivot, player.camPos);
            player.camLook.lerp(player.lookIdeal, kLook);
        }
        player.camera.position.copy(player.camPos);
        player.camera.lookAt(player.camLook);
    }

    function resetPlayerAt(player, pos, yaw = course.startYaw) {
        player.drone.resetAt(pos, new THREE.Euler(0, yaw, 0, 'YXZ'));
        player.prevPosition.copy(player.drone.position);
        player.crashed = false;
        player.respawnRemainingMs = 0;
        player.resetCooldown = 0;
        player.rollActive = false;
        player.rollElapsed = 0;
        player.alignLockRemaining = 0;
        player.camReady = false;
        syncVisual(player);
        updateCamera(player, 0, true);
    }

    function respawnPlayer(player) {
        const rp = player.lastRespawn || { ...course.startGrid[player.index] };
        resetPlayerAt(player, rp, rp.yaw ?? course.startYaw);
    }

    function refreshMarker(player) {
        if (player.finished) {
            player.marker.visible = false;
            return;
        }
        const cp = course.checkpoints[player.nextCheckpointIndex];
        if (!cp) {
            player.marker.visible = false;
            return;
        }
        player.marker.visible = true;
        player.marker.position.set(cp.marker.x, cp.marker.y, cp.marker.z);
    }

    function placePlayersOnGrid() {
        players.forEach((player, i) => {
            player.nextCheckpointIndex = 0;
            player.timerMs = 0;
            player.finished = false;
            player.finishTimeMs = null;
            player.rank = null;
            player.lastRespawn = { ...course.startGrid[i] };
            resetPlayerAt(player, course.startGrid[i], course.startYaw);
            refreshMarker(player);
        });
    }

    // ── Жизненный цикл заезда ────────────────────────────────────────────────
    function startCountdown() {
        if (disposed) return false;
        if (phase === 'countdown') return false;
        if (!input.slots[0].connected || !input.slots[1].connected) return false;
        phase = 'countdown';
        countdownRemaining = COUNTDOWN_SECONDS;
        startBannerRemaining = 0;
        finishGraceRemaining = 0;
        winner = null;
        announcement = null;
        input.clearEdges();
        placePlayersOnGrid();
        lastEmitAt = -Infinity;
        emitState(true);
        return true;
    }

    function finishRace() {
        if (phase === 'finished') return;
        phase = 'finished';
        finishGraceRemaining = 0;
        startBannerRemaining = 0;
        announcement = null;
        input.clearEdges();
        lastEmitAt = -Infinity;
        emitState(true);
    }

    function setLayout(nextLayout) {
        if (nextLayout !== 'columns' && nextLayout !== 'rows') return;
        if (nextLayout === layout) return;
        layout = nextLayout;
        // После смены раскладки сразу переставляем камеры, чтобы не было
        // долгого «переползания» между старым и новым положением.
        for (const p of players) updateCamera(p, 0, true);
        lastEmitAt = -Infinity;
        emitState(true);
    }

    function onCrossCheckpoint(player, cp) {
        if (cp.kind === 'finish') {
            player.finished = true;
            player.finishTimeMs = Math.round(player.timerMs);
            player.nextCheckpointIndex = course.checkpoints.length;
            player.marker.visible = false;
            if (winner === null) {
                winner = player.index;
                player.rank = 1;
                finishGraceRemaining = difficulty.finishGraceMs;
                announcement = {
                    text: `ФИНИШ! ИГРОК ${player.index + 1} ПОБЕДИЛ`,
                    color: DUO_PLAYER_COLORS[player.index],
                    remaining: 3.6,
                    total: 3.6,
                };
            } else {
                player.rank = 2;
                announcement = {
                    text: `ФИНИШ! ИГРОК ${player.index + 1} — ${formatMs(player.finishTimeMs)}`,
                    color: DUO_PLAYER_COLORS[player.index],
                    remaining: 3.0,
                    total: 3.0,
                };
            }
            playCheckpoint();
            lastEmitAt = -Infinity;
            emitState(true);
            if (players.every(p => p.finished)) finishRace();
            return;
        }

        player.nextCheckpointIndex += 1;
        if (cp.respawn) player.lastRespawn = { ...cp.respawn };
        refreshMarker(player);
        playCheckpoint();
    }

    function formatMs(ms) {
        const safe = Math.max(0, ms || 0);
        const m = Math.floor(safe / 60000);
        const s = Math.floor((safe % 60000) / 1000);
        const cs = Math.floor((safe % 1000) / 10);
        return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    }

    function pauseIntoWaiting() {
        phase = 'waiting';
        countdownRemaining = 0;
        startBannerRemaining = 0;
        finishGraceRemaining = 0;
        winner = null;
        announcement = null;
        input.clearEdges();
        placePlayersOnGrid();
        lastEmitAt = -Infinity;
        emitState(true);
    }

    // ── Один кадр симуляции ───────────────────────────────────────────────────
    function updatePlayer(player, dt, dtMs) {
        const slot = input.slots[player.index];
        const racingNow = phase === 'racing' && !player.finished;

        if (racingNow) {
            if (player.resetCooldown > 0) player.resetCooldown = Math.max(0, player.resetCooldown - dt);
            if (slot.resetPressed && player.resetCooldown <= 0) {
                respawnPlayer(player);
                player.resetCooldown = 0.7;
            }

            // L1: мгновенно погасить инерцию, выровнять дрон и дать ему
            // зависнуть на месте. Короткая пауза не даёт стикам сразу
            // разогнать его снова, пока ребёнок не отпустит их.
            if (slot.alignPressed) {
                player.drone.velocity.set(0, 0, 0);
                player.drone.angularVelocity.set(0, 0, 0);
                player.rollActive = false;
                player.rollElapsed = 0;
                player.alignLockRemaining = ALIGN_LOCK_SEC;
            }

            // R1: запустить полный оборот вокруг продольной оси.
            if (slot.rollPressed && !player.rollActive && player.alignLockRemaining <= 0) {
                player.rollActive = true;
                player.rollElapsed = 0;
            }
        }

        if (player.alignLockRemaining > 0) {
            player.alignLockRemaining = Math.max(0, player.alignLockRemaining - dt);
        }

        const flying = racingNow && slot.connected;
        let pad = flying ? slot : DUO_NEUTRAL_INPUT;
        if (player.alignLockRemaining > 0) pad = DUO_NEUTRAL_INPUT;

        // R1: плавный полный оборот 360° вокруг продольной оси. Позиция,
        // скорость и курс не меняются, поэтому трюк можно делать прямо в полёте.
        let rollAngle = 0;
        if (player.rollActive) {
            player.rollElapsed += dt;
            const progress = Math.min(1, player.rollElapsed / ROLL_DURATION_SEC);
            const eased = progress * progress * (3 - 2 * progress);
            rollAngle = eased * Math.PI * 2;
            if (progress >= 1) {
                player.rollActive = false;
                player.rollElapsed = 0;
                rollAngle = 0; // 2π ≡ 0: в конце оборота дрон снова ровный
            }
        }

        player.prevPosition.copy(player.drone.position);
        // Простое и отзывчивое управление: левый стик — вперёд/назад и вбок,
        // правый стик ↕ — выше/ниже. Курс и высота следуют за трассой, а на
        // поворотах камера и оси управления плавно поворачиваются вместе с ней.
        const nearest = course.nearestOnCenterline(player.drone.position.x, player.drone.position.z);
        const headingYaw = course.yawAtS(nearest.s);
        player.trackS = nearest.s;
        player.headingYaw = headingYaw;
        player.drone.updateAssistedFlight(dt, {
            advance: pad.advance, strafe: pad.strafe, lift: pad.lift, roll: rollAngle, headingYaw,
        }, colliders, difficulty.speedScale);

        if (racingNow) {
            // Пересечение следующих ворот: только по порядку, но в любом
            // направлении — залететь в кольцо или окно можно и задом.
            const cp = course.checkpoints[player.nextCheckpointIndex];
            if (cp) {
                const hit = checkpointCrossing(cp, player.prevPosition, player.drone.position, difficulty.gateTolerance);
                if (hit) onCrossCheckpoint(player, cp);
            }

            if (!player.finished) {
                const p = player.drone.position;
                const outOfBounds = course.isOutOfBounds(p);

                if (outOfBounds) {
                    respawnPlayer(player);
                } else if (player.drone.isCrashed) {
                    if (!player.crashed) {
                        player.crashed = true;
                        player.respawnRemainingMs = RESPAWN_DELAY_MS;
                    } else if (player.respawnRemainingMs > 0) {
                        player.respawnRemainingMs -= dtMs;
                        if (player.respawnRemainingMs <= 0) respawnPlayer(player);
                    }
                } else {
                    player.crashed = false;
                    player.respawnRemainingMs = 0;
                }
            }
        }
    }

    function updateVisualsAndMarkers(dt) {
        const t = simTimeMs / 1000;
        for (const player of players) {
            syncVisual(player);
            const slot = input.slots[player.index];
            const throttle = (phase === 'racing' && slot.connected && !player.finished)
                ? slot.throttle : 0.22;
            if (!player.drone.isCrashed) {
                const rpm = (8 + throttle * 66) * dt;
                for (const prop of player.visual.props) prop.group.rotation.y += prop.dir * rpm;
            }
            if (player.marker.visible && !player.finished) {
                const baseY = course.checkpoints[player.nextCheckpointIndex]?.marker.y ?? 8;
                player.marker.position.y = baseY + Math.sin(t * 3.2 + player.index * 1.7) * 0.2;
            }
        }
        // Пульсация ореолов колец (не влияет на коллизии/зачёт).
        for (let i = 0; i < track.ringObjects.length; i++) {
            const ro = track.ringObjects[i];
            ro.halo.material.opacity = 0.17 + 0.1 * (0.5 + 0.5 * Math.sin(t * 2.3 + i * 0.8));
        }
    }

    function buildHudState() {
        return {
            phase,
            layout,
            countdownRemaining,
            startBannerRemaining,
            announcement: announcement && announcement.remaining > 0 ? announcement : null,
            players: players.map((player, i) => {
                const slot = input.slots[i];
                const cp = course.checkpoints[player.nextCheckpointIndex];
                let distance = 0;
                let nextLabel = null;
                if (cp && !player.finished) {
                    nextLabel = cp.label;
                    distance = Math.hypot(
                        cp.focus.x - player.drone.position.x,
                        cp.focus.y - player.drone.position.y,
                        cp.focus.z - player.drone.position.z,
                    );
                }
                return {
                    connected: slot.connected,
                    displayName: slot.displayName,
                    timerMs: player.finished ? player.finishTimeMs : player.timerMs,
                    finishTimeMs: player.finishTimeMs,
                    finished: player.finished,
                    rank: player.rank,
                    checkpointTotal: course.checkpoints.length,
                    nextCheckpointIndex: Math.min(player.nextCheckpointIndex, course.checkpoints.length),
                    nextLabel,
                    distanceToNext: distance,
                    speedKmh: player.drone.velocity.length() * 3.6,
                    altitude: player.drone.position.y,
                    crashed: player.crashed || player.drone.isCrashed,
                    respawnInMs: player.respawnRemainingMs,
                };
            }),
        };
    }

    function buildSnapshot() {
        return {
            phase,
            layout,
            trackId: course.id,
            trackName: course.name,
            trackShortName: course.shortName,
            courseName: course.name,
            difficultyId: difficulty.id,
            difficultyLabel: difficulty.label,
            difficultyHint: difficulty.hint,
            lengthM: course.lengthM,
            turns: course.summary.turns,
            checkpointTotal: course.checkpoints.length,
            countdownRemaining: Math.max(0, countdownRemaining),
            startBannerRemaining: Math.max(0, startBannerRemaining),
            finishGraceRemaining: Math.max(0, finishGraceRemaining),
            winner,
            players: players.map((player, i) => {
                const slot = input.slots[i];
                return {
                    index: i,
                    connected: slot.connected,
                    displayName: slot.displayName,
                    family: slot.family,
                    isDualShock: slot.isDualShock,
                    padIndex: slot.index,
                    color: DUO_PLAYER_COLORS[i],
                    nextCheckpointIndex: Math.min(player.nextCheckpointIndex, course.checkpoints.length),
                    checkpointTotal: course.checkpoints.length,
                    finished: player.finished,
                    finishTimeMs: player.finishTimeMs,
                    rank: player.rank,
                    timerMs: player.finished ? player.finishTimeMs : Math.round(player.timerMs),
                };
            }),
        };
    }

    function emitState(force = false) {
        if (disposed) return;
        const sig = [
            phase, layout, winner,
            ...players.map(p => `${p.finished}:${p.rank}:${p.nextCheckpointIndex}:${p.finishTimeMs}`),
            ...input.slots.map(s => `${s.connected}:${s.index}:${s.displayName}`),
        ].join('|');
        if (!force && sig === lastEmitSig && simTimeMs - lastEmitAt < 220) return;
        lastEmitSig = sig;
        lastEmitAt = simTimeMs;
        try {
            onState(buildSnapshot());
        } catch (error) {
            console.error('[duel] onState error', error);
        }
    }

    function resize() {
        if (disposed) return;
        const rect = canvas.getBoundingClientRect();
        viewWidth = Math.max(2, Math.round(rect.width || canvas.clientWidth || window.innerWidth || 1280));
        viewHeight = Math.max(2, Math.round(rect.height || canvas.clientHeight || window.innerHeight || 720));

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));
        renderer.setSize(viewWidth, viewHeight, false);

        if (hudCanvas) {
            hudDpr = Math.min(window.devicePixelRatio || 1, 2);
            const targetW = Math.max(2, Math.round(viewWidth * hudDpr));
            const targetH = Math.max(2, Math.round(viewHeight * hudDpr));
            if (hudCanvas.width !== targetW) hudCanvas.width = targetW;
            if (hudCanvas.height !== targetH) hudCanvas.height = targetH;
        }
    }

    function renderFrame() {
        const viewports = getViewports(viewWidth, viewHeight, layout);
        const camInfo = CAMERA_PROFILES[layout];
        renderer.setScissorTest(true);
        for (let i = 0; i < 2; i++) {
            const vp = viewports[i];
            const camera = players[i].camera;
            camera.aspect = vp.w / Math.max(1, vp.h);
            camera.fov = camInfo.fov;
            camera.updateProjectionMatrix();
            const glY = viewHeight - vp.y - vp.h;
            renderer.setViewport(vp.x, glY, vp.w, vp.h);
            renderer.setScissor(vp.x, glY, vp.w, vp.h);
            renderer.render(scene, camera);
        }
        renderer.setScissorTest(false);
    }

    function drawHud() {
        if (!hudCanvas || !hudCtx) return;
        hudCtx.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
        drawDuoHud(hudCtx, viewWidth, viewHeight, buildHudState());
    }

    function animate() {
        if (disposed) return;
        rafId = requestAnimationFrame(animate);
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;
        const dtMs = dt * 1000;
        simTimeMs += dtMs;
        hudFrame++;

        tryAudioInit();
        input.poll(dt);
        // Нажатие ✕ запускает заезд только из ожидания. В остальных фазах
        // «съедаем» фронт, чтобы нажатие не сработало позже без спроса.
        if (phase !== 'waiting') input.consumeStartPress();

        if (phase === 'waiting') {
            if (input.slots[0].connected && input.slots[1].connected && input.consumeStartPress()) {
                startCountdown();
            }
        } else if (phase === 'countdown') {
            if (!input.slots[0].connected || !input.slots[1].connected) {
                pauseIntoWaiting();
            } else {
                countdownRemaining -= dt;
                if (countdownRemaining <= 0) {
                    countdownRemaining = 0;
                    phase = 'racing';
                    startBannerRemaining = 0.9;
                    lastEmitAt = -Infinity;
                    emitState(true);
                }
            }
        } else if (phase === 'racing') {
            if (startBannerRemaining > 0) startBannerRemaining = Math.max(0, startBannerRemaining - dt);
            if (announcement && announcement.remaining > 0) announcement.remaining -= dt;
            for (const player of players) {
                if (!player.finished) player.timerMs += dtMs;
            }
        }

        for (const player of players) updatePlayer(player, dt, dtMs);

        if (phase === 'racing' && winner !== null && players.every(p => p.finished)) {
            finishRace();
        } else if (phase === 'racing' && winner !== null && !players.every(p => p.finished)) {
            finishGraceRemaining = Math.max(0, finishGraceRemaining - dtMs);
            if (finishGraceRemaining <= 0) finishRace();
        }

        for (const player of players) updateCamera(player, dt);
        updateVisualsAndMarkers(dt);

        // Один общий звук мотора: громкость/тон по активности обоих пилотов.
        // Повреждений в дуэли нет, поэтому сигнал «дрон ранен» всегда false.
        let throttleSum = 0;
        let activitySum = 0;
        for (const player of players) {
            const slot = input.slots[player.index];
            if (phase === 'racing' && slot.connected && !player.finished) {
                throttleSum += slot.throttle;
                activitySum += Math.abs(slot.advance) + Math.abs(slot.strafe) + Math.abs(slot.lift);
            } else {
                throttleSum += 0.15;
            }
        }
        updateAudio(throttleSum / 2, activitySum, false);

        renderFrame();
        if (hudFrame % profile.hudInterval === 0) drawHud();
        emitState(false);
    }

    // ── Слушатели и первый кадр ───────────────────────────────────────────────
    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(onResize);
        try { resizeObserver.observe(canvas); } catch (e) { /* не критично */ }
    }

    resize();
    input.poll(0);
    placePlayersOnGrid();
    // При старте сразу рисуем HUD, не дожидаясь hudInterval.
    drawHud();
    emitState(true);
    lastTime = performance.now();
    animate();

    // ── Отладочное API (только при ?duoDebug=1) ────────────────────────────────
    const debug = {
        getState() {
            return {
                phase, layout, simTimeMs, countdownRemaining, finishGraceRemaining, winner,
                trackId: course.id, difficultyId: difficulty.id, lengthM: course.lengthM,
                announcement: announcement ? { ...announcement } : null,
                players: players.map(p => ({
                    index: p.index,
                    pos: p.drone.position.toArray(),
                    vel: p.drone.velocity.toArray(),
                    yaw: p.drone.rotation.y,
                    rollAngle: p.drone.rotation.z,
                    rollActive: p.rollActive,
                    alignLockRemaining: p.alignLockRemaining,
                    headingYaw: p.headingYaw ?? course.startYaw,
                    trackS: p.trackS ?? course.startV,
                    health: p.drone.health,
                    battery: p.drone.battery,
                    propDamage: [...p.drone.propDamage],
                    invulnerable: p.drone.invulnerable,
                    crashed: p.drone.isCrashed,
                    next: p.nextCheckpointIndex,
                    finished: p.finished,
                    finishTimeMs: p.finishTimeMs,
                    rank: p.rank,
                    timerMs: p.timerMs,
                    respawnRemainingMs: p.respawnRemainingMs,
                    lastRespawn: { ...p.lastRespawn },
                    mark: p.marker.position.toArray(),
                })),
                pads: input.getSnapshot(),
            };
        },
        placePlayer(index, patch = {}) {
            const p = players[index];
            if (!p) return false;
            const cur = p.drone.position;
            p.drone.resetAt(
                { x: patch.x ?? cur.x, y: patch.y ?? cur.y, z: patch.z ?? cur.z },
                new THREE.Euler(0, patch.yaw ?? course.startYaw, 0, 'YXZ'),
            );
            p.drone.velocity.set(patch.vx ?? 0, patch.vy ?? 0, patch.vz ?? 0);
            p.prevPosition.copy(p.drone.position);
            p.crashed = false;
            p.respawnRemainingMs = 0;
            p.rollActive = false;
            p.rollElapsed = 0;
            p.alignLockRemaining = 0;
            if (typeof patch.nextCheckpoint === 'number') {
                p.nextCheckpointIndex = Math.max(0, Math.min(course.checkpoints.length, patch.nextCheckpoint));
                if (patch.respawn) p.lastRespawn = { ...patch.respawn };
                refreshMarker(p);
            }
            p.camReady = false;
            syncVisual(p);
            updateCamera(p, 0, true);
            return true;
        },
    };

    return {
        startCountdown,
        finishRace,
        setLayout,
        returnToWaiting: pauseIntoWaiting,
        dispose() {
            if (disposed) return;
            disposed = true;
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
            window.removeEventListener('resize', onResize);
            window.removeEventListener('orientationchange', onResize);
            if (resizeObserver) {
                try { resizeObserver.disconnect(); } catch (e) { /* ignore */ }
                resizeObserver = null;
            }
            disposeAudio();
            for (const player of players) {
                try { player.drone.dispose(); } catch (e) { /* ignore */ }
            }
            scene.traverse(obj => {
                if (obj.geometry) obj.geometry.dispose();
                const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
                for (const m of mats) {
                    if (m.map) m.map.dispose();
                    m.dispose();
                }
            });
            renderer.dispose();
            try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
        },
        getDebugApi() { return config.debug ? debug : null; },
    };
}
