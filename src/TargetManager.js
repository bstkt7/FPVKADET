/**
 * TargetManager — наземные цели: стоячие и едущие по маршруту (машины).
 *
 *  • цели — это Group из простых коробок/цилиндров (никаких ассетов)
 *  • каждая цель добавляет свой бокс в общий массив `colliders` (формат как у DronePhysics:
 *    { cx, cy, cz, hw, hh, hd, rotY }), поэтому дрон и снаряд упираются в неё как в здание
 *  • урон — от взрыва: explodeAt(точка, радиус, урон); чем дальше от цели, тем меньше урона
 *  • убитая цель: темнеет, оседает, дымит, её коллайдер убирается
 *
 * ВАЖНО: геометрия и материалы создаются на каждый экземпляр (не в модульном кэше) —
 * engine.js при dispose() вычищает всё, что лежит в сцене.
 */
import * as THREE from 'three';

// size = [ширина, высота, длина]; нос цели смотрит в локальный -Z (как у дрона)
export const TARGET_TYPES = {
    car:       { label: 'Легковая',  hp: 60,  size: [1.9, 1.5, 4.2], points: 100 },
    truck:     { label: 'Грузовик',  hp: 120, size: [2.5, 3.0, 8.0], points: 200 },
    container: { label: 'Контейнер', hp: 220, size: [2.5, 2.6, 6.0], points: 150 },
    crate:     { label: 'Ящики',     hp: 40,  size: [1.6, 1.6, 1.6], points: 50 },
};

const CAR_COLORS = [0xc0392b, 0x2980b9, 0xd4ac0d, 0x7f8c8d, 0x27ae60, 0xecf0f1];
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75, metalness: 0.15 });

function box(w, h, l, hex, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat(hex));
    m.position.set(x, y, z);
    return m;
}

function addWheels(group, wheels, r, halfTrack, zs) {
    for (const z of zs) {
        for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set(side * halfTrack, r, z);
            const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28, 14), mat(0x151515));
            w.rotation.z = Math.PI / 2;           // ось колеса вдоль X
            pivot.add(w);
            group.add(pivot);
            wheels.push(pivot);
        }
    }
}

// ── Модели ───────────────────────────────────────────────────────────
function buildModel(type, color) {
    const g = new THREE.Group();
    const wheels = [];
    let wheelR = 0.4;

    if (type === 'car') {
        g.add(box(1.9, 0.7, 4.2, color, 0, 0.7, 0));            // кузов
        g.add(box(1.7, 0.6, 2.1, 0x2c3e50, 0, 1.3, 0.4));       // кабина
        addWheels(g, wheels, 0.38, 0.9, [-1.35, 1.35]);
        wheelR = 0.38;
    } else if (type === 'truck') {
        g.add(box(2.4, 0.4, 7.6, 0x2b2b2b, 0, 0.75, 0));         // рама
        g.add(box(2.4, 2.0, 2.2, color, 0, 1.9, -2.6));          // кабина
        g.add(box(2.5, 2.2, 5.0, 0xbdc3c7, 0, 2.1, 1.3));        // кузов
        addWheels(g, wheels, 0.55, 1.1, [-2.6, 0.9, 2.7]);
        wheelR = 0.55;
    } else if (type === 'container') {
        g.add(box(2.5, 2.6, 6.0, color, 0, 1.3, 0));
        g.add(box(2.6, 0.12, 6.1, 0x222222, 0, 2.62, 0));        // крыша-полоса
    } else {                                                      // crate
        g.add(box(1.6, 1.6, 1.6, 0x8d6e3f, 0, 0.8, 0));
        g.add(box(1.2, 1.2, 1.2, 0x9c7a46, 0.9, 0.6, 1.1));
        g.add(box(1.1, 1.1, 1.1, 0x7a5c30, -0.6, 1.9, 0.1));
    }
    return { group: g, wheels, wheelR };
}

// ══════════════════════════════════════════════════════════════════════
export class TargetManager {
    /**
     * @param {THREE.Scene} scene
     * @param {Array} colliders  общий массив коллайдеров движка
     * @param {{onHit?:Function,onDestroyed?:Function}} [callbacks]
     */
    constructor(scene, colliders, callbacks = {}) {
        this.scene = scene;
        this.colliders = colliders;
        this.cb = callbacks;
        this.root = new THREE.Group();
        this.root.name = 'targets';
        scene.add(this.root);

        this.targets = [];
        this.effects = [];
        this.score = 0;
        this._layout = [];
        this._origin = { x: 0, z: 0 };
        this._seed = 1;
    }

