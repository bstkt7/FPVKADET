// ══════════════════════════════════════════════════════════════════════════════
//  АКАДЕМИЯ FPV — 3D-сцена обучения для детей
// ══════════════════════════════════════════════════════════════════════════════
//
//  Что здесь происходит:
//   • Дрон показан ОТ ТРЕТЬЕГО ЛИЦА на тренировочном поле.
//   • Каждый урок имеет циклическую («туда-сюда») анимацию: например, на уроке
//     «ТАНГАЖ» дрон сам качает носом вниз-вверх и летит вперёд-назад, а рядом
//     вращается дуга-стрелка, показывающая ось вращения.
//   • Фаза 'demo' — смотрим анимацию, фаза 'try' — ребёнок повторяет сам
//     (клавиатура / геймпад / FPV-пульт), с ограничением по осям урока.
//   • Последний урок — свободный полёт сквозь кольца.
//   • Озвучка: AcademyVoice (см. ./voice.js)
//
//  Сцены/анимации полностью независимы от боевого движка (engine.js), чтобы
//  детский режим нельзя было «сломать» физикой или крашем.
// ══════════════════════════════════════════════════════════════════════════════

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createSky } from '../environment/sky.js';
import { makeTextSprite } from '../environment/textSprite.js';
import { ACADEMY_LESSONS, DRONE_PARTS } from './lessons.js';
import { AcademyInput, setAcademyControllerType } from './input.js';
import { AcademyVoice } from './voice.js';

const UP = new THREE.Vector3(0, 1, 0);
const DEG = THREE.MathUtils.radToDeg;
const BASE = new THREE.Vector3(0, 3, 8);        // «сцена» демонстраций (x, высота, z)
const ARENA = { x: 40, zNear: 22, zFar: -64, yMax: 38 };
const RING_RADIUS = 2.4;
const RING_SPEC = [
    { x: 0, y: 3.2, z: -2 },
    { x: 4, y: 5.2, z: -14 },
    { x: -4, y: 2.6, z: -26 },
    { x: 1, y: 6.4, z: -38 },
    { x: 0, y: 3.0, z: -50 },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// Переиспользуемые векторы: в кадре не создаём мусор для сборщика
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();

// ── Мелкие утилиты ────────────────────────────────────────────────────────────
//  roundRectPath/makeTextSprite живут в общем модуле environment/textSprite.js
//  (тот же вид табличек используют кольца в боевом режиме).

/** Текстура «шахматка» для земли — по ней хорошо видно движение */
function makeCheckerTexture() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#7fb45c';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#93c96c';
    ctx.fillRect(0, 0, S / 2, S / 2);
    ctx.fillRect(S / 2, S / 2, S / 2, S / 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, S - 2, S - 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(50, 50);
    tex.anisotropy = 4;
    return tex;
}

/** Стрелка (направление движения): по умолчанию смотрит вверх (+Y) */
function makeArrow(color) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false });
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.05, 8), mat);
    shaft.position.y = 0.52;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 10), mat);
    head.position.y = 1.26;
    g.add(shaft, head);
    g.renderOrder = 15;
    return g;
}

// ══════════════════════════════════════════════════════════════════════════════
export class AcademyStage {
    constructor(canvas, opts = {}) {
        this.canvas = canvas;
        this.disposed = false;

        this.onEvent = opts.onEvent || (() => { });
        this.onHighlight = opts.onHighlight || (() => { });
        this.onPractice = opts.onPractice || (() => { });

        // ── Состояние занятия ────────────────────────────────────────────────
        this.lessonIndex = 0;
        this.lesson = ACADEMY_LESSONS[0];
        this.phase = 'demo';            // 'demo' (смотрим) | 'try' (повторяем)
        this.flightMode = 'angle';      // 'angle' | 'acro' (урок про режимы)
        this.modePhase = 'angle';
        this.t = 0;
        this.time = 0;

        // ── Поза дрона ───────────────────────────────────────────────────────
        this.pos = BASE.clone();
        this.attitude = { pitch: 0, roll: 0, yaw: 0 };   // pitch>0 — нос вниз, roll>0 — вправо
        this.velocity = new THREE.Vector3();
        this.visVel = new THREE.Vector3();
        this.throttleVis = 0.5;
        this.demoStick = { lx: 0, ly: 0, rx: 0, ry: 0, throttle: 0.5 };
        this.practiceDone = false;
        this._hoverY = 3.4;
        this._lastPart = -1;
        this._prevYaw = 0;

        this.input = new AcademyInput();
        this.voice = new AcademyVoice({ volume: 0.9 });

        // ── Рендерер ─────────────────────────────────────────────────────────
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        this.renderer.setClearColor(0x9fd8ff);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.Fog(0xcfe6f7, 90, 430);
        this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1600);
        this.camPos = new THREE.Vector3();
        this.camLook = new THREE.Vector3();
        this._w = 0; this._h = 0; this._dpr = 0;

