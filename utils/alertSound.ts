// Loud in-app alert sounds for the admin pages (new order, order paid), generated with Web Audio.
// Browsers only allow audio after the user has interacted with the page, so one AudioContext is
// created and resumed on the first tap/click/key press, then reused for every alert.

type AlertKind = 'order' | 'paid';

let ctx: AudioContext | null = null;

const getContext = () => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
    }
    return ctx;
};

/** Call once on an admin page: unlocks audio on the first user gesture. */
export function primeAlertSound() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
        getContext()?.resume().catch(() => undefined);
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
}

// Notes (Hz) per alert: a rising three-note chime for a new order, a bright double chime for paid.
const MELODY: Record<AlertKind, number[]> = {
    order: [784, 988, 1319],
    paid: [1047, 1568, 1047, 1568],
};

/** Plays the alert twice (~2.5 s), near full volume through a compressor so it cuts through. */
export function playAlert(kind: AlertKind) {
    const audio = getContext();
    if (!audio) return;
    audio.resume().catch(() => undefined);
    try {
        const compressor = audio.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.ratio.value = 4;
        const master = audio.createGain();
        master.gain.value = 0.9;
        compressor.connect(master);
        master.connect(audio.destination);

        const notes = MELODY[kind];
        const step = 0.18;
        const start = audio.currentTime + 0.05;
        for (let repeat = 0; repeat < 2; repeat++) {
            notes.forEach((freq, i) => {
                const t = start + repeat * (notes.length * step + 0.45) + i * step;
                // Two oscillators (square + triangle) sound much louder on phone speakers than a sine.
                for (const type of ['square', 'triangle'] as OscillatorType[]) {
                    const osc = audio.createOscillator();
                    const gain = audio.createGain();
                    osc.type = type;
                    osc.frequency.setValueAtTime(freq, t);
                    gain.gain.setValueAtTime(0.0001, t);
                    gain.gain.exponentialRampToValueAtTime(type === 'square' ? 0.35 : 0.6, t + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.0001, t + step * 1.6);
                    osc.connect(gain);
                    gain.connect(compressor);
                    osc.start(t);
                    osc.stop(t + step * 1.7);
                }
            });
        }
    } catch { /* audio blocked */ }
    // Phones on silent still buzz.
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.([300, 120, 300, 120, 300]);
}