    get stats() {
        const total = this.targets.length;
        const destroyed = this.targets.filter(t => !t.alive).length;
        return { total, destroyed, left: total - destroyed, score: this.score };
    }

    // ── Загрузка раскладки ────────────────────────────────────────────
    /**
     * @param {Array} layout  см. config/targets.js
     * @param {{x:number,z:number}} origin  смещение (обычно точка старта дрона)
     */
    loadLayout(layout, origin = { x: 0, z: 0 }) {
        this._layout = layout;
        this._origin = origin;
        this._seed = 1;
        for (const e of layout) {
            if (e.kind === 'vehicle') this.addVehicle(e);
            else this.addStatic(e);
        }
    }

    /** Пересоздать все цели и обнулить счёт (например по клавише T). */
    reset() {
        this._clearTargets();
        this.score = 0;
        this.loadLayout(this._layout, this._origin);
    }

    // ── Создание целей ────────────────────────────────────────────────
    _create(type, x, z, rot, color) {
        const def = TARGET_TYPES[type] ?? TARGET_TYPES.car;
        const model = buildModel(type in TARGET_TYPES ? type : 'car', color ?? this._pickColor());
        const [w, h, l] = def.size;

        model.group.position.set(x, 0, z);
        model.group.rotation.y = rot;
        this.root.add(model.group);

        const collider = {
            cx: x, cy: h / 2, cz: z,
            hw: w / 2, hh: h / 2, hd: l / 2,
            rotY: -rot,                 // у DronePhysics знак поворота противоположен three.js (проверено тестом)
            isTarget: true,
        };
        this.colliders.push(collider);

        const t = {
            id: this.targets.length, type, def,
            group: model.group, wheels: model.wheels, wheelR: model.wheelR,
            hp: def.hp, maxHp: def.hp, alive: true,
            radius: Math.hypot(w, l) / 2,
            collider, mover: null,
        };
        this.targets.push(t);
        return t;
    }

    _pickColor() {
        this._seed = (this._seed * 16807) % 2147483647;   // детерминированно, без Math.random
        return CAR_COLORS[this._seed % CAR_COLORS.length];
    }

    /** { type, x, z, rot?, color? } — стоит на месте */
    addStatic({ type = 'car', x = 0, z = 0, rot = 0, color } = {}) {
        return this._create(type, x + this._origin.x, z + this._origin.z, rot, color);
    }

    /** { type, path:[[x,z],...], speed?, loop?, turnRate? } — едет по маршруту */
    addVehicle({ type = 'car', path, speed = 8, loop = true, turnRate = 2.5, color } = {}) {
        if (!path || path.length < 2) throw new Error('addVehicle: нужен path минимум из 2 точек');
        const pts = path.map(([px, pz]) => ({ x: px + this._origin.x, z: pz + this._origin.z }));
        const heading = Math.atan2(-(pts[1].x - pts[0].x), -(pts[1].z - pts[0].z));
        const t = this._create(type, pts[0].x, pts[0].z, heading, color);
        t.mover = {
            path: pts, i: 1, speed, loop, turnRate, heading,
            arrive: Math.max(4, (speed / turnRate) * 1.3),   // радиус «засчитывания» точки маршрута
        };
        return t;
    }

    // ── Обновление ────────────────────────────────────────────────────
    update(dt) {
        for (const t of this.targets) {
            if (t.alive && t.mover) this._move(t, dt);
        }
        for (let i = this.effects.length - 1; i >= 0; i--) {
            if (!this.effects[i].update(dt)) {
                this.effects[i].dispose();
                this.effects.splice(i, 1);
            }
        }
    }

