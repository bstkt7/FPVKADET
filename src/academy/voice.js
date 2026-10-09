// ══════════════════════════════════════════════════════════════════════════════
//  АКАДЕМИЯ FPV — озвучка уроков
//  Файлы: /assets/audio/academy/*.mp3
// ══════════════════════════════════════════════════════════════════════════════

const BASE = '/assets/audio/academy/';

/** Карта клипов: lessonId → { demo: string[], try: string[], ok?: string[] } */
export const VOICE_MAP = {
    intro: {
        demo: ['intro_01.mp3', 'intro_02.mp3', 'intro_03.mp3', 'intro_04.mp3', 'intro_05.mp3'],
    },
    sticks: {
        demo: ['sticks_01.mp3', 'sticks_02.mp3', 'sticks_03.mp3'],
    },
    throttle: {
        demo: ['throttle_01.mp3', 'throttle_02.mp3', 'throttle_03.mp3'],
        try:  ['throttle_try.mp3'],
    },
    yaw: {
        demo: ['yaw_01.mp3', 'yaw_02.mp3', 'yaw_03.mp3'],
        try:  ['yaw_try.mp3'],
    },
    pitch: {
        demo: ['pitch_01.mp3', 'pitch_02.mp3', 'pitch_03.mp3'],
        try:  ['pitch_try.mp3'],
    },
    roll: {
        demo: ['roll_01.mp3', 'roll_02.mp3', 'roll_03.mp3'],
        try:  ['roll_try.mp3'],
    },
    combined: {
        demo: ['combined_01.mp3', 'combined_02.mp3', 'combined_03.mp3'],
        try:  ['combined_try.mp3'],
    },
    modes: {
        demo: ['modes_01.mp3', 'modes_02.mp3', 'modes_03.mp3'],
        try:  ['modes_try.mp3'],
    },
    safety: {
        demo: [
            'safety_01.mp3', 'safety_02.mp3', 'safety_03.mp3', 'safety_04.mp3',
            'safety_05.mp3', 'safety_06.mp3', 'safety_07.mp3', 'safety_08.mp3',
        ],
    },
    free: {
        try: ['free_01.mp3', 'free_02.mp3', 'free_03.mp3'],
    },
};

const COMMON = {
    yourTurn:   'common_your_turn.mp3',
    ok:         ['common_ok_01.mp3', 'common_ok_02.mp3'],
    lessonDone: 'common_lesson_done.mp3',
    academyDone:'common_academy_done.mp3',
};

/**
 * Менеджер озвучки Академии.
 * Один экземпляр на AcademyStage.
 */
export class AcademyVoice {
    constructor({ volume = 0.9 } = {}) {
        this.volume = volume;
        this.enabled = true;
        this._cache = new Map();       // file → Audio
        this._queue = [];              // [{file, onEnd?}]
        this._current = null;          // HTMLAudioElement | null
        this._playing = false;
        this._lessonId = null;
        this._phase = null;
        this._unlocked = false;        // после первого user-gesture
    }

    // ── Публичное API ────────────────────────────────────────────────────────

    /** Вкл/выкл озвучку */
    setEnabled(v) {
        this.enabled = !!v;
        if (!this.enabled) this.stop();
    }

    setVolume(v) {
        this.volume = Math.max(0, Math.min(1, v));
        if (this._current) this._current.volume = this.volume;
    }

    /**
     * Вызвать при смене урока / фазы.
     * @param {string} lessonId  — id из ACADEMY_LESSONS
     * @param {'demo'|'try'} phase
     * @param {{ autoStart?: boolean }} opts
     */
    onLessonPhase(lessonId, phase, { autoStart = true } = {}) {
        if (lessonId === this._lessonId && phase === this._phase) return;
        this._lessonId = lessonId;
        this._phase = phase;
        this.stop();

        if (!this.enabled) return;

        const map = VOICE_MAP[lessonId];
        if (!map) return;

        if (phase === 'demo' && map.demo?.length) {
            this._queue = map.demo.map(f => ({ file: f }));
            if (autoStart) this._playNext();
        } else if (phase === 'try') {
            // сначала «твоя очередь», потом конкретная задача урока
            this._queue = [];
            this._queue.push({ file: COMMON.yourTurn });
            if (map.try?.length) {
                for (const f of map.try) this._queue.push({ file: f });
            }
            if (autoStart) this._playNext();
        }
    }

    /** Успешное выполнение практики (один раз) */
    onPracticeDone({ isLastLesson = false } = {}) {
        if (!this.enabled) return;
        this.stop();

        const ok = COMMON.ok[Math.floor(Math.random() * COMMON.ok.length)];
        this._queue = [{ file: ok }];

        if (isLastLesson) {
            this._queue.push({ file: COMMON.academyDone });
        } else {
            this._queue.push({ file: COMMON.lessonDone });
        }
        this._playNext();
    }

    /** Полная остановка */
    stop() {
        if (this._current) {
            this._current.onended = null;
            this._current.pause();
            this._current.currentTime = 0;
            this._current = null;
        }
        this._queue = [];
        this._playing = false;
    }

    /** Нужно вызвать из любого user-gesture (клик «Начать», «Далее» и т.п.) */
    unlock() {
        if (this._unlocked) return;
        this._unlocked = true;
        // тихий dummy-play, чтобы разблокировать AudioContext в Safari/Chrome
        try {
            const a = new Audio();
            a.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
            a.volume = 0;
            a.play().catch(() => {});
        } catch (_) { /* ignore */ }
    }

    dispose() {
        this.stop();
        this._cache.clear();
    }

    // ── Внутреннее ───────────────────────────────────────────────────────────

    _getAudio(file) {
        let a = this._cache.get(file);
        if (!a) {
            a = new Audio(BASE + file);
            a.preload = 'auto';
            this._cache.set(file, a);
        }
        return a;
    }

    _playNext() {
        if (!this.enabled || this._queue.length === 0) {
            this._playing = false;
            this._current = null;
            return;
        }

        const { file, onEnd } = this._queue.shift();
        const audio = this._getAudio(file);
        audio.volume = this.volume;
        audio.currentTime = 0;

        this._current = audio;
        this._playing = true;

        audio.onended = () => {
            if (onEnd) onEnd();
            this._playNext();
        };

        const p = audio.play();
        if (p && typeof p.catch === 'function') {
            p.catch(err => {
                // Autoplay blocked — ждём unlock()
                console.warn('[AcademyVoice] play blocked:', file, err?.message);
                this._playing = false;
                // вернём клип в очередь, чтобы сыграть после unlock
                this._queue.unshift({ file, onEnd });
            });
        }
    }

    /** Есть ли сейчас что-то в очереди / играет */
    get isPlaying() {
        return this._playing;
    }
}