import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { BOMB_GRAVITY } from './config/constants.js';

// ══════════════════════════════════════════════════════════════════════════════
//  СНАРЯД: два режима
// ══════════════════════════════════════════════════════════════════════════════
//
//  1) 'bomb' — обычный сброс: снаряд висит под дроном, N (или X на геймпаде)
//     взводит и сбрасывает его; в режиме вида GOV включается прицел — считается
//     точка падения и рисуется маркер на земле и линия от дрона.
//
//  2) 'contact' — контактный взрыватель («щупы»): перед дроном выведены две
//     проволоки-щупа, которые при касании препятствия замыкаются и подрывают
//     снаряд. Так делают на реальных FPV-дронах: проволока служит проводником,
//     замыкание даёт разряд и инициализацию боеприпаса, а заодно и антенной.
//     N взводит взрыватель, повторное N — подрыв по команде (командный подрыв).
//
//  Взрыв, ударная волна и урон дрону — те же, что были у бомбы.
// ══════════════════════════════════════════════════════════════════════════════

export const PAYLOAD_MODES = ['bomb', 'contact', 'none'];

export const PAYLOAD_LABELS = {
    bomb: 'СБРОС СНАРЯДА',
    contact: 'КОНТАКТНЫЙ ВЗРЫВАТЕЛЬ',
    none: 'БЕЗ СНАРЯДА',
};

const FUSE_LENGTH = 2.45;   // насколько щупы выступают вперёд (м)
const FUSE_TIP_Y = -0.12;   // смещение кончиков вниз от центра дрона

export class BombManager {
    constructor(scene, droneState) {
        this.scene = scene;
        this.droneState = droneState;
        this.mode = 'bomb';
        this.cameraMode = 'fpv';

        this.bomb = {
            attached: false, dropped: false, exploded: false,
            armed: false,              // взрыватель/сброс взведён
            mesh: null,
            velocity: new THREE.Vector3(),
            position: new THREE.Vector3(),
            particles: [],
            shockwave: null, shockwaveAge: 0,
            flashAge: 0,
            pointLight: null,
        };

        // ── Контактный взрыватель ──
        this.wires = null;              // группа «щупов» (проволоки перед камерой)
        this.fuseState = 'safe';        // 'safe' | 'armed' | 'fired'
        this.fuseTip = new THREE.Vector3();
        this.fuseTipL = new THREE.Vector3();
        this.fuseTipR = new THREE.Vector3();

        // ── Прицел сброса (для вида GOV) ──
        this.impactPoint = new THREE.Vector3();
        this.hasImpact = false;
        this._predictAcc = 0;
        this.impactMarker = null;
        this.impactLine = null;

        // ── Сообщение для OSD ──
        this.eventText = '';
        this.eventAge = 0;
        this.eventTone = 'info';        // 'info' | 'warn' | 'ok'
    }

    // ── Служебное ─────────────────────────────────────────────────────────────

    _say(text, tone = 'info') {
        this.eventText = text;
        this.eventAge = 3.2;
        this.eventTone = tone;
    }

    /** Сообщить менеджеру, какой сейчас вид (для прицела сброса) */
    setCameraMode(mode) {
        this.cameraMode = mode;
        if (this.impactMarker) this.impactMarker.visible = mode === 'gov';
        if (this.impactLine) this.impactLine.visible = mode === 'gov';
    }

    get modeLabel() {
        return PAYLOAD_LABELS[this.mode] || PAYLOAD_LABELS.bomb;
    }

    /** Смена типа снаряда (в полёте — клавишей V / кнопкой Y) */
    setMode(mode) {
        if (!PAYLOAD_MODES.includes(mode) || mode === this.mode) return;
        this.mode = mode;
        this._resetPayload();
        this._say(`СНАРЯД: ${this.modeLabel}`, 'info');
        if (mode === 'bomb' || mode === 'contact') this.armBomb();
        if (mode === 'none') this._updateWiresVisibility();
    }

    cycleMode() {
        const i = PAYLOAD_MODES.indexOf(this.mode);
        this.setMode(PAYLOAD_MODES[(i + 1) % PAYLOAD_MODES.length]);
    }

    _resetPayload() {
        // убираем всё, что могло висеть с прошлого режима
        if (this.bomb.mesh) { this.scene.remove(this.bomb.mesh); this.bomb.mesh = null; }
        this.bomb.attached = false;
        this.bomb.dropped = false;
        this.bomb.armed = false;
        this.bomb.exploded = false;
        this.fuseState = 'safe';
        this.hasImpact = false;
        this._updateWiresVisibility();
    }