    _move(t, dt) {
        const m = t.mover, g = t.group;
        const wp = m.path[m.i];
        const dx = wp.x - g.position.x, dz = wp.z - g.position.z;

        if (Math.hypot(dx, dz) < m.arrive) {
            if (m.i === m.path.length - 1 && !m.loop) { t.mover = null; return; }   // доехал и встал
            m.i = (m.i + 1) % m.path.length;
            return;
        }

        const want = Math.atan2(-dx, -dz);
        const diff = wrapPi(want - m.heading);
        const maxTurn = m.turnRate * dt;
        m.heading = wrapPi(m.heading + clamp(diff, -maxTurn, maxTurn));

        // в крутом повороте притормаживает
        const v = m.speed * Math.max(0.3, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)));
        g.position.x += -Math.sin(m.heading) * v * dt;
        g.position.z += -Math.cos(m.heading) * v * dt;
        g.rotation.y = m.heading;

        t.collider.cx = g.position.x;
        t.collider.cz = g.position.z;
        t.collider.rotY = -m.heading;

        for (const w of t.wheels) w.rotation.x -= (v * dt) / t.wheelR;
    }

    // ── Урон ──────────────────────────────────────────────────────────
    /**
     * Взрыв в точке. Урон убывает линейно от края цели до radius.
     * @returns {{hits:number,kills:number}}
     */
    explodeAt(point, radius = 8, damage = 150) {
        let hits = 0, kills = 0;
        for (const t of this.targets) {
            if (!t.alive) continue;
            const g = t.group.position;
            const horiz = Math.max(0, Math.hypot(point.x - g.x, point.z - g.z) - t.radius);
            const vert = Math.max(0, Math.abs(point.y - t.collider.cy) - t.collider.hh);
            const edge = Math.hypot(horiz, vert);
            if (edge > radius) continue;

            const dmg = damage * (1 - edge / radius);
            t.hp -= dmg;
            hits++;
            this.cb.onHit?.(t, dmg);
            if (t.hp <= 0) { this._destroy(t); kills++; }
        }
        return { hits, kills };
    }

    _destroy(t) {
        t.alive = false;
        t.hp = 0;
        t.mover = null;
        this.score += t.def.points;

        const i = this.colliders.indexOf(t.collider);
        if (i >= 0) this.colliders.splice(i, 1);

        t.group.traverse(o => { if (o.material?.color) o.material.color.setHex(0x1a1a1a); });
        t.group.scale.y = 0.75;
        t.group.rotation.z += ((t.id % 2) ? 1 : -1) * 0.12;

        this._addFlash(t.group.position, t.radius);
        this._addSmoke(t.group.position, t.def.size[1]);
        this.cb.onDestroyed?.(t);
    }

    // ── Эффекты ───────────────────────────────────────────────────────
    _addFlash(pos, r) {
        const life = 0.45;
        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(1, 12, 8),
            new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9, depthWrite: false }),
        );
        mesh.position.set(pos.x, 1.2, pos.z);
        this.root.add(mesh);
        let age = 0;
        this.effects.push({
            update: (dt) => {
                age += dt;
                const k = age / life;
                mesh.scale.setScalar(1 + r * 1.4 * k);
                mesh.material.opacity = 0.9 * (1 - k);
                return age < life;
            },
            dispose: () => { this.root.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); },
        });
    }

    _addSmoke(pos, height) {
        const N = 28, life = 25, rise = 3.0, top = 14 + height;
        const arr = new Float32Array(N * 3);
        const seedY = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const a = (i * 2.399) % (Math.PI * 2), rr = 0.3 + ((i * 37) % 10) * 0.12;
            arr[i * 3] = pos.x + Math.cos(a) * rr;
            arr[i * 3 + 1] = height * 0.5 + ((i * 53) % 100) / 100 * top;
            arr[i * 3 + 2] = pos.z + Math.sin(a) * rr;
            seedY[i] = arr[i * 3 + 1];
        }
        const attr = new THREE.BufferAttribute(arr, 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', attr);
        const m = new THREE.PointsMaterial({
            color: 0x333333, size: 2.6, transparent: true, opacity: 0.55, depthWrite: false,
        });
        const pts = new THREE.Points(geo, m);
        pts.frustumCulled = false;
        this.root.add(pts);

        let age = 0;
        this.effects.push({
            update: (dt) => {
                age += dt;
                for (let i = 0; i < N; i++) {
                    arr[i * 3 + 1] += rise * dt;
                    if (arr[i * 3 + 1] > top) arr[i * 3 + 1] = height * 0.5;
                }
                attr.needsUpdate = true;
                if (age > life - 5) m.opacity = 0.55 * Math.max(0, (life - age) / 5);   // последние 5 с — рассеивается
                return age < life;
            },
            dispose: () => { this.root.remove(pts); geo.dispose(); m.dispose(); },
        });
    }

    // ── Очистка ───────────────────────────────────────────────────────
    _clearTargets() {
        for (const t of this.targets) {
            const i = this.colliders.indexOf(t.collider);
            if (i >= 0) this.colliders.splice(i, 1);
            this.root.remove(t.group);
            t.group.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) o.material.dispose();
            });
        }
        this.targets.length = 0;
        for (const e of this.effects) e.dispose();
        this.effects.length = 0;
    }

    dispose() {
        this._clearTargets();
        this.scene.remove(this.root);
    }
}