        // ── Оптимизация: адаптивное разрешение и переиспользуемые векторы ──
        this._maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);
        this._qualityStep = 0;
        this._lowFpsStreak = 0;
        this._fpsAcc = 0; this._fpsFrames = 0;
        this._prevPos = new THREE.Vector3();
        this._tmpOff = new THREE.Vector3();
        this._tmpLook = new THREE.Vector3();
        this._tmpPos = new THREE.Vector3();
        this._camDesired = { pos: this._tmpPos, look: this._tmpLook };

        this._buildField();
        this._buildDrone();
        this._buildHelpers();
        this._buildRings();
        this._buildTrail();

        this._placeAtStart('demo');
        this._resetPracticeRun();
        this._snapCamera();
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  ПОСТРОЕНИЕ СЦЕНЫ
    // ══════════════════════════════════════════════════════════════════════════

    _buildField() {
        this.scene.add(createSky({ weather: 'clear', quality: 'medium' }));

        // Свет
        this.scene.add(new THREE.AmbientLight(0xdff0ff, 0.9));
        const hemi = new THREE.HemisphereLight(0xbfe6ff, 0x6f9a4a, 0.85);
        this.scene.add(hemi);

        const sun = new THREE.DirectionalLight(0xfff4e0, 1.7);
        sun.position.set(26, 42, 20);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.bias = -0.0015;
        const sc = sun.shadow.camera;
        sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 160;
        sc.updateProjectionMatrix();
        this.sun = sun;
        this.sunTarget = new THREE.Object3D();
        this.scene.add(sun, this.sunTarget);
        sun.target = this.sunTarget;

        // Земля
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(600, 600),
            new THREE.MeshLambertMaterial({ map: makeCheckerTexture() })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        this.scene.add(ground);

        // Стартовая площадка
        const pad = new THREE.Mesh(
            new THREE.CircleGeometry(7, 48),
            new THREE.MeshLambertMaterial({ color: 0x2c4a63 })
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(0, 0.015, BASE.z);
        pad.receiveShadow = true;
        this.scene.add(pad);

        const padRing = new THREE.Mesh(
            new THREE.RingGeometry(6.6, 7.05, 56),
            new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.85 })
        );
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.set(0, 0.03, BASE.z);
        this.scene.add(padRing);

        // Надпись «СТАРТ» на земле
        const txt = document.createElement('canvas');
        txt.width = 512; txt.height = 128;
        const tctx = txt.getContext('2d');
        tctx.font = 'bold 92px "DM Sans", "Segoe UI", sans-serif';
        tctx.textAlign = 'center';
        tctx.textBaseline = 'middle';
        tctx.fillStyle = 'rgba(235,250,255,0.9)';
        tctx.fillText('СТАРТ', 256, 68);
        const ttex = new THREE.CanvasTexture(txt);
        ttex.colorSpace = THREE.SRGBColorSpace;
        const label = new THREE.Mesh(
            new THREE.PlaneGeometry(9, 2.25),
            new THREE.MeshBasicMaterial({ map: ttex, transparent: true, depthWrite: false })
        );
        label.rotation.x = -Math.PI / 2;
        label.position.set(0, 0.05, BASE.z + 2.4);
        this.scene.add(label);

        // Конусы вдоль «взлётной полосы» — помогают чувствовать движение
        const coneMat = new THREE.MeshLambertMaterial({ color: 0xff7a1a });
        const coneGeo = new THREE.ConeGeometry(0.38, 0.95, 10);
        for (let i = 0; i < 9; i++) {
            for (const sx of [-9, 9]) {
                const cone = new THREE.Mesh(coneGeo, coneMat);
                cone.position.set(sx, 0.48, BASE.z - 6 - i * 7);
                cone.castShadow = true;
                this.scene.add(cone);
            }
        }

        // Стартовые ворота-арка
        const poleMat = new THREE.MeshLambertMaterial({ color: 0xdfe9f2 });
        const poleGeo = new THREE.CylinderGeometry(0.22, 0.22, 7.5, 10);
        for (const sx of [-6.5, 6.5]) {
            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.set(sx, 3.75, BASE.z - 3);
            pole.castShadow = true;
            this.scene.add(pole);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.55, 0.55), new THREE.MeshLambertMaterial({ color: 0x00e664 }));
        beam.position.set(0, 7.4, BASE.z - 3);
        beam.castShadow = true;
        this.scene.add(beam);
        const banner = makeTextSprite('FPV КАДЕТ', '#0b1a10', 'rgba(0,230,100,0.95)', 0.95);
        banner.position.set(0, 6.4, BASE.z - 3);
        this.scene.add(banner);

        // Флажки по краям поля
        const flagGeo = new THREE.PlaneGeometry(1.6, 0.9);
        for (let i = 0; i < 6; i++) {
            const z = 14 - i * 13;
            for (const sx of [-22, 22]) {
                const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.5, 6), poleMat);
                mast.position.set(sx, 2.75, z);
                const col = i % 2 === 0 ? 0x38b6ff : 0xffd23f;
                const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide }));
                flag.position.set(sx + 0.85, 4.7, z);
                flag.rotation.y = sx < 0 ? 0 : Math.PI;
                this.scene.add(mast, flag);
            }
        }
    }

    _buildDrone() {
        const group = new THREE.Group();
        group.rotation.order = 'YXZ';
        this.scene.add(group);
        this.drone = { group, ready: false };
        this.propellers = [];

        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        loader.load('/assets/models/quad_opt.glb', (gltf) => {
            if (this.disposed) return;
            const model = gltf.scene;
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const s = 2.2 / Math.max(size.x, size.y, size.z, 0.001);
            model.scale.setScalar(s);
            box.setFromObject(model);
            model.position.sub(box.getCenter(new THREE.Vector3()));   // вращаем вокруг центра
            model.traverse(o => { if (o.isMesh) o.castShadow = true; });
            group.add(model);
            this._registerProps(model);
            this._recomputeAnchors();   // важно: до добавления носового указателя
            this._afterModel();
        }, undefined, () => {
            if (this.disposed) return;
            const fb = this._makeFallbackDrone();
            group.add(fb);
            this._registerProps(fb);
            this._recomputeAnchors();
            this._afterModel();
        });
    }

    _registerProps(root) {
        const propNames = ['polySurface270', 'polySurface271', 'polySurface272', 'polySurface273'];
        const dirs = [1, -1, -1, 1];
        root.traverse(child => {
            const idx = propNames.indexOf(child.name);
            if (idx !== -1) this.propellers.push({ obj: child, dir: dirs[idx] });
        });
    }

    _makeFallbackDrone() {
        const root = new THREE.Group();
        const armLen = 0.85, propR = 0.34, propH = 0.02, motorH = 0.12;
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x24262b });
        const armMat = new THREE.MeshLambertMaterial({ color: 0x33363d });
        const motorMat = new THREE.MeshLambertMaterial({ color: 0x60646d });
        const propA = new THREE.MeshLambertMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.85 });
        const propB = new THREE.MeshLambertMaterial({ color: 0xa8a8a8, transparent: true, opacity: 0.85 });

        root.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), bodyMat));

        const armGeo = new THREE.BoxGeometry(armLen * 2, 0.06, 0.1);
        for (const ry of [Math.PI / 4, -Math.PI / 4]) {
            const arm = new THREE.Mesh(armGeo, armMat);
            arm.rotation.y = ry;
            root.add(arm);
        }

        const spots = [
            { x: -armLen, z: -armLen, dir: 1, mat: propA }, { x: armLen, z: -armLen, dir: -1, mat: propB },
            { x: -armLen, z: armLen, dir: -1, mat: propB }, { x: armLen, z: armLen, dir: 1, mat: propA },
        ];
        for (const sp of spots) {
            const mg = new THREE.Group();
            mg.position.set(sp.x, 0, sp.z);
            const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, motorH, 10), motorMat);
            motor.castShadow = true;
            mg.add(motor);
            const sg = new THREE.Group();
            sg.position.y = motorH / 2 + propH / 2 + 0.01;
            sg.add(new THREE.Mesh(new THREE.CylinderGeometry(propR, propR, propH, 12), sp.mat));
            for (let b = 0; b < 2; b++) {
                const blade = new THREE.Mesh(new THREE.BoxGeometry(propR * 1.85, propH * 1.2, propR * 0.22), sp.mat);
                blade.rotation.y = b * Math.PI / 2;
                sg.add(blade);
            }
            mg.add(sg);
            root.add(mg);
            this.propellers.push({ obj: sg, dir: sp.dir });
        }
        return root;
    }

    /** Вызывается, когда модель дрона готова */
    _afterModel() {
        this.drone.ready = true;

        // Носовой указатель (зелёный) и «хвост» (красный) — чтобы дети видели,
        // куда дрон смотрит.
        const noseMat = new THREE.MeshLambertMaterial({ color: 0x00ff88, emissive: 0x00aa55 });
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 8), noseMat);
        nose.rotation.x = -Math.PI / 2;
        nose.position.set(0, 0.02, -1.15);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.1), new THREE.MeshLambertMaterial({ color: 0xff3c3c, emissive: 0x881111 }));
        tail.position.set(0, 0.06, 1.1);
        this.drone.group.add(nose, tail);

        this._buildPartMarkers();
    }

    _recomputeAnchors() {
        const box = new THREE.Box3().setFromObject(this.drone.group);
        const size = box.getSize(new THREE.Vector3());
        const hx = Math.max(0.4, size.x / 2), hy = Math.max(0.12, size.y / 2), hz = Math.max(0.4, size.z / 2);
        const m = 0.93;
        this.anchors = {
            motors: [
                new THREE.Vector3(-hx * m, -hy * 0.2, -hz * m), new THREE.Vector3(hx * m, -hy * 0.2, -hz * m),
                new THREE.Vector3(-hx * m, -hy * 0.2, hz * m), new THREE.Vector3(hx * m, -hy * 0.2, hz * m),
            ],
            props: [
                new THREE.Vector3(-hx * m, hy * 1.1, -hz * m), new THREE.Vector3(hx * m, hy * 1.1, -hz * m),
                new THREE.Vector3(-hx * m, hy * 1.1, hz * m), new THREE.Vector3(hx * m, hy * 1.1, hz * m),
            ],
            camera: [new THREE.Vector3(0, -hy * 0.1, -hz * 1.05)],
            battery: [new THREE.Vector3(0, hy * 0.95, hz * 0.3)],
            frame: [new THREE.Vector3(0, -hy * 1.15, 0)],
            antenna: [new THREE.Vector3(0, hy * 1.15, hz * 0.9)],
        };
    }

    /** Кольца-подсветки для урока «части дрона» */
    _buildPartMarkers() {
        this.partMarkers = DRONE_PARTS.map(part => {
            const anchors = this.anchors[part.anchor] || [new THREE.Vector3()];
            const g = new THREE.Group();
            const mat = new THREE.MeshBasicMaterial({ color: 0x00ff9c, transparent: true, opacity: 0.9, depthTest: false });
            const geo = new THREE.TorusGeometry(0.34, 0.045, 6, 22);
            for (const p of anchors) {
                const ring = new THREE.Mesh(geo, mat);
                ring.rotation.x = Math.PI / 2;
                ring.position.copy(p);
                ring.renderOrder = 12;
                g.add(ring);
            }
            const label = makeTextSprite(part.icon + ' ' + part.label, '#eafff2', 'rgba(0,40,20,0.85)', 0.55);
            label.position.copy(anchors[0]).add(new THREE.Vector3(0, 1.15, 0));
            g.add(label);
            g.visible = false;
            this.drone.group.add(g);
            return { group: g, mat, label };
        });
    }

    _hidePartMarkers() {
        if (!this.partMarkers) return;
        for (const mk of this.partMarkers) mk.group.visible = false;
        this._lastPart = -1;
    }

    _showPartHighlight(idx) {
        if (!this.partMarkers) return;
        this.partMarkers.forEach((mk, i) => { mk.group.visible = i === idx; });
    }

    // ── Ось вращения: стержень + дуга со стрелкой + табличка ──────────────────

    _buildHelpers() {
        this.helperGroup = new THREE.Group();
        this.scene.add(this.helperGroup);

        const rod = (color, axis) => {
            const g = new THREE.Group();
            const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthTest: false });
            const len = 3.4;
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 6), mat);
            g.add(body);
            for (const s of [-1, 1]) {
                const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 8), mat);
                tip.position.y = s * (len / 2 + 0.1);
                if (s < 0) tip.rotation.z = Math.PI;
                g.add(tip);
            }
            // ось стержня: X (поперечная), Y (вертикальная), Z (продольная)
            if (axis === 'x') g.rotation.z = Math.PI / 2;
            if (axis === 'z') g.rotation.x = Math.PI / 2;
            g.renderOrder = 12;
            return g;
        };

        const arc = (color, plane) => {
            const root = new THREE.Group();
            const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false });
            const R = 1.75, SPAN = Math.PI * 1.25;
            const spin = new THREE.Group();
            const torus = new THREE.Mesh(new THREE.TorusGeometry(R, 0.05, 8, 40, SPAN), mat);
            spin.add(torus);
            const head = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 10), mat);
            head.position.set(Math.cos(SPAN) * R, Math.sin(SPAN) * R, 0);
            head.rotation.z = SPAN;
            spin.add(head);
            root.add(spin);
            // плоскость дуги: 'xy' (крен), 'yz' (тангаж), 'xz' (рыскание)
            if (plane === 'yz') root.rotation.y = -Math.PI / 2;
            if (plane === 'xz') root.rotation.x = Math.PI / 2;
            root.renderOrder = 12;
            return { root, spin };
        };

        this.rods = {
            pitch: rod(0x38b6ff, 'x'),
            roll: rod(0xff7cc8, 'z'),
            yaw: rod(0xb392f0, 'y'),
            throttle: rod(0x00e664, 'y'),
        };
        for (const key of Object.keys(this.rods)) {
            this.rods[key].visible = false;
            this.helperGroup.add(this.rods[key]);
        }

        this.arcs = {
            pitch: arc(0x38b6ff, 'yz'),
            roll: arc(0xff7cc8, 'xy'),
            yaw: arc(0xb392f0, 'xz'),
        };
        for (const key of Object.keys(this.arcs)) {
            this.arcs[key].root.visible = false;
            this.helperGroup.add(this.arcs[key].root);
        }

        this.axisLabels = {
            pitch: makeTextSprite('ТАНГАЖ — НАКЛОН НОСА', '#dff0ff', 'rgba(6,28,48,0.86)', 0.5),
            roll: makeTextSprite('КРЕН — НАКЛОН В СТОРОНУ', '#ffe6f5', 'rgba(48,6,34,0.86)', 0.5),
            yaw: makeTextSprite('РЫСКАНИЕ — ПОВОРОТ', '#efe6ff', 'rgba(30,12,52,0.86)', 0.5),
            throttle: makeTextSprite('ГАЗ — ВЫСОТА ПОЛЁТА', '#e2ffe9', 'rgba(4,40,20,0.86)', 0.5),
        };
        for (const key of Object.keys(this.axisLabels)) {
            const sp = this.axisLabels[key];
            sp.position.set(0, 2.15, 0);
            sp.visible = false;
            this.helperGroup.add(sp);
        }

        // Стрелка направления движения
        this.motionArrow = makeArrow(0x00ff88);
        this.motionArrow.visible = false;
        this.scene.add(this.motionArrow);
    }

    _buildRings() {
        const mat = () => new THREE.MeshLambertMaterial({ color: 0x39d9ff, emissive: 0x0a4a66, emissiveIntensity: 1 });
        const geo = new THREE.TorusGeometry(RING_RADIUS, 0.17, 10, 36);
        this.rings = RING_SPEC.map((spec, i) => {
            const mesh = new THREE.Mesh(geo, mat());
            mesh.position.set(spec.x, spec.y, spec.z);
            mesh.castShadow = true;
            this.scene.add(mesh);
            const num = makeTextSprite(String(i + 1), '#eaffff', 'rgba(8,32,44,0.8)', 0.7);
            num.position.set(spec.x, spec.y + RING_RADIUS + 1.0, spec.z);
            this.scene.add(num);
            return { mesh, num, pos: new THREE.Vector3(spec.x, spec.y, spec.z), passed: false, pop: 0, phase: i * 1.3 };
        });
    }

    _resetRings() {
        for (const r of this.rings) {
            r.passed = false;
            r.pop = 0;
            r.mesh.scale.setScalar(1);
            r.mesh.material.color.set(0x39d9ff);
            r.mesh.material.emissive.set(0x0a4a66);
        }
    }

    _buildTrail() {
        const MAX = 220;
        this._trailMax = MAX;
        this._trailPts = [];
        this._trailT = 0;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
        geo.setDrawRange(0, 0);
        this.trail = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x00e664, transparent: true, opacity: 0.7 }));
        this.trail.frustumCulled = false;
        this.trail.visible = false;
        this.scene.add(this.trail);
    }

    _clearTrail() {
        if (!this.trail) return;
        this._trailPts.length = 0;
        this.trail.geometry.setDrawRange(0, 0);
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  ПУБЛИЧНОЕ API
    // ══════════════════════════════════════════════════════════════════════════

    setLesson(index) {
        const idx = Math.round(clamp(index, 0, ACADEMY_LESSONS.length - 1));
        this.lessonIndex = idx;
        this.lesson = ACADEMY_LESSONS[idx];
        this.t = 0;
        this._prevYaw = 0;
        this._stickFocus = (this.lesson.axes || [])[0] || null;
        this.modePhase = 'angle';
        this.flightMode = 'angle';
        this.phase = this.lesson.startInTry ? 'try' : 'demo';
        this._hidePartMarkers();
        this._clearTrail();
        this._placeAtStart(this.phase);
        this._resetPracticeRun();
        this._snapCamera();
        this.onPractice({ progress: 0, done: false, label: this.lesson.practice?.text || '', rings: 0 });

        // озвучка урока
        this.voice.onLessonPhase(this.lesson.id, this.phase);

        return this.phase;
    }

    setPhase(phase) {
        if (phase === this.phase) return;
        this.phase = phase;
        this.t = 0;
        this._clearTrail();
        this._hidePartMarkers();
        if (phase === 'try') {
            this._placeAtStart('try');
            this.input.reset();
            this._resetPracticeRun();
            if (this.lesson.practice?.type === 'rings') this._resetRings();
        } else {
            this._placeAtStart('demo');
        }
        this._snapCamera();

        // озвучка фазы
        this.voice.onLessonPhase(this.lesson.id, phase);
    }

    setFlightMode(mode) {
        this.flightMode = mode === 'acro' ? 'acro' : 'angle';
    }

    /** Отдать управление (финальный экран курса): дрон плавно садится сам */
    idle() {
        this.input.reset();
    }

    /**
     * Настройки управления, общие с боевым режимом: тип контроллера
     * (геймпад / FPV-пульт) и инверсия тангажа.
     */
    configureInput({ controllerType, invertPitch } = {}) {
        setAcademyControllerType(controllerType);
        this.input.setInvertPitch(invertPitch);
    }

    /** Вернуть дрон на старт (кнопка «Ещё раз», клавиша R) */
    restart() {
        this.t = 0;                    // демонстрация начинается сначала
        this._hidePartMarkers();
        this._placeAtStart(this.phase);
        this._clearTrail();
        this._resetPracticeRun();
        if (this.lesson.practice?.type === 'rings') this._resetRings();
        this.input.reset();
        this._snapCamera();

        // озвучка с начала текущей фазы
        this.voice.onLessonPhase(this.lesson.id, this.phase);
    }

    /**
     * Разблокировать аудио (вызывать из UI при первом клике / «Начать»).
     * Браузеры блокируют autoplay до user-gesture.
     */
    unlockAudio() {
        this.voice.unlock();
    }

    /** Вкл/выкл озвучку */
    setVoiceEnabled(v) {
        this.voice.setEnabled(v);
    }

    /** Громкость 0..1 */
    setVoiceVolume(v) {
        this.voice.setVolume(v);
    }

    /** Показатели стиков для схемы пульта (значения -1..1) */
    getSticks() {
        const d = this.demoStick;
        return { lx: d.lx, ly: d.ly, rx: d.rx, ry: d.ry, throttle: d.throttle };
    }

    /** Телеметрия для панели справа */
    getReadout() {
        let yawDeg = DEG(this.attitude.yaw) % 360;
        if (yawDeg > 180) yawDeg -= 360;
        if (yawDeg < -180) yawDeg += 360;
        return {
            pitchDeg: DEG(this.attitude.pitch),      // >0 — нос вниз
            rollDeg: DEG(this.attitude.roll),        // >0 — вправо
            headingDeg: (yawDeg + 360) % 360,
            throttlePct: Math.round(this.throttleVis * 100),
            alt: Math.max(0, this.pos.y),
            speed: this.visVel.length(),
            modePhase: this.phase === 'try' ? this.flightMode : this.modePhase,
            flightMode: this.flightMode,
            air: this.pos.y > 0.45,
            padName: this.input.padName,
            gamepad: this.input.gamepad,
            ready: this.drone.ready,
            focus: this._currentFocus(),
        };
    }

    /** Какую ось сейчас подсвечивать на схеме стиков */
    _currentFocus() {
        const axes = this.lesson.axes || [];
        if (this.lesson.anim === 'sticks') return this._stickFocus || null;
        if (this.lesson.anim === 'intro') return null;   // знакомство — без подсветки осей
        return axes.length === 1 ? axes[0] : null;
    }

    start() {
        if (this._raf) return;
        this._last = performance.now();
        const loop = () => {
            if (this.disposed) return;
            this._raf = requestAnimationFrame(loop);
            const now = performance.now();
            const dt = Math.min((now - this._last) / 1000, 0.05);
            this._last = now;
            this.step(dt);
        };
        this._raf = requestAnimationFrame(loop);
    }

    stop() {
        if (this._raf) {
            cancelAnimationFrame(this._raf);
            this._raf = null;
        }
    }

    step(dt) {
        this.t += dt;
        this.time += dt;
        this._resize();

        const live = this.input.update();
        this._prevPos.copy(this.pos);

        if (this.phase === 'try') this._updateFly(dt, live);
        else this._updateDemo(dt);

        // скорость «для глаз» — по фактическому перемещению
        _tmpC.copy(this.pos).sub(this._prevPos).divideScalar(Math.max(dt, 1e-4));
        this.visVel.lerp(_tmpC, 0.25);

        this._applyPose(dt);
        this._updateStickDisplay();
        this._updateHelpers();
        this._updateMotionArrow();
        this._updateTrail(dt);
        this._updateRings(dt);
        this._updateCamera(dt);
        this._updateSun();
        if (this.phase === 'try') this._evalPractice(dt);

        // ── Авто-подстройка качества: если кадры «просели» — снижаем разрешение ──
        this._fpsAcc += dt;
        this._fpsFrames++;
        if (this._fpsAcc >= 1.0) {
            const fps = this._fpsFrames / this._fpsAcc;
            this._fpsAcc = 0;
            this._fpsFrames = 0;
            this._adaptQuality(fps);
        }

        this.renderer.render(this.scene, this.camera);
    }

    /**
     * Плавное снижение разрешения на слабых машинах.
     * Срабатывает только после прогрева и по двум «просевшим» секундам подряд,
     * чтобы не реагировать на разовый икк или на 30-Гц монитор с vsync.
     */
    _adaptQuality(fps) {
        if (this.time < 3 || this._qualityStep >= 2) return;
        if (fps >= 45) { this._lowFpsStreak = 0; return; }
        this._lowFpsStreak += 1;
        if (this._lowFpsStreak < 2) return;
        this._lowFpsStreak = 0;
        this._qualityStep++;
        this._maxDpr = this._qualityStep === 1 ? 1.0 : 0.75;
        this._dpr = 0;   // заставит _resize пересчитать размер буфера
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  ДЕМОНСТРАЦИЯ (циклические анимации «туда-сюда»)
    // ══════════════════════════════════════════════════════════════════════════

    _updateDemo(dt) {
        const anim = this.lesson.anim;
        const T = this.t;
        const TAU = Math.PI * 2;
        let thr = 0.5;
        let lx = 0, ly = 0, rx = 0, ry = 0;

        // сброс позы — каждая анимация задаёт её заново
        this.pos.copy(BASE);
        this.attitude.pitch = 0;
        this.attitude.roll = 0;
        this.attitude.yaw = 0;
        this.velocity.set(0, 0, 0);

        switch (anim) {
            // ── Знакомство: висит и медленно поворачивается, подсвечиваем части ──
            case 'intro': {
                const sway = Math.sin(T * 0.28);
                this.attitude.yaw = sway * 0.95;
                this.attitude.pitch = 0.05 * Math.sin(T * 1.3);
                this.attitude.roll = 0.04 * Math.sin(T * 1.05);
                this.pos.y = BASE.y + 0.3 * Math.sin(T * 0.9);
                thr = 0.5 + 0.03 * Math.sin(T * 0.9);
                lx = sway * 0.45;
                ly = thr * 2 - 1;
                if (this.partMarkers) {
                    const idx = Math.floor(T / 3.4) % DRONE_PARTS.length;
                    if (idx !== this._lastPart) {
                        this._lastPart = idx;
                        this._showPartHighlight(idx);
                        this.onHighlight(idx);
                    }
                    const pulse = 0.55 + 0.45 * Math.sin(T * 3.2);
                    const mk = this.partMarkers[idx];
                    if (mk) mk.mat.opacity = pulse;
                }
                break;
            }

            // ── Стики: по очереди показываем каждую ось и реакцию дрона ─────────
            case 'sticks': {
                const SUB = 2.8, CYC = SUB * 4;
                const p = T % CYC;
                const idx = Math.min(3, Math.floor(p / SUB));
                const u = (p % SUB) / SUB;
                const s = Math.sin(u * TAU);
                this.pos.y = BASE.y;
                thr = 0.5;
                switch (idx) {
                    case 0:   // газ
                        this.pos.y = BASE.y + s * 1.3;
                        thr = 0.5 + 0.36 * s;
                        ly = s * 0.9;
                        this.attitude.pitch = 0.05 * s;
                        break;
                    case 1:   // рыскание
                        this.attitude.yaw = s * 0.95;
                        lx = s * 0.9;
                        ly = 0.06;
                        break;
                    case 2:   // тангаж
                        this.attitude.pitch = 0.42 * s;
                        this.pos.z = BASE.z - 6 * (1 - Math.cos(u * TAU));
                        ry = s * 0.9;
                        break;
                    default:  // крен
                        this.attitude.roll = 0.4 * s;
                        this.pos.x = BASE.x + 4 * (1 - Math.cos(u * TAU));
                        rx = s * 0.9;
                        break;
                }
                this._stickFocus = ['throttle', 'yaw', 'pitch', 'roll'][idx];
                break;
            }

            // ── Газ: вверх-вниз ────────────────────────────────────────────────
            case 'throttle': {
                const u = (T % 6) / 6;
                const s = Math.sin(u * TAU);
                this.pos.y = BASE.y + 1.7 * s;
                this.pos.x = BASE.x + 0.25 * Math.sin(u * TAU * 2);
                thr = 0.5 + 0.42 * s;
                ly = s * 0.9;
                this.attitude.pitch = 0.05 * s;
                this.attitude.roll = 0.03 * Math.sin(u * TAU * 2);
                break;
            }

            // ── Рыскание: поворот влево-вправо ─────────────────────────────────
            case 'yaw': {
                const u = (T % 6.5) / 6.5;
                const s = Math.sin(u * TAU);
                this.attitude.yaw = s * 1.0;
                this.pos.y = BASE.y + 0.15 * Math.sin(u * TAU * 2);
                lx = s * 0.9;
                ly = 0.05;
                break;
            }

            // ── Тангаж: нос вниз — вперёд, нос вверх — назад ───────────────────
            case 'pitch': {
                const u = (T % 7) / 7;
                const s = Math.sin(u * TAU);
                this.attitude.pitch = 0.5 * s;
                this.pos.z = BASE.z - 9 * (1 - Math.cos(u * TAU));
                this.pos.y = BASE.y + 0.18 * Math.abs(s);
                ry = s * 0.9;
                ly = 0.08;
                break;
            }

            // ── Крен: наклон в сторону и полёт боком ───────────────────────────
            case 'roll': {
                const u = (T % 7) / 7;
                const s = Math.sin(u * TAU);
                this.attitude.roll = 0.45 * s;
                this.pos.x = BASE.x + 5 * (1 - Math.cos(u * TAU));
                this.pos.y = BASE.y + 0.14 * Math.abs(s);
                rx = s * 0.9;
                ly = 0.08;
                break;
            }

            // ── Всё вместе: «восьмёрка» ────────────────────────────────────────
            case 'combined': {
                const th = (T % 15) / 15 * TAU;
                const A = 9, B = 6;
                this.pos.x = A * Math.sin(th);
                this.pos.z = BASE.z - B * Math.sin(2 * th);
                this.pos.y = BASE.y + 1.1 * Math.sin(th * 2 + 0.6);

                const dx = A * Math.cos(th);
                const dz = -2 * B * Math.cos(2 * th);
                const spd = Math.hypot(dx, dz);
                const desired = Math.atan2(-dx, -dz);      // forward = (-sinψ, -cosψ)
                this.attitude.yaw = desired;

                let dyaw = desired - (this._prevYaw ?? desired);
                while (dyaw > Math.PI) dyaw -= TAU;
                while (dyaw < -Math.PI) dyaw += TAU;
                this._prevYaw = desired;

                this.attitude.pitch = 0.24 * clamp(spd / 22, 0, 1);
                this.attitude.roll = clamp(-dyaw * 9, -0.35, 0.35);
                thr = 0.55 + 0.05 * Math.sin(th * 2);
                rx = clamp(dyaw * 7, -0.8, 0.8);
                ry = clamp(spd / 24, 0, 0.8);
                ly = 0.1;
                break;
            }

            // ── Режимы ANGLE / ACRO ────────────────────────────────────────────
            case 'modes': {
                const HALF = 7;
                const cyc = T % (HALF * 2);
                const acro = cyc >= HALF;
                const u = (cyc % HALF) / HALF;
                this.modePhase = acro ? 'acro' : 'angle';
                let pitch = 0;
                if (u < 0.32) { ry = u / 0.32; pitch = 0.45 * ry; }
                else if (u < 0.5) { ry = 1; pitch = 0.45; }
                else if (!acro) { ry = 0; pitch = 0.45 * Math.max(0, 1 - (u - 0.5) / 0.3); }   // сам выровнялся
                else if (u < 0.82) { ry = 0; pitch = 0.45; }                                    // держит наклон
                else { ry = -(u - 0.82) / 0.18; pitch = 0.45 * (1 - (u - 0.82) / 0.18); }        // выравнивает сам пилот
                this.attitude.pitch = clamp(pitch, -0.5, 0.5);
                this.pos.z = BASE.z - 9 * (this.attitude.pitch / 0.45);
                this.pos.y = BASE.y + 0.1 * Math.sin(T * 0.8);
                this.attitude.yaw = 0.12 * Math.sin(T * 0.5);
                thr = 0.52;
                ly = 0.08;
                break;
            }

            // ── Безопасность: взлёт — висение — посадка — стоп ─────────────────
            case 'safety': {
                const CYC = 17;
                const u = (T % CYC) / CYC;
                // [доля цикла, высота центра дрона (0.30 = стоит на земле), газ]
                const KEYS = [
                    [0.00, 0.30, 0.00],
                    [0.09, 0.30, 0.34],
                    [0.22, 3.60, 0.56],
                    [0.52, 3.60, 0.52],
                    [0.70, 0.36, 0.32],
                    [0.82, 0.30, 0.00],
                    [1.00, 0.30, 0.00],
                ];
                let alt = 0;
                thr = 0;
                for (let i = 1; i < KEYS.length; i++) {
                    if (u <= KEYS[i][0]) {
                        const u0 = KEYS[i - 1][0], a0 = KEYS[i - 1][1], t0 = KEYS[i - 1][2];
                        const u1 = KEYS[i][0], a1 = KEYS[i][1], t1 = KEYS[i][2];
                        const w = clamp((u - u0) / Math.max(1e-4, u1 - u0), 0, 1);
                        const sw = w * w * (3 - 2 * w);
                        alt = a0 + (a1 - a0) * sw;
                        thr = t0 + (t1 - t0) * sw;
                        break;
                    }
                }
                this.pos.y = alt;
                this.pos.x = BASE.x + 2.4 * Math.sin(T * 0.45);
                this.pos.z = BASE.z - 1.5 * (1 - Math.cos(T * 0.3));
                this.attitude.yaw = Math.sin(T * 0.22) * 0.7;
                this.attitude.roll = 0.05 * Math.sin(T * 0.5);
                this.attitude.pitch = -0.04 * Math.sin(T * 0.4);
                lx = 0.25 * Math.sin(T * 0.22);
                ly = thr * 2 - 1;
                ry = 0.1 * Math.sin(T * 0.4);
                break;
            }

            // ── Свободный полёт: запасной вариант — висим ──────────────────────
            case 'free':
            default: {
                this.pos.y = BASE.y + 0.15 * Math.sin(T * 0.9);
                this.attitude.yaw = 0.2 * Math.sin(T * 0.3);
                thr = 0.5;
                ly = 0.05;
                break;
            }
        }

        this.throttleVis = clamp(thr, 0, 1);
        this._pendingStick = { lx, ly, rx, ry, throttle: this.throttleVis };
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  ПОЛЁТ (фаза «твоя очередь»)
    // ══════════════════════════════════════════════════════════════════════════

    _updateFly(dt, live) {
        const L = this.lesson;
        const restrict = !L.freeInput;
        const allowed = ax => !restrict || (L.tryAxes || []).includes(ax);
        const hoverHold = restrict && L.hoverAssist && !allowed('throttle');

        const thr = hoverHold ? 0.5 : (allowed('throttle') ? live.throttle : 0);
        const yawIn = allowed('yaw') ? live.yaw : 0;
        const pitchIn = allowed('pitch') ? live.pitch : 0;
        const rollIn = allowed('roll') ? live.roll : 0;

        const MAX_TILT = 0.52;   // ≈30° — спокойный, «детский» лимит наклона

        if (this.flightMode === 'angle') {
            this.attitude.pitch = damp(this.attitude.pitch, pitchIn * MAX_TILT, 5.5, dt);
            this.attitude.roll = damp(this.attitude.roll, rollIn * MAX_TILT, 5.5, dt);
        } else {
            this.attitude.pitch = clamp(this.attitude.pitch + pitchIn * 2.2 * dt, -1.4, 1.4);
            this.attitude.roll = clamp(this.attitude.roll + rollIn * 2.2 * dt, -1.4, 1.4);
        }

        const prevYaw = this.attitude.yaw;
        this.attitude.yaw -= yawIn * 2.0 * dt;
        this.metrics.yawAccum += Math.abs(this.attitude.yaw - prevYaw);

        // Горизонтальная скорость от наклона (как у настоящего квадрокоптера)
        const sinY = Math.sin(this.attitude.yaw), cosY = Math.cos(this.attitude.yaw);
        const vFwd = Math.sin(this.attitude.pitch) * 20;
        const vSide = Math.sin(this.attitude.roll) * 11;
        const targetX = -sinY * vFwd + cosY * vSide;
        const targetZ = -cosY * vFwd - sinY * vSide;

        const vyTarget = hoverHold ? 0 : (thr - 0.5) * 11;

        this.velocity.x = damp(this.velocity.x, targetX, 2.6, dt);
        this.velocity.z = damp(this.velocity.z, targetZ, 2.6, dt);
        this.velocity.y = damp(this.velocity.y, vyTarget, 3.8, dt);

        this.pos.addScaledVector(this.velocity, dt);

        if (hoverHold) {
            this.pos.y = damp(this.pos.y, this._hoverY, 2.5, dt);
            this.velocity.y = 0;
        }

        // Земля
        if (this.pos.y <= 0.3) {
            this.pos.y = 0.3;
            if (this.velocity.y < 0) this.velocity.y = 0;
        }
        // Границы площадки
        if (this.pos.x > ARENA.x) { this.pos.x = ARENA.x; this.velocity.x = 0; }
        if (this.pos.x < -ARENA.x) { this.pos.x = -ARENA.x; this.velocity.x = 0; }
        if (this.pos.z > ARENA.zNear) { this.pos.z = ARENA.zNear; this.velocity.z = 0; }
        if (this.pos.z < ARENA.zFar) { this.pos.z = ARENA.zFar; this.velocity.z = 0; }
        this.pos.y = Math.min(this.pos.y, ARENA.yMax);

        this.throttleVis = clamp(thr, 0, 1);
        this._pendingStick = {
            lx: yawIn, ly: thr * 2 - 1, rx: rollIn, ry: pitchIn, throttle: this.throttleVis,
        };

        // Кольца (свободный полёт)
        if (L.practice?.type === 'rings') {
            for (const r of this.rings) {
                if (r.passed) continue;
                if (this.pos.distanceTo(r.pos) < RING_RADIUS - 0.25) {
                    r.passed = true;
                    r.pop = 1;
                    r.mesh.material.color.set(0x00ff88);
                    r.mesh.material.emissive.set(0x00883c);
                    this.metrics.rings += 1;
                    this.onEvent('ring', this.metrics.rings);
                }
            }
        }
    }

    _updateStickDisplay() {
        const p = this._pendingStick || { lx: 0, ly: 0, rx: 0, ry: 0, throttle: this.throttleVis };
        const k = 0.35;
        this.demoStick.lx += (p.lx - this.demoStick.lx) * k;
        this.demoStick.ly += (p.ly - this.demoStick.ly) * k;
        this.demoStick.rx += (p.rx - this.demoStick.rx) * k;
        this.demoStick.ry += (p.ry - this.demoStick.ry) * k;
        this.demoStick.throttle += (p.throttle - this.demoStick.throttle) * k;
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  ПРИМЕНЕНИЕ ПОЗЫ, ПОМОЩНИКИ, КАМЕРА
    // ══════════════════════════════════════════════════════════════════════════

    _applyPose(dt) {
        const g = this.drone.group;
        g.position.copy(this.pos);
        g.rotation.set(-this.attitude.pitch, this.attitude.yaw, -this.attitude.roll, 'YXZ');

        // Винты: скорость вращения зависит от газа
        if (this.throttleVis > 0.02) {
            const rpm = (5 + this.throttleVis * 62) * dt;
            for (const p of this.propellers) p.obj.rotation.y += p.dir * rpm;
        }
    }

    _updateHelpers() {
        const L = this.lesson;
        const axes = L.axes || [];
        const single = axes.length === 1 && L.anim !== 'combined' && L.anim !== 'free' && L.anim !== 'intro';
        const axis = single ? axes[0] : null;

        this.helperGroup.position.copy(this.pos);
        this.helperGroup.rotation.set(0, this.attitude.yaw, 0);

        for (const key of Object.keys(this.rods)) this.rods[key].visible = key === axis;
        for (const key of Object.keys(this.arcs)) this.arcs[key].root.visible = (key === axis && key !== 'throttle');
        for (const key of Object.keys(this.axisLabels)) this.axisLabels[key].visible = key === axis;

        if (axis) {
            const pulse = 0.72 + 0.28 * Math.sin(this.t * 2.6);
            const rod = this.rods[axis];
            if (rod) rod.children.forEach(c => { if (c.material) c.material.opacity = pulse; });
            const a = this.arcs[axis];
            if (a) {
                a.spin.rotation.z = Math.sin(this.t * 2.2) * 0.22;
                a.spin.children.forEach(c => { if (c.material) c.material.opacity = 0.55 + 0.45 * Math.sin(this.t * 3.1); });
            }
        }
    }

    _updateMotionArrow() {
        const v = this.visVel;
        const speed = v.length();
        const show = speed > 0.35;
        this.motionArrow.visible = show;
        if (!show) return;

        const dir = _tmpA.copy(v).normalize();
        this.motionArrow.quaternion.setFromUnitVectors(UP, dir);
        const side = _tmpB.crossVectors(dir, UP);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        this.motionArrow.position.copy(this.pos).addScaledVector(side, 1.8).addScaledVector(dir, 0.7);
        const len = clamp(0.55 + speed * 0.1, 0.55, 1.9);
        this.motionArrow.scale.setScalar(len);
        this.motionArrow.children.forEach(c => { if (c.material) c.material.opacity = clamp(speed / 5, 0.35, 1); });
    }

    _updateTrail(dt) {
        const enabled = this.phase === 'try' || this.lesson.anim === 'combined';
        this.trail.visible = enabled;
        if (!enabled) return;

        this._trailT += dt;
        if (this._trailT < 0.045) return;
        this._trailT = 0;

        const pts = this._trailPts;
        const last = pts[pts.length - 1];
        if (last) {
            const d2 = last.distanceToSquared(this.pos);
            if (d2 < 0.05) return;
            if (d2 > 9) pts.length = 0;   // «телепорт» (смена урока/петля) — след не рисуем
        }

        pts.push(this.pos.clone());
        if (pts.length > this._trailMax) pts.shift();

        const attr = this.trail.geometry.attributes.position;
        for (let i = 0; i < pts.length; i++) {
            attr.array[i * 3] = pts[i].x;
            attr.array[i * 3 + 1] = pts[i].y;
            attr.array[i * 3 + 2] = pts[i].z;
        }
        attr.needsUpdate = true;
        this.trail.geometry.setDrawRange(0, pts.length);
    }

    _updateRings(dt) {
        for (const r of this.rings) {
            if (r.pop > 0) {
                r.pop = Math.max(0, r.pop - dt * 1.5);
                r.mesh.scale.setScalar(1 + 0.28 * Math.sin((1 - r.pop) * Math.PI));
            }
            if (!r.passed) {
                r.mesh.material.emissiveIntensity = 0.7 + 0.5 * Math.sin(this.t * 2.4 + r.phase);
            } else {
                r.mesh.material.emissiveIntensity = 1 + 0.35 * Math.sin(this.t * 4 + r.phase);
            }
        }
    }

    _desiredCamera() {
        const fly = this.phase === 'try';
        const yaw = this.attitude.yaw;
        const off = this._tmpOff;
        const look = this._tmpLook;

        if (fly) {
            off.set(0, 2.35, 6.5).applyAxisAngle(UP, yaw);
            look.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(2.0).add(this.pos);
            look.y += 0.55;
        } else {
            const orbit = Math.sin(this.time * 0.16) * (this.lesson.camOrbit ?? 0.3);
            off.set(0, 2.35, 6.7).applyAxisAngle(UP, orbit);
            look.copy(this.pos);
            look.y += 0.35;
        }
        this._tmpPos.copy(this.pos).add(off);
        return this._camDesired;   // переиспользуемый объект { pos, look }
    }

    _updateCamera(dt) {
        const d = this._desiredCamera();
        const k = 1 - Math.exp(-3.4 * dt);
        this.camPos.lerp(d.pos, k);
        this.camLook.lerp(d.look, k);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
    }

    _snapCamera() {
        const d = this._desiredCamera();
        this.camPos.copy(d.pos);
        this.camLook.copy(d.look);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
    }

    _updateSun() {
        this.sun.position.set(this.pos.x + 26, this.pos.y + 42, this.pos.z + 20);
        this.sunTarget.position.copy(this.pos);
    }

    _resize() {
        const w = this.canvas.clientWidth || window.innerWidth;
        const h = this.canvas.clientHeight || window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, this._maxDpr);
        if (w === this._w && h === this._h && dpr === this._dpr) return;
        this._w = w; this._h = h; this._dpr = dpr;
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / Math.max(1, h);
        this.camera.updateProjectionMatrix();
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  СТАРТ / СБРОС / ЦЕЛИ ПРАКТИКИ
    // ══════════════════════════════════════════════════════════════════════════

    _placeAtStart(kind) {
        const L = this.lesson;
        this.attitude.pitch = 0;
        this.attitude.roll = 0;
        this.attitude.yaw = 0;
        this.velocity.set(0, 0, 0);
        this.visVel.set(0, 0, 0);
        this._prevYaw = 0;

        if (kind === 'try') {
            const y = L.startY != null ? L.startY : 3.4;
            this.pos.set(BASE.x, y, BASE.z);
            this._hoverY = y;
            this.throttleVis = L.startY != null && y < 1 ? 0 : 0.5;
        } else {
            this.pos.copy(BASE);
            this.throttleVis = 0.5;
        }
    }

    _resetPracticeRun() {
        this.practiceDone = false;
        this.metrics = {
            startPos: this.pos.clone(),
            altMax: this.pos.y,
            yawAccum: 0,
            pathLen: 0,
            rings: 0,
            holdT: 0,
        };
        this._lastPos = this.pos.clone();
        this._practiceReportT = 1;
        if (this.lesson?.practice?.type === 'rings') this._resetRings();
    }

    _evalPractice(dt) {
        const p = this.lesson.practice;
        if (!p) return;
        const m = this.metrics;

        m.pathLen += this.pos.distanceTo(this._lastPos);
        this._lastPos.copy(this.pos);
        m.altMax = Math.max(m.altMax, this.pos.y);

        let progress = 0;
        let done = false;

        switch (p.type) {
            case 'altitude': {
                const startY = m.startPos.y;
                const span = Math.max(0.5, p.target - startY);
                progress = clamp((this.pos.y - startY) / span, 0, 1);
                const hold = p.hold || 1.2;
                const steady = this.pos.y > p.target && Math.abs(this.velocity.y) < 1.3;
                m.holdT = steady ? m.holdT + dt : 0;
                progress = Math.max(progress, clamp(m.holdT / hold, 0, 1));
                done = m.holdT >= hold;
                break;
            }
            case 'yaw':
                progress = clamp(m.yawAccum / p.target, 0, 1);
                done = m.yawAccum >= p.target;
                break;
            case 'forward':
            case 'distance':
                progress = clamp(m.pathLen / p.target, 0, 1);
                done = m.pathLen >= p.target;
                break;
            case 'sideways': {
                const dev = Math.abs(this.pos.x - m.startPos.x);
                progress = clamp(dev / p.target, 0, 1);
                done = dev >= p.target;
                break;
            }
            case 'rings':
                progress = clamp(m.rings / p.target, 0, 1);
                done = m.rings >= p.target;
                break;
            case 'none':
            default:
                progress = 1;
                break;
        }

        if (done && !this.practiceDone) {
            this.practiceDone = true;
            this.onEvent('goal');
            // озвучка успеха
            const isLast = this.lessonIndex >= ACADEMY_LESSONS.length - 1;
            this.voice.onPracticeDone({ isLastLesson: isLast });
        }

        this._practiceReportT += dt;
        if (this._practiceReportT >= 0.12) {
            this._practiceReportT = 0;
            this.onPractice({
                progress: this.practiceDone ? 1 : progress,
                done: this.practiceDone,
                label: p.text,
                rings: m.rings,
            });
        }
    }

    // ══════════════════════════════════════════════════════════════════════════
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.stop();
        this.input.dispose();
        this.voice.dispose();
        this.scene.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const mat of mats) {
                if (mat.map) mat.map.dispose();
                mat.dispose();
            }
        });
        this.renderer.dispose();
        // Освобождаем WebGL-контекст: режим могут открывать много раз подряд
        if (typeof this.renderer.forceContextLoss === 'function') {
            try { this.renderer.forceContextLoss(); } catch (e) { /* не критично */ }
        }
        this.scene = null;
        this.camera = null;
    }
}