    /** Серверный вид сброса: включён ли прицел */
    _updateWiresVisibility() {
        if (!this.wires) return;
        this.wires.visible = this.mode === 'contact';
    }

    // ── Снаряд ────────────────────────────────────────────────────────────────

    createBombMesh() {
        const g = new THREE.Group();
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a3a1a });
        const noseMat = new THREE.MeshLambertMaterial({ color: 0x1a2a10 });
        const finMat  = new THREE.MeshLambertMaterial({ color: 0x3a4a2a });
        const bandMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.55, 10), bodyMat);
        g.add(body);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 10), noseMat);
        nose.position.y = -0.38; nose.rotation.z = Math.PI; g.add(nose);
        for (let i = 0; i < 4; i++) {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.12), finMat);
            fin.position.y = 0.28;
            fin.position.x = Math.sin(i * Math.PI / 2) * 0.17;
            fin.position.z = Math.cos(i * Math.PI / 2) * 0.17;
            g.add(fin);
        }
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.06, 10), bandMat);
        band.position.y = 0.1; g.add(band);
        g.scale.setScalar(0.5);
        g.rotation.x = Math.PI;
        return g;
    }

    /** Проволоки-щупы перед камерой (контактный взрыватель) */
    createWires() {
        const group = new THREE.Group();

        const wireMat = new THREE.MeshBasicMaterial({
            color: 0xc8d2da, transparent: true, opacity: 0.85,
        });
        this.fuseTipMat = new THREE.MeshBasicMaterial({ color: 0x8899a5 });
        this.wireMat = wireMat;

        const makeWire = (side) => {
            const pts = [
                new THREE.Vector3(side * 0.26, -0.02, -0.55),
                new THREE.Vector3(side * 0.52, FUSE_TIP_Y - 0.02, -1.30),
                new THREE.Vector3(side * 0.34, FUSE_TIP_Y, -1.95),
                new THREE.Vector3(side * 0.06, FUSE_TIP_Y, -FUSE_LENGTH),
            ];
            const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4);
            const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.022, 5, false), wireMat);
            group.add(tube);
            const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), this.fuseTipMat);
            tip.position.copy(pts[3]);
            group.add(tip);
            return pts[3];
        };

        this.fuseTipL = makeWire(-1);
        this.fuseTipR = makeWire(1);
        // Локальные (относительно дрона) позиции кончиков — из них считаем мировые
        this._tipLocalL = this.fuseTipL.clone();
        this._tipLocalR = this.fuseTipR.clone();

        group.visible = false;
        this.scene.add(group);
        this.wires = group;
        return group;
    }

    /** Маркер точки падения и линия до неё (вид GOV) */
    _createImpactMarker() {
        const g = new THREE.Group();

        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.9, 1.25, 32),
            new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        g.add(ring);

        const cross = new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.9 });
        const barA = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.09), cross);
        barA.rotation.x = -Math.PI / 2;
        g.add(barA);
        const barB = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 3.0), cross);
        barB.rotation.x = -Math.PI / 2;
        g.add(barB);

        g.visible = this.cameraMode === 'gov';
        this.scene.add(g);
        this.impactMarker = g;
        this.impactMarkerMat = ring.material;

        const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        this.impactLine = new THREE.Line(
            lineGeo,
            new THREE.LineBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.35 })
        );
        this.impactLine.frustumCulled = false;
        this.impactLine.visible = this.cameraMode === 'gov';
        this.scene.add(this.impactLine);
    }

    armBomb() {
        if (this.mode === 'none' || this.bomb.attached || this.bomb.dropped) return;

        if (!this.bomb.mesh) {
            this.bomb.mesh = this.createBombMesh();
            this.scene.add(this.bomb.mesh);
        }
        this.bomb.attached = true;
        this.bomb.exploded = false;
        this.bomb.armed = true;

        if (this.mode === 'contact') {
            if (!this.wires) this.createWires();
            this._updateWiresVisibility();
            this.fuseState = 'armed';
            this._say('ВЗРЫВАТЕЛЬ ВЗВЕДЁН · КОНТАКТ', 'warn');
        } else {
            this._say('СНАРЯД ПРИЦЕПЛЕН · ГОТОВ К СБРОСУ', 'ok');
        }
    }

    dropBomb() {
        if (this.mode === 'contact') {
            // Командный подрыв: снаряд не отделяется, срабатывает на месте
            if (this.fuseState === 'armed') {
                this.detonate(this.droneState.position.clone(), null, 'ПОДРЫВ ПО КОМАНДЕ');
            }
            return;
        }
        if (this.bomb.attached && this.bomb.mesh) {
            this.bomb.attached = false;
            this.bomb.dropped = true;
            this.bomb.exploded = false;
            this.bomb.position.copy(this.bomb.mesh.position);
            this.bomb.velocity.copy(this.droneState.velocity);
            this._say('СБРОС!', 'ok');
        }
    }

    /** Подрыв: взрыв + дрон выведен из строя (для контактного режима) */
    detonate(pos, playExplosion, reason = 'ЦЕЛЬ ПОРАЖЕНА') {
        if (this.fuseState === 'fired') return;
        this.fuseState = 'fired';
        this.bomb.attached = false;
        this.bomb.dropped = false;
        this.bomb.exploded = true;
        if (this.bomb.mesh) { this.scene.remove(this.bomb.mesh); this.bomb.mesh = null; }
        this.spawnExplosion(pos, playExplosion);

        // дрон одноразовый: миссия выполнена
        const ds = this.droneState;
        if (ds) {
            ds.health = 0;
            ds.isCrashed = true;
            ds.angularVelocity.set(0, 0, 0);
        }
        this._say(reason, 'ok');
    }

    spawnExplosion(pos, playExplosion) {
        this.bomb.flashAge = 0.5;

        if (this.bomb.pointLight) this.scene.remove(this.bomb.pointLight);
        this.bomb.pointLight = new THREE.PointLight(0xff6600, 25, 80);
        this.bomb.pointLight.position.copy(pos);
        this.scene.add(this.bomb.pointLight);

        if (this.bomb.shockwave) this.scene.remove(this.bomb.shockwave);
        this.bomb.shockwave = new THREE.Mesh(
            new THREE.TorusGeometry(0.5, 0.22, 8, 32),
            new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
        );
        this.bomb.shockwave.position.copy(pos);
        this.bomb.shockwave.rotation.x = Math.PI / 2;
        this.scene.add(this.bomb.shockwave);
        this.bomb.shockwaveAge = 0;

        for (let i = 0; i < 60; i++) {
            const isSmoke = i > 35;
            const size = isSmoke ? 0.55 + Math.random() * 1.1 : 0.12 + Math.random() * 0.45;
            const color = isSmoke ? 0x333333 : (Math.random() < 0.5 ? 0xff4400 : 0xffaa00);
            const pm = new THREE.Mesh(
                new THREE.SphereGeometry(size, 4, 4),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isSmoke ? 0.65 : 0.95 })
            );
            pm.position.copy(pos);
            const spd = isSmoke ? 1.5 + Math.random() * 3.5 : 6 + Math.random() * 18;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.random() * Math.PI;
            const vel = new THREE.Vector3(
                Math.sin(phi) * Math.cos(theta) * spd,
                Math.abs(Math.cos(phi)) * spd * (isSmoke ? 1.8 : 1.0),
                Math.sin(phi) * Math.sin(theta) * spd
            );
            this.scene.add(pm);
            this.bomb.particles.push({ mesh: pm, vel, life: 1.0, isSmoke });
        }

        if (playExplosion) playExplosion();

        // Отбрасывание дрона, если он рядом (для сброса с высоты)
        const dp = this.droneState.position;
        const dist = dp.distanceTo(pos);
        if (dist < 22 && this.droneState.body) {
            const forceScale = (1 - dist / 22) * 28 * this.droneState.classData.mass;
            const dir = new THREE.Vector3().subVectors(dp, pos).normalize();
            const impulse = new CANNON.Vec3(
                dir.x * forceScale,
                Math.abs(dir.y) * forceScale * 1.5 + 4,
                dir.z * forceScale
            );
            this.droneState.body.applyImpulse(impulse, this.droneState.body.position);

            if (dist < 6) {
                const dmg = 55 * (1 - dist / 6);
                this.droneState.health = Math.max(0, this.droneState.health - dmg);
                if (this.droneState.health <= 0) {
                    this.droneState.isCrashed = true;
                    this.droneState.health = 0;
                }
            }
        }
    }

    // ── Прицел сброса ─────────────────────────────────────────────────────────

    /** Куда упадёт снаряд, если сбросить сейчас (баллистика без сопротивления) */
    predictImpact(colliders) {
        if (this.mode !== 'bomb' || !this.bomb.attached) { this.hasImpact = false; return; }

        const p = this._tmpP || (this._tmpP = new THREE.Vector3());
        const v = this._tmpV || (this._tmpV = new THREE.Vector3());
        p.copy(this.droneState.position);
        v.copy(this.droneState.velocity);

        const dt = 0.08;
        this.hasImpact = false;
        for (let i = 0; i < 60; i++) {
            v.y -= BOMB_GRAVITY * dt;
            p.addScaledVector(v, dt);
            if (p.y <= 0.25) {
                this.impactPoint.copy(p); this.impactPoint.y = 0.12;
                this.hasImpact = true;
                return;
            }
            for (const c of colliders) {
                if (Math.abs(p.x - c.cx) < c.hw + 0.35
                    && Math.abs(p.y - c.cy) < c.hh + 0.35
                    && Math.abs(p.z - c.cz) < c.hd + 0.35) {
                    this.impactPoint.copy(p);
                    this.hasImpact = true;
                    return;
                }
            }
        }
    }

    _updateImpactVisual() {
        if (!this.impactMarker) return;
        const show = this.cameraMode === 'gov' && this.hasImpact;
        this.impactMarker.visible = show;
        this.impactLine.visible = show;
        if (!show) return;

        this.impactMarker.position.copy(this.impactPoint);
        const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.006);
        if (this.impactMarkerMat) this.impactMarkerMat.opacity = 0.5 + pulse * 0.45;

        const pos = this.impactLine.geometry.attributes.position;
        pos.setXYZ(0, this.droneState.position.x, this.droneState.position.y, this.droneState.position.z);
        pos.setXYZ(1, this.impactPoint.x, this.impactPoint.y, this.impactPoint.z);
        pos.needsUpdate = true;
    }

    // ── Контактный взрыватель ─────────────────────────────────────────────────

    _updateWires() {
        if (!this.wires) return;
        this.wires.visible = this.mode === 'contact' && !this.bomb.exploded;
        if (!this.wires.visible) return;

        this.wires.position.copy(this.droneState.position);
        this.wires.rotation.copy(this.droneState.rotation);

        // Подсветка кончиков: взведён — ярко-зелёный, снят — серый
        const armed = this.fuseState === 'armed';
        const pulse = armed ? 0.6 + 0.4 * Math.sin(performance.now() * 0.012) : 0;
        if (this.fuseTipMat) {
            this.fuseTipMat.color.setHex(armed ? 0x00ff88 : 0x8899a5);
            if (armed) this.fuseTipMat.color.multiplyScalar(0.7 + pulse * 0.6);
        }
        if (this.wireMat) this.wireMat.opacity = armed ? 0.95 : 0.7;

        // Мировые координаты кончиков (для проверки замыкания)
        this.fuseTipL.copy(this._tipLocalL).applyEuler(this.droneState.rotation).add(this.droneState.position);
        this.fuseTipR.copy(this._tipLocalR).applyEuler(this.droneState.rotation).add(this.droneState.position);
        this.fuseTip.copy(this.fuseTipL).add(this.fuseTipR).multiplyScalar(0.5);
    }

    /** Замыкание щупов: касание препятствия или земли */
    _checkFuseContact(colliders, playExplosion) {
        if (this.mode !== 'contact' || this.fuseState !== 'armed') return;

        const tips = [this.fuseTipL, this.fuseTipR, this.fuseTip];
        for (const t of tips) {
            if (t.y <= 0.2) { this.detonate(t.clone(), playExplosion, 'ЦЕЛЬ ПОРАЖЕНА · КОНТАКТ'); return; }
            for (const c of colliders) {
                if (Math.abs(t.x - c.cx) < c.hw + 0.22
                    && Math.abs(t.y - c.cy) < c.hh + 0.22
                    && Math.abs(t.z - c.cz) < c.hd + 0.22) {
                    this.detonate(t.clone(), playExplosion, 'ЦЕЛЬ ПОРАЖЕНА · КОНТАКТ');
                    return;
                }
            }
        }
    }

    // ── Главный апдейт ────────────────────────────────────────────────────────

    update(delta, colliders, playCrash, playExplosion) {
        // ── Частицы взрыва ──
        for (let i = this.bomb.particles.length - 1; i >= 0; i--) {
            const p = this.bomb.particles[i];
            p.life -= delta * (p.isSmoke ? 0.45 : 1.1);
            if (p.life <= 0) { this.scene.remove(p.mesh); this.bomb.particles.splice(i, 1); continue; }
            p.vel.y -= 4.5 * delta;
            p.vel.multiplyScalar(1 - delta * (p.isSmoke ? 0.25 : 0.8));
            p.mesh.position.addScaledVector(p.vel, delta);
            p.mesh.material.opacity = p.isSmoke ? p.life * 0.6 : p.life * 0.9;
            if (p.isSmoke) p.mesh.scale.addScalar(delta * 1.2);
        }

        // ── Ударная волна ──
        if (this.bomb.shockwave) {
            this.bomb.shockwaveAge += delta;
            this.bomb.shockwave.scale.setScalar(1 + this.bomb.shockwaveAge * 28);
            this.bomb.shockwave.material.opacity = Math.max(0, 0.9 - this.bomb.shockwaveAge * 2.8);
            if (this.bomb.shockwaveAge > 0.32) { this.scene.remove(this.bomb.shockwave); this.bomb.shockwave = null; }
        }

        // ── Свет и вспышка ──
        if (this.bomb.pointLight) {
            this.bomb.pointLight.intensity -= delta * 80;
            if (this.bomb.pointLight.intensity <= 0) { this.scene.remove(this.bomb.pointLight); this.bomb.pointLight = null; }
        }
        if (this.bomb.flashAge > 0) this.bomb.flashAge -= delta;

        // ── Сообщение OSD ──
        if (this.eventAge > 0) this.eventAge -= delta;

        // ── Режим «без снаряда» ──
        if (this.mode === 'none') {
            this.hasImpact = false;
            this._updateWires();
            this._updateImpactVisual();
            this._updateImpactVisualFallback();
            return;
        }

        // ── Снаряд прикреплён к дрону ──
        if (this.bomb.attached && this.bomb.mesh) {
            const off = new THREE.Vector3(0, -0.55, 0.1);
            off.applyEuler(this.droneState.rotation);
            this.bomb.mesh.position.copy(this.droneState.position).add(off);
            this.bomb.mesh.rotation.copy(this.droneState.rotation);
            this.bomb.mesh.rotation.x += Math.PI;
        }

        // ── Физика падения (только режим сброса) ──
        if (this.mode === 'bomb' && this.bomb.dropped && this.bomb.mesh && !this.bomb.exploded) {
            this.bomb.velocity.y -= BOMB_GRAVITY * delta;
            this.bomb.position.addScaledVector(this.bomb.velocity, delta);
            this.bomb.mesh.position.copy(this.bomb.position);
            this.bomb.mesh.rotation.x += delta * 2.2;

            let hit = this.bomb.position.y <= 0.25;
            if (!hit) {
                for (const c of colliders) {
                    const dx = this.bomb.position.x - c.cx;
                    const dy = this.bomb.position.y - c.cy;
                    const dz = this.bomb.position.z - c.cz;
                    if (Math.abs(dx) < c.hw + 0.5 && Math.abs(dy) < c.hh + 0.5 && Math.abs(dz) < c.hd + 0.5) {
                        hit = true; break;
                    }
                }
            }

            if (hit) {
                this.bomb.exploded = true;
                this.bomb.dropped = false;
                this.scene.remove(this.bomb.mesh);
                this.bomb.mesh = null;
                this.spawnExplosion(this.bomb.position.clone(), playExplosion);
                if (!playExplosion && playCrash) playCrash();
                this._say('ПОПАДАНИЕ!', 'ok');
            }
        }

        // ── Прицел сброса: пересчитываем не каждый кадр ──
        if (this.mode === 'bomb' && this.bomb.attached && this.cameraMode === 'gov') {
            this._predictAcc += delta;
            if (this._predictAcc >= 0.05) {
                this._predictAcc = 0;
                this.predictImpact(colliders);
            }
        } else {
            this.hasImpact = false;
        }

        // ── Щупы и замыкание ──
        if (this.mode === 'contact') {
            this._updateWires();
            if (this.fuseState === 'armed') this._checkFuseContact(colliders, playExplosion);
        }

        this._updateImpactVisual();
    }

    _updateImpactVisualFallback() { /* зарезервировано: визуал прицела для других режимов */ }

    /** Очистка при выходе из игры */
    dispose() {
        if (this.wires) { this.scene.remove(this.wires); this.wires = null; }
        if (this.impactMarker) { this.scene.remove(this.impactMarker); this.impactMarker = null; }
        if (this.impactLine) { this.scene.remove(this.impactLine); this.impactLine = null; }
        if (this.bomb.mesh) { this.scene.remove(this.bomb.mesh); this.bomb.mesh = null; }
    }
}
