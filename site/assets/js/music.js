'use strict';

const SEMITONES_PER_OCTAVE = 12;
const CENTS_PER_SEMITONE = 100;
const CENTS_PER_OCTAVE = SEMITONES_PER_OCTAVE * CENTS_PER_SEMITONE;

const PITCH_CLASS_NAMES = [
    { natural: 'C' },
    { sharp: 'C♯', flat: 'D♭' },
    { natural: 'D' },
    { sharp: 'D♯', flat: 'E♭' },
    { natural: 'E' },
    { natural: 'F' },
    { sharp: 'F♯', flat: 'G♭' },
    { natural: 'G' },
    { sharp: 'G♯', flat: 'A♭' },
    { natural: 'A' },
    { sharp: 'A♯', flat: 'B♭' },
    { natural: 'B' },
];

const MIDI_NOTES = {
    A0: 21,
    'A#0': 22,
    B0: 23,
    C1: 24,
    'C#1': 25,
    D1: 26,
    'D#1': 27,
    E1: 28,
    F1: 29,
    'F#1': 30,
    G1: 31,
    'G#1': 32,
    A1: 33,
    'A#1': 34,
    B1: 35,
    C2: 36,
    'C#2': 37,
    D2: 38,
    'D#2': 39,
    E2: 40,
    F2: 41,
    'F#2': 42,
    G2: 43,
    'G#2': 44,
    A2: 45,
    'A#2': 46,
    B2: 47,
    C3: 48,
    'C#3': 49,
    D3: 50,
    'D#3': 51,
    E3: 52,
    F3: 53,
    'F#3': 54,
    G3: 55,
    'G#3': 56,
    A3: 57,
    'A#3': 58,
    B3: 59,
    C4: 60,
    'C#4': 61,
    D4: 62,
    'D#4': 63,
    E4: 64,
    F4: 65,
    'F#4': 66,
    G4: 67,
    'G#4': 68,
    A4: 69,
    'A#4': 70,
    B4: 71,
    C5: 72,
    'C#5': 73,
    D5: 74,
    'D#5': 75,
    E5: 76,
    F5: 77,
    'F#5': 78,
    G5: 79,
    'G#5': 80,
    A5: 81,
    'A#5': 82,
    B5: 83,
    C6: 84,
    'C#6': 85,
    D6: 86,
    'D#6': 87,
    E6: 88,
    F6: 89,
    'F#6': 90,
    G6: 91,
    'G#6': 92,
    A6: 93,
    'A#6': 94,
    B6: 95,
    C7: 96,
    'C#7': 97,
    D7: 98,
    'D#7': 99,
    E7: 100,
    F7: 101,
    'F#7': 102,
    G7: 103,
    'G#7': 104,
    A7: 105,
    'A#7': 106,
    B7: 107,
};

const DEFAULT_A4_FREQUENCY = 440;
const MINIMUM_SUPPORTED_MIDI = MIDI_NOTES.A0;
const MAXIMUM_SUPPORTED_MIDI = MIDI_NOTES.B7;
const INTERVALS = [
    { semitones: 0, name: 'Unison' },
    { semitones: 1, name: 'Minor 2nd' },
    { semitones: 2, name: 'Major 2nd' },
    { semitones: 3, name: 'Minor 3rd' },
    { semitones: 4, name: 'Major 3rd' },
    { semitones: 5, name: 'Perfect 4th' },
    { semitones: 6, name: 'Tritone' },
    { semitones: 7, name: 'Perfect 5th' },
    { semitones: 8, name: 'Minor 6th' },
    { semitones: 9, name: 'Major 6th' },
    { semitones: 10, name: 'Minor 7th' },
    { semitones: 11, name: 'Major 7th' },
    { semitones: 12, name: 'Octave' },
];

const CHORD_QUALITIES = {
    major: [0, 4, 7],
    minor: [0, 3, 7],
    diminished: [0, 3, 6],
    augmented: [0, 4, 8],
};

// Keep translation IDs independent of the names saved in settings.
const TUNER_TUNING_NAMES = {
    standard: 'standard',
    'drop-d': 'drop D',
    dadgad: 'DADGAD',
    'open-g': 'open G',
    'open-d': 'open D',
    'half-step-down': 'half step down',
    'standard-4-strings': 'standard (4 strings)',
    'standard-5-strings': 'standard (5 strings)',
    'standard-6-strings': 'standard (6 strings)',
    'standard-high-g': 'standard (high G)',
    'low-g': 'low G',
    baritone: 'baritone',
    'open-g-5-strings': 'open G (5 strings)',
    'double-c': 'double C',
    sawmill: 'sawmill',
    tenor: 'tenor',
    'standard-paired': 'standard (paired)',
};

const MELODY_SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    pentatonic: [0, 2, 4, 7, 9],
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

const SOLFEGE_NAMES = {
    0: ['do', 'Do'],
    2: ['re', 'Re'],
    4: ['mi', 'Mi'],
    5: ['fa', 'Fa'],
    7: ['so', 'So'],
    9: ['la', 'La'],
    11: ['ti', 'Ti'],
};

const TUNER_REFERENCE_NOTES = [
    MIDI_NOTES.A4,
    MIDI_NOTES['A#4'],
    MIDI_NOTES.B4,
    MIDI_NOTES.C4,
    MIDI_NOTES['C#4'],
    MIDI_NOTES.D4,
    MIDI_NOTES['D#4'],
    MIDI_NOTES.E4,
    MIDI_NOTES.F4,
    MIDI_NOTES['F#4'],
    MIDI_NOTES.G4,
    MIDI_NOTES['G#4'],
];

const TUNER_INSTRUMENTS = [
    {
        id: 'guitar',
        name: 'guitar',
        program: 25,
        tunings: [
            [
                'standard',
                [
                    MIDI_NOTES.E2,
                    MIDI_NOTES.A2,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.B3,
                    MIDI_NOTES.E4,
                ],
            ],
            [
                'drop-d',
                [
                    MIDI_NOTES.D2,
                    MIDI_NOTES.A2,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.B3,
                    MIDI_NOTES.E4,
                ],
            ],
            [
                'dadgad',
                [
                    MIDI_NOTES.D2,
                    MIDI_NOTES.A2,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.A3,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'open-g',
                [
                    MIDI_NOTES.D2,
                    MIDI_NOTES.G2,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.B3,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'open-d',
                [
                    MIDI_NOTES.D2,
                    MIDI_NOTES.A2,
                    MIDI_NOTES.D3,
                    MIDI_NOTES['F#3'],
                    MIDI_NOTES.A3,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'half-step-down',
                [
                    MIDI_NOTES['D#2'],
                    MIDI_NOTES['G#2'],
                    MIDI_NOTES['C#3'],
                    MIDI_NOTES['F#3'],
                    MIDI_NOTES['A#3'],
                    MIDI_NOTES['D#4'],
                ],
                'flat',
            ],
        ],
    },
    {
        id: 'bass-guitar',
        name: 'bass guitar',
        program: 33,
        tunings: [
            [
                'standard-4-strings',
                [MIDI_NOTES.E1, MIDI_NOTES.A1, MIDI_NOTES.D2, MIDI_NOTES.G2],
            ],
            [
                'drop-d',
                [MIDI_NOTES.D1, MIDI_NOTES.A1, MIDI_NOTES.D2, MIDI_NOTES.G2],
            ],
            [
                'standard-5-strings',
                [
                    MIDI_NOTES.B0,
                    MIDI_NOTES.E1,
                    MIDI_NOTES.A1,
                    MIDI_NOTES.D2,
                    MIDI_NOTES.G2,
                ],
            ],
            [
                'standard-6-strings',
                [
                    MIDI_NOTES.B0,
                    MIDI_NOTES.E1,
                    MIDI_NOTES.A1,
                    MIDI_NOTES.D2,
                    MIDI_NOTES.G2,
                    MIDI_NOTES.C3,
                ],
            ],
        ],
    },
    {
        id: 'violin',
        name: 'violin',
        program: 40,
        tunings: [
            [
                'standard',
                [MIDI_NOTES.G3, MIDI_NOTES.D4, MIDI_NOTES.A4, MIDI_NOTES.E5],
            ],
        ],
    },
    {
        id: 'viola',
        name: 'viola',
        program: 41,
        tunings: [
            [
                'standard',
                [MIDI_NOTES.C3, MIDI_NOTES.G3, MIDI_NOTES.D4, MIDI_NOTES.A4],
            ],
        ],
    },
    {
        id: 'cello',
        name: 'cello',
        program: 42,
        tunings: [
            [
                'standard',
                [MIDI_NOTES.C2, MIDI_NOTES.G2, MIDI_NOTES.D3, MIDI_NOTES.A3],
            ],
        ],
    },
    {
        id: 'double-bass',
        name: 'double bass',
        program: 43,
        tunings: [
            [
                'standard-4-strings',
                [MIDI_NOTES.E1, MIDI_NOTES.A1, MIDI_NOTES.D2, MIDI_NOTES.G2],
            ],
            [
                'standard-5-strings',
                [
                    MIDI_NOTES.B0,
                    MIDI_NOTES.E1,
                    MIDI_NOTES.A1,
                    MIDI_NOTES.D2,
                    MIDI_NOTES.G2,
                ],
            ],
        ],
    },
    {
        id: 'ukulele',
        name: 'ukulele',
        bankMSB: 8,
        program: 24,
        tunings: [
            [
                'standard-high-g',
                [MIDI_NOTES.G4, MIDI_NOTES.C4, MIDI_NOTES.E4, MIDI_NOTES.A4],
            ],
            [
                'low-g',
                [MIDI_NOTES.G3, MIDI_NOTES.C4, MIDI_NOTES.E4, MIDI_NOTES.A4],
            ],
            [
                'baritone',
                [MIDI_NOTES.D3, MIDI_NOTES.G3, MIDI_NOTES.B3, MIDI_NOTES.E4],
            ],
        ],
    },
    {
        id: 'banjo',
        name: 'banjo',
        program: 105,
        tunings: [
            [
                'open-g-5-strings',
                [
                    MIDI_NOTES.G4,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.B3,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'double-c',
                [
                    MIDI_NOTES.G4,
                    MIDI_NOTES.C3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.C4,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'sawmill',
                [
                    MIDI_NOTES.G4,
                    MIDI_NOTES.D3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.C4,
                    MIDI_NOTES.D4,
                ],
            ],
            [
                'tenor',
                [MIDI_NOTES.C3, MIDI_NOTES.G3, MIDI_NOTES.D4, MIDI_NOTES.A4],
            ],
        ],
    },
    {
        id: 'mandolin',
        name: 'mandolin',
        bankMSB: 16,
        program: 25,
        tunings: [
            [
                'standard-paired',
                [
                    MIDI_NOTES.G3,
                    MIDI_NOTES.G3,
                    MIDI_NOTES.D4,
                    MIDI_NOTES.D4,
                    MIDI_NOTES.A4,
                    MIDI_NOTES.A4,
                    MIDI_NOTES.E5,
                    MIDI_NOTES.E5,
                ],
            ],
        ],
    },
];

const MIDI_PERCUSSION_CHANNEL = 9;

function solfegeName(degree) {
    const [id, name] = SOLFEGE_NAMES[degree];
    return t(`solfege-${id}`, name);
}

function intervalName(interval) {
    return t(`interval-name-${interval.semitones}`, interval.name);
}

function chordQualityName(quality) {
    return t(
        `chord-quality-${quality}`,
        `${quality[0].toUpperCase()}${quality.slice(1)}`
    );
}

function pitchClassFromMidi(midi) {
    return (
        ((Math.round(midi) % SEMITONES_PER_OCTAVE) + SEMITONES_PER_OCTAVE) %
        SEMITONES_PER_OCTAVE
    );
}

function pitchClassName(pitchClass, accidental = null) {
    const names = PITCH_CLASS_NAMES[pitchClass];

    return (
        names.natural ?? names[accidental] ?? `${names.sharp} / ${names.flat}`
    );
}

function noteNameFromMidi(midi, accidental = null) {
    const roundedMidi = Math.round(midi);
    const pitchClass = pitchClassFromMidi(roundedMidi);
    const octave = Math.floor(roundedMidi / SEMITONES_PER_OCTAVE) - 1;
    const noteName = pitchClassName(pitchClass, accidental);

    return `${noteName}${octave}`;
}

function frequencyFromCents(referenceFrequency, cents) {
    return referenceFrequency * 2 ** (cents / CENTS_PER_OCTAVE);
}

function centsBetween(frequency, referenceFrequency) {
    return CENTS_PER_OCTAVE * Math.log2(frequency / referenceFrequency);
}

function nearestOctaveFrequency(frequency, referenceFrequency) {
    const octaveOffset = Math.round(Math.log2(referenceFrequency / frequency));

    return frequency * 2 ** octaveOffset;
}

function nearestNoteFromFrequency(
    frequency,
    referenceFrequency = DEFAULT_A4_FREQUENCY
) {
    const exactMidi =
        MIDI_NOTES.A4 +
        SEMITONES_PER_OCTAVE * Math.log2(frequency / referenceFrequency);
    const midi = Math.round(exactMidi);
    const targetFrequency =
        referenceFrequency *
        2 ** ((midi - MIDI_NOTES.A4) / SEMITONES_PER_OCTAVE);

    return {
        midi,
        noteName: noteNameFromMidi(midi),
        targetFrequency,
        cents: centsBetween(frequency, targetFrequency),
    };
}

const music = Object.freeze({
    centsBetween,
    chordQualityName,
    frequencyFromCents,
    intervalName,
    nearestNoteFromFrequency,
    nearestOctaveFrequency,
    noteNameFromMidi,
    pitchClassFromMidi,
    pitchClassName,
    solfegeName,

    CENTS_PER_OCTAVE,
    DEFAULT_A4_FREQUENCY,
    MAXIMUM_SUPPORTED_MIDI,
    MIDI_NOTES,
    MINIMUM_SUPPORTED_MIDI,
    PITCH_CLASS_NAMES,
    SEMITONES_PER_OCTAVE,

    CHORD_QUALITIES,
    INTERVALS,
    MELODY_SCALES,
    MIDI_PERCUSSION_CHANNEL,
    TUNER_INSTRUMENTS,
    TUNER_TUNING_NAMES,
    TUNER_REFERENCE_NOTES,
});
