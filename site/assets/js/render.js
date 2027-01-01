'use strict';

const MIDI_PIANO_ROLL_MAX_BARLINES = 10000;
const MIDI_PIANO_ROLL_BLACK_KEY_WIDTH = 0.6;
const MIDI_PIANO_ROLL_BLACK_KEY_LENGTH = 0.675;
const MIDI_PIANO_ROLL_BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
const MIDI_PIANO_ROLL_EDGE_KEY_SIZE = 0.5;
const MIDI_PIANO_ROLL_KEY_OFFSETS = [
    0, 0.7, 1, 1.7, 2, 3, 3.7, 4, 4.7, 5, 5.7, 6,
];
const MIDI_PIANO_ROLL_NOTE_GAP_REM = 0.125;
const MIDI_PIANO_ROLL_MAX_COLUMN_WIDTH_REM = 2.5;
const MIDI_PIANO_ROLL_MIN_NOTE_WIDTH_REM = 0.6;
const MIDI_PIANO_ROLL_REM_PER_QUARTER = 7.5;
const MIDI_PIANO_ROLL_ROW_HEIGHT_REM = 1.5;
const RHYTHM_SHEET_CORRECT_CENTS = 25;
const RHYTHM_SHEET_SCORE_SELECTOR = '#rhythm-sheet-score';
const SHEET_BAR_PADDING_REM = 1.25;
const TUNER_PLOT_PADDING_SEMITONES = 7;

// Sheet rendering

const sheetScoreViews = new WeakMap();
const sheetNotationViews = new WeakMap();
const midiSheetHighlightStates = new WeakMap();

function updateSheetLane(view) {
    if (view.position === null) {
        return;
    }

    view.lane.style.transform = `translateX(${view.playLinePosition - view.layout.playbackPosition(view.position)}rem)`;
    updateSheetWindow(view);
}

function sheetRenderableIndexAtOrAfter(renderables, position) {
    let low = 0;
    let high = renderables.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (renderables[middle].start < position) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

function updateSheetWindow(view, force = false) {
    if (!view.virtualized || view.position === null) {
        return;
    }

    const visibleUnits =
        (view.widthRem / view.layout.barWidth) * view.notation.meter.units;
    const leftUnits = visibleUnits * (view.playLinePercentage / 100);
    const rightUnits = visibleUnits - leftUnits;
    const start = view.position - leftUnits - view.notation.meter.units;
    const end = view.position + rightUnits + view.notation.meter.units;
    const refreshMargin = view.notation.meter.units / 4;
    if (
        !force &&
        start >= view.windowStart + refreshMargin &&
        end <= view.windowEnd - refreshMargin
    ) {
        return;
    }

    view.windowStart = start - refreshMargin * 2;
    view.windowEnd = end + refreshMargin * 2;
    const firstIndex = sheetRenderableIndexAtOrAfter(
        view.renderables,
        view.windowStart
    );
    const wanted = new Set();
    for (
        let index = firstIndex - 1;
        index >= 0 && view.renderablePrefixEnds[index] > view.windowStart;
        index -= 1
    ) {
        const renderable = view.renderables[index];
        if (renderable.end > view.windowStart) {
            wanted.add(renderable);
        }
    }
    for (let index = firstIndex; index < view.renderables.length; index += 1) {
        const renderable = view.renderables[index];
        if (renderable.start >= view.windowEnd) {
            break;
        }
        if (renderable.end <= view.windowStart) {
            continue;
        }
        wanted.add(renderable);
    }
    const orderedWanted = [...wanted].sort(
        (left, right) => left.order - right.order
    );
    for (const renderable of orderedWanted) {
        if (view.rendered.has(renderable)) {
            continue;
        }

        const nodes = [renderable.create()].flat();
        const fragment = document.createDocumentFragment();
        for (const node of nodes) {
            if (
                renderable.noteIndex !== null &&
                view.highlighted.has(renderable.noteIndex)
            ) {
                node.classList.add('is-current');
            }
            fragment.append(node);
            if (renderable.noteIndex !== null) {
                view.noteElements[renderable.noteIndex].add(node);
            }
        }
        let reference = null;
        let referenceOrder = Infinity;
        for (const [candidate, candidateNodes] of view.rendered) {
            if (
                candidate.order > renderable.order &&
                candidate.order < referenceOrder
            ) {
                reference = candidateNodes[0];
                referenceOrder = candidate.order;
            }
        }
        view.lane.insertBefore(fragment, reference);
        view.rendered.set(renderable, nodes);
    }

    for (const [renderable, nodes] of view.rendered) {
        if (wanted.has(renderable)) {
            continue;
        }
        for (const node of nodes) {
            node.remove();
            if (renderable.noteIndex !== null) {
                view.noteElements[renderable.noteIndex].delete(node);
            }
        }
        view.rendered.delete(renderable);
    }
}

const sheetScoreResizeObserver = new ResizeObserver((entries) => {
    const rootFontSize = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize
    );
    for (const entry of entries) {
        const view = sheetScoreViews.get(entry.target);
        if (!view) {
            continue;
        }

        view.rootFontSize = rootFontSize;
        view.playLinePosition =
            (entry.contentRect.width * view.playLinePercentage) /
            100 /
            rootFontSize;
        view.widthRem = entry.contentRect.width / rootFontSize;
        updateSheetWindow(view, true);
        updateSheetLane(view);
    }
});

function cacheSheetScoreView(
    score,
    scoreElement,
    lane,
    noteElements,
    renderables,
    virtualized
) {
    destroySheetScore(score);
    const playLinePercentage = Number.parseFloat(
        getComputedStyle(scoreElement).getPropertyValue(
            '--sheet-play-line-position'
        )
    );
    const rootFontSize = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize
    );
    let maximumRenderableEnd = -Infinity;
    const view = {
        element: scoreElement,
        highlighted: new Set(),
        lane,
        layout: notation.createSheetLayout(score),
        noteElements,
        notation: score,
        playLinePercentage,
        playLinePosition:
            (scoreElement.clientWidth * playLinePercentage) /
            100 /
            rootFontSize,
        position: null,
        renderables,
        renderablePrefixEnds: renderables.map((renderable) => {
            maximumRenderableEnd = Math.max(
                maximumRenderableEnd,
                renderable.end
            );
            return maximumRenderableEnd;
        }),
        rendered: new Map(),
        rootFontSize,
        virtualized,
        widthRem: scoreElement.clientWidth / rootFontSize,
        windowEnd: -Infinity,
        windowStart: Infinity,
    };
    sheetNotationViews.set(score, view);
    sheetScoreViews.set(scoreElement, view);
    sheetScoreResizeObserver.observe(scoreElement);
}

function destroySheetScore(score) {
    const view = sheetNotationViews.get(score);
    if (!view) {
        return;
    }

    sheetScoreResizeObserver.unobserve(view.element);
    sheetScoreViews.delete(view.element);
    sheetNotationViews.delete(score);
}

function positionSheetLane(score, scoreSelector, position) {
    const view = sheetNotationViews.get(score);
    if (!view) {
        throw new Error(
            t(
                'notation-not-rendered',
                { selector: scoreSelector },
                'Sheet score is not rendered: {selector}'
            )
        );
    }

    view.position = position;
    updateSheetLane(view);
}

function renderSheetScore(score, scoreSelector, options = {}) {
    const {
        barGlide = false,
        countIn = false,
        durationGuide = false,
        initialPosition = countIn ? -score.meter.units : 0,
        pitchGuide = false,
        virtualize = false,
    } = options;
    const scoreElement = document.querySelector(scoreSelector);
    const scoreStyles = getComputedStyle(scoreElement);
    const rem = (property) =>
        Number.parseFloat(scoreStyles.getPropertyValue(property));
    const beamThickness = rem('--sheet-beam-thickness');
    const noteheadY = rem('--sheet-notehead-y');
    const stemLength = rem('--sheet-stem-length');
    const beamWidthExtension = rem('--sheet-beam-width-extension');
    const beamStemInset = rem('--sheet-beam-stem-inset');
    const beamLevelSpacing = 0.35;
    const beamGeometry = Object.fromEntries(
        ['up', 'down'].map((direction) => [
            direction,
            {
                stemX: rem(`--sheet-${direction}-stem-x`),
                beamX: rem(`--sheet-${direction}-beam-x`),
                noteY: rem(`--sheet-${direction}-note-y`),
                layoutY: rem(`--sheet-${direction}-layout-y`),
                stemAtNoteInset: rem(`--sheet-${direction}-stem-note-inset`),
            },
        ])
    );
    const { units } = score.meter;
    const clefDefinition = notation.CLEFS[score.clef];
    const layout = notation.createSheetLayout(score);
    const staff = document.createElement('span');
    staff.className = 'sheet-staff';
    staff.setAttribute('aria-hidden', 'true');
    for (let lineIndex = 0; lineIndex < 5; lineIndex += 1) {
        staff.append(document.createElement('span'));
    }
    const lane = document.createElement('div');
    lane.className = 'sheet-lane';
    const noteElements = Array.from(
        { length: score.phrase.length },
        () => new Set()
    );
    const renderables = [];
    const addRenderable = (start, end, create, noteIndex = null) => {
        if (!virtualize) {
            const nodes = [create()].flat();
            lane.append(...nodes);
            if (noteIndex !== null) {
                for (const node of nodes) {
                    noteElements[noteIndex].add(node);
                }
            }
            return;
        }
        renderables.push({
            create,
            end,
            noteIndex,
            order: renderables.length,
            start,
        });
    };
    if (countIn) {
        for (let index = 0; index < units; index += 1) {
            addRenderable(index - units, index - units + 1, () => {
                const marker = document.createElement('span');
                marker.className = 'sheet-count-marker';
                marker.dataset.sheetCountIndex = String(index);
                marker.style.left = `${layout.writtenPosition(index - units)}rem`;
                marker.textContent = String(index + 1);
                return marker;
            });
        }
    }
    for (let bar = 0; bar <= score.bars; bar += 1) {
        addRenderable(bar * units, bar * units + 0.000001, () => {
            const line = document.createElement('span');
            line.className = 'sheet-barline';
            line.style.left = `${bar * layout.barWidth}rem`;
            line.textContent = bar === score.bars ? '𝄂' : '𝄀';
            return line;
        });

        if ((barGlide || durationGuide) && bar > 0 && bar < score.bars) {
            addRenderable(bar * units, bar * units + 0.000001, () => {
                const glide = document.createElement('span');
                glide.className = 'sheet-bar-glide';
                glide.style.left = `${bar * layout.barWidth - SHEET_BAR_PADDING_REM}rem`;
                glide.style.width = `${SHEET_BAR_PADDING_REM * 2}rem`;
                glide.setAttribute('aria-hidden', 'true');
                for (let index = 0; index < 5; index += 1) {
                    const chevron = document.createElement('span');
                    chevron.textContent = '›';
                    glide.append(chevron);
                }
                return glide;
            });
        }
    }
    addRenderable(0, 0.000001, () => {
        const heading = document.createElement('span');
        heading.className = 'sheet-score-heading';
        heading.style.left = `${layout.writtenPosition(0)}rem`;
        const clef = document.createElement('span');
        clef.className = `sheet-clef sheet-clef-${score.clef}`;
        clef.textContent = clefDefinition.symbol;
        clef.title = t(
            `notation-clef-${score.clef}-title`,
            `${score.clef[0].toUpperCase()}${score.clef.slice(1)} clef`
        );
        const signature = document.createElement('span');
        signature.className = 'sheet-signature';
        signature.title =
            score.signature === '4/4'
                ? t('notation-common-time', 'Common time (4/4)')
                : score.signature === '2/2'
                  ? t('notation-cut-time', 'Cut time (2/2)')
                  : t(
                        'notation-time',
                        { signature: score.signature },
                        '{signature} time'
                    );
        if (notation.SIGNATURE_SYMBOLS[score.signature]) {
            signature.textContent = notation.SIGNATURE_SYMBOLS[score.signature];
        } else {
            signature.classList.add('is-numeric');
            const [top, bottom] = score.signature.split('/');
            for (const number of [top, bottom]) {
                const row = document.createElement('span');
                row.textContent = number;
                signature.append(row);
            }
        }
        heading.append(clef, signature);
        return heading;
    });

    const writtenNotes = score.phrase
        .flatMap((note, noteIndex) =>
            notation.sheetNoteSegments(note).map((segment, segmentIndex) => ({
                note,
                noteIndex,
                segment,
                segmentIndex,
                staffStep: note.rest
                    ? null
                    : (note.staffStep ??
                      notation.diatonicPositionFromMidi(
                          note.writtenMidi ?? note.midi
                      ) -
                          notation.diatonicPositionFromMidi(
                              clefDefinition.bottomLineMidi
                          )),
                value: notation.sheetNoteValue(segment, score.meter),
            }))
        )
        .sort(
            (left, right) =>
                left.segment.beat - right.segment.beat ||
                Number(left.segmentIndex === 0) -
                    Number(right.segmentIndex === 0) ||
                left.note.beat - right.note.beat ||
                left.noteIndex - right.noteIndex
        );
    const chordStemDirections = new Map();
    for (const writtenNote of writtenNotes) {
        if (writtenNote.note.rest) {
            continue;
        }
        const key = writtenNote.segment.beat;
        const chord = chordStemDirections.get(key) ?? [];
        chord.push(writtenNote);
        chordStemDirections.set(key, chord);
    }
    for (const chord of chordStemDirections.values()) {
        if (chord.length < 2) {
            continue;
        }
        const averageStaffStep =
            chord.reduce((sum, note) => sum + note.staffStep, 0) / chord.length;
        for (const writtenNote of chord) {
            writtenNote.chordStemDown = averageStaffStep > 4;
        }
    }
    const activeAccidentals = new Map();

    for (const writtenNote of writtenNotes) {
        if (
            writtenNote.note.rest ||
            writtenNote.note.percussionName ||
            writtenNote.segmentIndex > 0
        ) {
            continue;
        }

        const bar = notation.sheetPositionFloor(
            writtenNote.segment.beat,
            units
        );
        const writtenMidi =
            writtenNote.note.writtenMidi ?? writtenNote.note.midi;
        const staffPosition = notation.diatonicPositionFromMidi(writtenMidi);
        const accidentalKey = `${bar}:${staffPosition}`;
        const sharpened =
            !music.PITCH_CLASS_NAMES[music.pitchClassFromMidi(writtenMidi)]
                .natural;
        const activeAccidental = activeAccidentals.get(accidentalKey) ?? false;

        if (sharpened !== activeAccidental) {
            writtenNote.accidental = sharpened ? '♯' : '♮';
            activeAccidentals.set(accidentalKey, sharpened);
        }
    }
    const beamMembership = new Map();
    const candidateBeamGroups = notation.sheetBeamGroups(
        writtenNotes,
        score.meter
    );
    const beamGroups = [];
    const beamLayouts = new Map();

    for (const group of candidateBeamGroups) {
        const stemDirection = group[0].writtenNotes[0].note.stemDirection;
        const averageStaffStep =
            group.reduce(
                (sum, event) =>
                    sum +
                    event.writtenNotes.reduce(
                        (eventSum, note) => eventSum + note.staffStep,
                        0
                    ),
                0
            ) /
            group.reduce(
                (count, event) => count + event.writtenNotes.length,
                0
            );
        const stemDown =
            stemDirection === 'down' ||
            (stemDirection !== 'up' && averageStaffStep > 4);
        const geometry = beamGeometry[stemDown ? 'down' : 'up'];
        const noteYOffset = geometry.noteY;
        const stemStaffStep = (event) =>
            stemDown
                ? Math.max(...event.writtenNotes.map((note) => note.staffStep))
                : Math.min(...event.writtenNotes.map((note) => note.staffStep));
        const chordSpan = (event) =>
            (Math.max(...event.writtenNotes.map((note) => note.staffStep)) -
                Math.min(...event.writtenNotes.map((note) => note.staffStep))) *
            0.375;
        const xStart =
            layout.writtenPosition(group[0].segment.beat) + geometry.beamX;
        const xEnd =
            layout.writtenPosition(group.at(-1).segment.beat) + geometry.beamX;
        const firstNoteY =
            noteheadY - stemStaffStep(group[0]) * 0.375 + noteYOffset;
        const lastNoteY =
            noteheadY - stemStaffStep(group.at(-1)) * 0.375 + noteYOffset;
        const firstNaturalStemLength = stemLength + chordSpan(group[0]);
        const naturalStemLength = stemDown
            ? firstNaturalStemLength
            : -firstNaturalStemLength;
        let yStart = firstNoteY + naturalStemLength;
        const maximumSlopeRise = group.length === 2 ? 0.75 : 0.375;
        let yEnd =
            yStart +
            clamp(lastNoteY - firstNoteY, -maximumSlopeRise, maximumSlopeRise);
        yStart += geometry.layoutY;
        yEnd += geometry.layoutY;
        const slope = (yEnd - yStart) / (xEnd - xStart);
        const maximumBeamValue = Math.max(
            ...group.map((event) => event.value.value)
        );
        const additionalBeamLevels = Math.log2(maximumBeamValue / 8);
        const minimumStemExtension = Math.max(
            stemLength * 0.75,
            additionalBeamLevels * beamLevelSpacing + beamThickness * 2
        );
        const minimumStemLengths = group.map(
            (event) => chordSpan(event) + minimumStemExtension
        );
        const maximumStemLengths = group.map(
            (event) => chordSpan(event) + stemLength * 1.5
        );
        const stemLengths = group.map((event) => {
            const x =
                layout.writtenPosition(event.segment.beat) + geometry.stemX;
            const noteY =
                noteheadY -
                stemStaffStep(event) * 0.375 +
                noteYOffset +
                geometry.stemAtNoteInset;
            const beamY =
                yStart +
                (x - xStart) * slope +
                (stemDown ? -beamStemInset : beamThickness + beamStemInset);
            return stemDown ? beamY - noteY : noteY - beamY;
        });
        const minimumOffset = stemDown
            ? Math.max(
                  ...stemLengths.map(
                      (length, index) => minimumStemLengths[index] - length
                  )
              )
            : Math.max(
                  ...stemLengths.map(
                      (length, index) => length - maximumStemLengths[index]
                  )
              );
        const maximumOffset = stemDown
            ? Math.min(
                  ...stemLengths.map(
                      (length, index) => maximumStemLengths[index] - length
                  )
              )
            : Math.min(
                  ...stemLengths.map(
                      (length, index) => length - minimumStemLengths[index]
                  )
              );
        const stemOffset =
            minimumOffset <= maximumOffset
                ? clamp(0, minimumOffset, maximumOffset)
                : stemDown
                  ? Math.max(0, minimumOffset)
                  : Math.min(0, maximumOffset);
        yStart += stemOffset;
        yEnd += stemOffset;
        const beamLayout = {
            stemDown,
            noteYOffset,
            xStart,
            xEnd,
            yStart,
            yEnd,
        };
        beamGroups.push(group);
        beamLayouts.set(group, beamLayout);

        for (const event of group) {
            event.stemStaffStep = stemStaffStep(event);
            for (const writtenNote of event.writtenNotes) {
                beamMembership.set(writtenNote, beamLayout);
            }
        }
    }

    for (const writtenNote of writtenNotes) {
        if (writtenNote.note.rest) {
            continue;
        }
        writtenNote.stemDown =
            beamMembership.get(writtenNote)?.stemDown ??
            (writtenNote.note.stemDirection
                ? writtenNote.note.stemDirection === 'down'
                : undefined) ??
            writtenNote.chordStemDown ??
            writtenNote.staffStep >= 4;
    }
    const writtenNotesBySegment = new Map(
        writtenNotes.map((writtenNote) => [
            `${writtenNote.noteIndex}:${writtenNote.segmentIndex}`,
            writtenNote,
        ])
    );

    for (const writtenNote of writtenNotes) {
        const { note, noteIndex, segment, staffStep, value } = writtenNote;
        const beam = beamMembership.get(writtenNote);

        const x = layout.writtenPosition(segment.beat);
        const width =
            layout.writtenPosition(segment.beat + segment.duration, 'end') - x;
        addRenderable(
            segment.beat,
            segment.beat + segment.duration,
            () => {
                const element = document.createElement('span');
                element.className = `sheet-lane-note${note.rest ? ' is-rest' : ''}`;
                element.dataset.sheetNoteIndex = String(noteIndex);
                element.style.left = `${x}rem`;
                element.style.width = `${width}rem`;
                const name = notation.sheetNoteName(segment, score.meter);
                const duration = notation.sheetDurationLabel(segment.duration);
                const unit = notation.sheetDurationUnit(score.meter);
                if (note.rest) {
                    element.title = t(
                        'notation-rest-title',
                        { name, duration, unit },
                        '{name} rest - {duration} {unit}'
                    );
                } else {
                    const pitch =
                        note.percussionName ??
                        music.noteNameFromMidi(note.midi, 'sharp');
                    const tied = notation.sheetNoteSegments(note).length > 1;
                    element.title = tied
                        ? t(
                              'notation-tied-note-title',
                              { pitch, name, duration, unit },
                              '{pitch} {name} note tied - {duration} {unit}'
                          )
                        : t(
                              'notation-note-title',
                              { pitch, name, duration, unit },
                              '{pitch} {name} note - {duration} {unit}'
                          );
                }
                const symbol = document.createElement('span');
                symbol.className = 'sheet-note-symbol';
                symbol.setAttribute('aria-hidden', 'true');
                symbol.classList.add(`is-${value.name}`);
                symbol.textContent = `${note.rest ? value.rest : value.symbol}${value.dotted ? '.' : ''}`;
                if (!note.rest) {
                    symbol.style.setProperty('--staff-step', String(staffStep));
                    symbol.classList.toggle(
                        'is-stem-down',
                        writtenNote.stemDown && value.name !== 'whole'
                    );
                    if (beam) {
                        symbol.classList.add('is-beamed');
                        symbol.textContent = note.percussionNotehead ?? '𝅘';
                    } else if (note.percussionNotehead) {
                        const flag =
                            value.value >= 8
                                ? String.fromCodePoint(
                                      0x1d16d + Math.log2(value.value / 4)
                                  )
                                : '';
                        symbol.textContent = `${note.percussionNotehead}${value.value > 1 ? '𝅥' : ''}${flag}`;
                    } else {
                        symbol.textContent = value.symbol;
                    }
                    if (writtenNote.accidental) {
                        const accidental = document.createElement('span');
                        accidental.className = 'sheet-note-accidental';
                        accidental.setAttribute('aria-hidden', 'true');
                        accidental.style.setProperty(
                            '--staff-step',
                            String(staffStep)
                        );
                        accidental.textContent = writtenNote.accidental;
                        element.append(accidental);
                    }
                    if (value.dotted) {
                        const dot = document.createElement('span');
                        dot.className = 'sheet-note-dot';
                        dot.style.setProperty(
                            '--staff-step',
                            String(
                                staffStep % 2 === 0 ? staffStep + 1 : staffStep
                            )
                        );
                        element.append(dot);
                    }
                    const ledgerSteps = [];
                    for (let step = -2; step >= staffStep; step -= 2) {
                        ledgerSteps.push(step);
                    }
                    for (let step = 10; step <= staffStep; step += 2) {
                        ledgerSteps.push(step);
                    }
                    for (const ledgerStep of ledgerSteps) {
                        const ledger = document.createElement('span');
                        ledger.className = 'sheet-ledger-line';
                        ledger.style.setProperty(
                            '--staff-step',
                            String(ledgerStep)
                        );
                        element.append(ledger);
                    }
                    if (note.octaveSymbol && writtenNote.segmentIndex === 0) {
                        const octave = document.createElement('span');
                        octave.className = `sheet-note-octave is-${note.octaveBelow ? 'below' : 'above'}`;
                        octave.textContent = note.octaveSymbol;
                        element.append(octave);
                    }
                } else {
                    symbol.textContent = `${value.rest}${value.dotted ? '.' : ''}`;
                }
                element.append(symbol);
                if (durationGuide) {
                    const track = document.createElement('span');
                    track.className = 'rhythm-sheet-duration-track';
                    element.append(track);
                }
                return element;
            },
            noteIndex
        );
    }

    for (const group of beamGroups) {
        addRenderable(
            group[0].segment.beat,
            group.at(-1).segment.beat + group.at(-1).segment.duration,
            () => {
                const elements = [];
                const beamLayout = beamLayouts.get(group);
                const { stemDown, noteYOffset, xStart, xEnd, yStart, yEnd } =
                    beamLayout;
                const geometry = beamGeometry[stemDown ? 'down' : 'up'];
                const slope = (yEnd - yStart) / (xEnd - xStart);
                const beamYAt = (x) => yStart + (x - xStart) * slope;
                const appendBeamAt = (startX, endX, level = 0) => {
                    const offset =
                        level *
                        (stemDown ? -beamLevelSpacing : beamLevelSpacing);
                    const beamInset = stemDown ? -beamThickness : beamThickness;
                    const startY = beamYAt(startX) + offset + beamInset;
                    const endY = beamYAt(endX) + offset + beamInset;
                    const top = Math.min(startY, endY);
                    const leftTop = startY - top;
                    const rightTop = endY - top;
                    const beam = document.createElement('span');
                    beam.className = `sheet-beam${level > 0 ? ' is-secondary' : ''}`;
                    beam.style.left = `${startX}rem`;
                    beam.style.top = `${top}rem`;
                    beam.style.width = `${endX - startX}rem`;
                    beam.style.height = `${Math.abs(endY - startY) + beamThickness}rem`;
                    beam.style.clipPath = `polygon(0 ${leftTop}rem, 100% ${rightTop}rem, 100% ${rightTop + beamThickness}rem, 0 ${leftTop + beamThickness}rem)`;
                    elements.push(beam);
                };
                const beamX = (event) =>
                    layout.writtenPosition(event.segment.beat) + geometry.beamX;
                const appendBeam = (start, end, level = 0) => {
                    appendBeamAt(
                        beamX(start),
                        beamX(end) + beamWidthExtension,
                        level
                    );
                };

                appendBeam(group[0], group.at(-1));

                for (const event of group) {
                    const x =
                        layout.writtenPosition(event.segment.beat) +
                        geometry.stemX;
                    const noteY =
                        noteheadY -
                        event.stemStaffStep * 0.375 +
                        noteYOffset +
                        geometry.stemAtNoteInset;
                    const beamY =
                        beamYAt(x) +
                        (stemDown
                            ? -beamStemInset
                            : beamThickness + beamStemInset);
                    const stem = document.createElement('span');
                    stem.className = 'sheet-beam-stem';
                    stem.style.left = `${x}rem`;
                    stem.style.top = `${Math.min(noteY, beamY)}rem`;
                    stem.style.height = `${Math.abs(noteY - beamY)}rem`;
                    elements.push(stem);
                }

                const appendAdditionalBeams = (beamValue, level) => {
                    let levelGroup = [];
                    const finishLevelGroup = () => {
                        if (levelGroup.length > 1) {
                            appendBeam(levelGroup[0], levelGroup.at(-1), level);
                        } else if (levelGroup.length === 1) {
                            const note = levelGroup[0];
                            const index = group.indexOf(note);
                            const previous = group[index - 1];
                            const next = group[index + 1];
                            const previousDistance = previous
                                ? note.segment.beat - previous.segment.beat
                                : Infinity;
                            const nextDistance = next
                                ? next.segment.beat - note.segment.beat
                                : Infinity;
                            const pointsRight =
                                nextDistance <= previousDistance;
                            const neighbor = pointsRight ? next : previous;
                            const noteX = beamX(note);
                            const hookLength =
                                Math.abs(beamX(neighbor) - noteX) / 2;
                            appendBeamAt(
                                pointsRight ? noteX : noteX - hookLength,
                                pointsRight ? noteX + hookLength : noteX,
                                level
                            );
                        }
                        levelGroup = [];
                    };

                    for (const event of group) {
                        if (event.value.value >= beamValue) {
                            levelGroup.push(event);
                        } else {
                            finishLevelGroup();
                        }
                    }
                    finishLevelGroup();
                };

                const maximumBeamValue = Math.max(
                    ...group.map((event) => event.value.value)
                );
                for (
                    let beamValue = 16, level = 1;
                    beamValue <= maximumBeamValue;
                    beamValue *= 2, level += 1
                ) {
                    appendAdditionalBeams(beamValue, level);
                }
                return elements;
            }
        );
    }

    score.phrase.forEach((note, noteIndex) => {
        const segments = notation.sheetNoteSegments(note);
        const staffStep = note.rest
            ? null
            : (note.staffStep ??
              notation.diatonicPositionFromMidi(note.writtenMidi ?? note.midi) -
                  notation.diatonicPositionFromMidi(
                      clefDefinition.bottomLineMidi
                  ));

        for (
            let segmentIndex = 0;
            segmentIndex < segments.length - 1;
            segmentIndex += 1
        ) {
            const continuation = writtenNotesBySegment.get(
                `${noteIndex}:${segmentIndex + 1}`
            );
            const start =
                layout.writtenPosition(segments[segmentIndex].beat) + 1.1;
            const end =
                layout.writtenPosition(segments[segmentIndex + 1].beat) + 0.55;
            addRenderable(
                segments[segmentIndex].beat,
                segments[segmentIndex + 1].beat,
                () => {
                    const tie = document.createElement('span');
                    tie.className = `sheet-tie ${continuation?.stemDown ? 'is-above' : 'is-below'}`;
                    tie.dataset.sheetNoteIndex = String(noteIndex);
                    tie.style.left = `${start}rem`;
                    tie.style.width = `${end - start}rem`;
                    tie.style.setProperty('--staff-step', String(staffStep));
                    tie.setAttribute('aria-hidden', 'true');
                    return tie;
                },
                noteIndex
            );
        }
    });
    renderables.sort(
        (left, right) => left.start - right.start || left.end - right.end
    );
    const playLine = document.createElement('span');
    playLine.className = 'sheet-play-line';
    const scoreElements = [staff, lane, playLine];
    if (pitchGuide) {
        const pitchLine = document.createElement('span');
        pitchLine.className = 'sheet-pitch-line';
        pitchLine.hidden = true;
        pitchLine.setAttribute('aria-hidden', 'true');
        scoreElements.push(pitchLine);
    }
    scoreElement.replaceChildren(...scoreElements);
    cacheSheetScoreView(
        score,
        scoreElement,
        lane,
        noteElements,
        renderables,
        virtualize
    );
    positionSheetLane(score, scoreSelector, initialPosition);
}
// Practice

function answerStateClass(answer, selected, correct) {
    if (selected === null) {
        return null;
    }

    if (answer === correct) {
        return answer === selected ? 'is-correct' : 'is-target';
    }

    return answer === selected ? 'is-incorrect' : null;
}

function renderSetting(name, value) {
    for (const element of getSettings(name)) {
        if (
            isHtmlInputElement(element) &&
            ['checkbox', 'radio'].includes(element.type)
        ) {
            element.checked = Boolean(value);
            continue;
        }

        if (
            isHtmlSelectElement(element) &&
            ![...element.options].some(
                (option) => option.value === String(value)
            )
        ) {
            continue;
        }

        element.value = String(value);
    }
}

function renderSettings(settings) {
    for (const [group, groupSettings] of Object.entries(settings)) {
        if (groupSettings && typeof groupSettings === 'object') {
            for (const [setting, value] of Object.entries(groupSettings)) {
                renderSetting(`${group}-${setting}`, value);
            }
        }
    }
}

function clearPracticeResult(outputName) {
    const result = getOutput(outputName);
    result.classList.remove('is-correct', 'is-incorrect');
    result.replaceChildren();
}

function renderPracticeResult(outputName, correct, text) {
    const result = getOutput(outputName);
    const icon = document.createElement('strong');
    result.classList.add(correct ? 'is-correct' : 'is-incorrect');
    icon.textContent = correct ? '✓' : '✕';
    result.replaceChildren(icon, document.createTextNode(` ${text}`));
}

function renderPlayedNotes(outputName, text) {
    const playedNotes = document.createElement('div');
    playedNotes.className = 'played-notes';
    playedNotes.textContent = text;
    getOutput(outputName).append(playedNotes);
}

function setAnswerOptionState(button, answer, selected, correct) {
    button.classList.remove('is-correct', 'is-incorrect', 'is-target');
    const stateClass = answerStateClass(answer, selected, correct);
    if (stateClass) {
        button.classList.add(stateClass);
    }
}

function renderMicrophoneState() {
    const state = engine.microphoneState;
    const label = {
        [engine.MICROPHONE_STATES.UNPROMPTED]: t(
            'microphone-enable',
            'Enable microphone'
        ),
        [engine.MICROPHONE_STATES.DENIED]: t(
            'microphone-retry',
            'Retry microphone access'
        ),
        [engine.MICROPHONE_STATES.LISTENING]: t(
            'microphone-disable',
            'Disable microphone'
        ),
        [engine.MICROPHONE_STATES.PAUSED]: t(
            'microphone-enable',
            'Enable microphone'
        ),
    }[state];
    getOutput('tuner-tuning-microphone-label').textContent = label;
    for (const button of getActions('global-microphone-toggle')) {
        button.dataset.microphoneState = state;
        button.setAttribute(
            'aria-pressed',
            String(state === engine.MICROPHONE_STATES.LISTENING)
        );
        button.setAttribute('aria-label', label);
        button.title = label;
    }
}

function renderVolume(volume, icon) {
    getOutput('global-volume-percent').textContent =
        `${Math.round(volume * 100)}%`;
    getOutput('global-volume-icon').textContent = icon;
    const button = getAction('global-volume-toggle');
    const label =
        volume === 0
            ? t('global-restore-volume', 'Restore volume')
            : t('global-mute-volume', 'Mute volume');
    button.setAttribute('aria-label', label);
    button.title = label;
}

function renderSettingValue(settingName, value) {
    for (const setting of getSettings(settingName)) {
        setting.value = String(value);
    }
}

function renderInputValue(inputName, value) {
    for (const input of getInputs(inputName)) {
        input.value = String(value);
    }
}

function renderSettingSelectedIndex(settingName, index) {
    for (const setting of getSettings(settingName)) {
        setting.selectedIndex = index;
    }
}

function renderSettingError(setting, message) {
    setting.setCustomValidity(message);
    setting.reportValidity();
}

function clearSettingError(setting) {
    setting.setCustomValidity('');
}

function clearSettingErrors(settings) {
    for (const setting of settings) {
        clearSettingError(setting);
    }
}

function focusElement(element) {
    element?.focus();
}

function setNumberIfChanged(input, value) {
    const rawValue = input.value.trim();
    const currentValue = rawValue === '' ? NaN : Number(rawValue);
    if (!Number.isFinite(currentValue) || currentValue !== value) {
        renderSettingValue(input.dataset.setting, value);
    }
}

function createNoteOption(midi) {
    const option = document.createElement('option');
    option.value = String(midi);
    option.textContent = music.noteNameFromMidi(midi);
    return option;
}

function populateNoteSelector(select) {
    const options = [];
    for (
        let midi = music.MIDI_NOTES.C2;
        midi <= music.MIDI_NOTES.C6;
        midi += 1
    ) {
        options.push(createNoteOption(midi));
    }
    select.replaceChildren(...options);
    select.value = String(music.MIDI_NOTES.A4);
}

function initializeNotes() {
    for (const select of document.querySelectorAll('[data-note]')) {
        populateNoteSelector(select);
    }
}

function updateNoteReadout(select) {
    getOutput(`${select.dataset.note}-note-frequency`).textContent =
        `${selectedNoteFrequency(select.dataset.note).toFixed(3)} Hz`;
}

function updateNoteReadouts() {
    for (const select of document.querySelectorAll('[data-note]')) {
        updateNoteReadout(select);
    }
}

function updateModePanels(sectionName) {
    const mode = sectionView(sectionName);
    for (const panel of getModePanels(sectionName)) {
        panel.hidden = panel.dataset.modePanel !== mode;
    }
}

function renderActiveSection(activeButton, sectionName) {
    for (const navItem of document.querySelectorAll('.nav-item')) {
        navItem.classList.toggle('is-active', navItem === activeButton);
        navItem.removeAttribute('aria-current');
    }
    for (const panel of document.querySelectorAll('.section-panel')) {
        panel.hidden = panel.dataset.panel !== sectionName;
    }
}

function renderNavigationInitialized(siteNavigation) {
    siteNavigation.hidden = false;
}

function renderNavigationOpen(
    siteNavigation,
    navToggle,
    open,
    restoreFocus = false
) {
    document.body.classList.toggle('nav-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute(
        'aria-label',
        open
            ? t('navigation-close', 'Close navigation')
            : t('navigation-open', 'Open navigation')
    );
    if (
        restoreFocus ||
        (!open && siteNavigation.contains(document.activeElement))
    ) {
        navToggle.focus();
    }
    siteNavigation.setAttribute('aria-hidden', String(!open));
    siteNavigation.inert = !open;
}

function renderModeNavigation(navItems) {
    const activeNavItem = navItems.find((item) =>
        item.classList.contains('is-active')
    );
    if (activeNavItem && !(activeSection in sectionViewOptions)) {
        activeNavItem.setAttribute('aria-current', 'page');
    }
    for (const modeButton of document.querySelectorAll('[data-nav-mode]')) {
        const active =
            modeButton.dataset.navSection === activeSection &&
            activeView === modeButton.dataset.navMode;
        modeButton.classList.toggle('is-active', active);
        if (active) {
            modeButton.setAttribute('aria-current', 'page');
        } else {
            modeButton.removeAttribute('aria-current');
        }
    }
}

function initializeTooltips() {
    const keepInsideViewport = (event) => {
        const tip = event.currentTarget;
        const style = getComputedStyle(tip, '::after');
        const tooltipWidth =
            parseFloat(style.width) +
            parseFloat(style.paddingLeft) +
            parseFloat(style.paddingRight) +
            parseFloat(style.borderLeftWidth) +
            parseFloat(style.borderRightWidth);
        const tipBounds = tip.getBoundingClientRect();
        const center = tipBounds.left + tipBounds.width / 2;
        const centeredLeft = center - tooltipWidth / 2;
        const viewportWidth = document.documentElement.clientWidth;
        const boundedLeft = clamp(
            centeredLeft,
            12,
            Math.max(12, viewportWidth - tooltipWidth - 12)
        );
        tip.style.setProperty(
            '--tooltip-shift-x',
            `${boundedLeft - centeredLeft}px`
        );
    };
    for (const tip of document.querySelectorAll('.info-tip')) {
        tip.addEventListener('pointerenter', keepInsideViewport);
        tip.addEventListener('focus', keepInsideViewport);
    }
}

function setTunerStatus(text) {
    if (tunerVoice !== null) {
        text = t(
            'tuner-tuning-playing-reference',
            { status: text },
            'Playing reference tone · {status}'
        );
    }
    getOutput('tuner-tuning-status').textContent = text;
}

function renderSoundFontOptions() {
    for (const select of getSettings('shared-soundfont')) {
        const selected = select.value;
        const options = bundledSoundFonts.map((name) => new Option(name, name));
        for (const [name, soundFont] of localSoundFonts) {
            options.push(new Option(soundFont.label, name));
        }
        select.replaceChildren(...options);
        if ([...select.options].some((option) => option.value === selected)) {
            select.value = selected;
        }
    }
}

function renderSoundFontSelection(soundFont) {
    for (const select of getSettings('shared-soundfont')) {
        select.value = soundFont;
    }
}

function renderMidiPianoRollSelection(state) {
    for (const select of getInputs('shared-midi-library')) {
        select.value = state.file;
    }
}

function renderMidiLibrary(options) {
    for (const select of getInputs('shared-midi-library')) {
        const selected = select.value;
        const placeholder = new Option(
            t('midi-choose-file', 'Choose MIDI file'),
            ''
        );
        placeholder.disabled = true;
        select.replaceChildren(
            placeholder,
            ...options.map(({ label, value }) => new Option(label, value))
        );
        if ([...select.options].some((option) => option.value === selected)) {
            select.value = selected;
        }
    }
}

function setSharedSelectOption(fieldName, value, label) {
    for (const select of getFields(fieldName)) {
        let option = [...select.options].find(
            (candidate) => candidate.value === value
        );
        if (!option) {
            option = new Option();
            option.value = value;
            select.append(option);
        }
        option.textContent = label;
        select.value = value;
        select.setCustomValidity('');
    }
}

function removeSharedSelectOption(fieldName, value) {
    for (const select of getFields(fieldName)) {
        for (const option of select.options) {
            if (option.value === value) {
                option.remove();
                break;
            }
        }
    }
}

function showSoundFontLoading(name) {
    const statuses = getOutputs('soundfont-status');
    const request = String(++soundFontStatusRequest);
    for (const status of statuses) {
        status.dataset.request = request;
        status.textContent = t(
            'soundfont-loading',
            { name },
            'Loading SoundFont: {name}...'
        );
        status.hidden = false;
    }
    return () => {
        for (const status of statuses) {
            if (status.dataset.request !== request) {
                continue;
            }
            delete status.dataset.request;
            status.textContent = '';
            status.hidden = true;
        }
    };
}

function setMidiPlayerStatus(status, loading = false) {
    for (const output of getOutputs('midi-player-status')) {
        output.textContent = status;
        output.classList.toggle('is-loading', loading);
    }
}

function setPlayPauseButtonState(button, playing) {
    const action = playing
        ? t('action-pause', 'Pause')
        : t('action-play', 'Play');
    button.setAttribute('aria-pressed', String(playing));
    button.setAttribute('aria-label', action);
    button.title = action;
}

function setPlaybackTransportState(
    rewindButtons,
    playButtons,
    playing,
    rewindDisabled,
    playDisabled
) {
    for (const rewind of rewindButtons) {
        rewind.disabled = rewindDisabled;
    }
    for (const play of playButtons) {
        play.disabled = playDisabled;
        setPlayPauseButtonState(play, playing);
    }
}

function midiPresetOptions(presets) {
    const names = new Map();
    for (const preset of presets) {
        const name = preset.name.toLowerCase();
        names.set(name, (names.get(name) ?? 0) + 1);
    }
    return presets.map((preset) => {
        const name = preset.name.toLowerCase();
        const duplicate = names.get(name) > 1;
        const suffix = duplicate
            ? t(
                  'midi-preset',
                  {
                      bank: preset.bankMSB,
                      bankNumber: preset.bankLSB,
                      program: preset.program + 1,
                  },
                  ' - bank {bank}:{bankNumber}, program {program}'
              )
            : '';
        return new Option(`${name}${suffix}`, midiPresetValue(preset));
    });
}

let timbrePresets = null;

function renderTimbreOptions(presets) {
    timbrePresets = presets;
    const instruments = presets.filter((preset) => !preset.isDrum);
    const piano = instruments.find(
        (preset) => midiPresetValue(preset) === '0:0:0:0'
    );
    const others = instruments
        .filter((preset) => preset !== piano)
        .sort((a, b) => a.name.localeCompare(b.name));
    for (const select of document.querySelectorAll('[data-timbre]')) {
        const selected = select.value;
        const group = select.querySelector(
            'optgroup[data-i18n-label="settings-timbre-instruments"]'
        );
        group.replaceChildren(
            new Option(
                piano?.name.toLowerCase() ??
                    t('settings-value-timbre-piano', 'piano'),
                'piano'
            ),
            ...midiPresetOptions(others)
        );
        select.value = selected;
        if (!select.value) {
            select.value = 'piano';
        }
    }
    renderTunerTimbre(selectedTunerInstrument());
}

function updateMidiInstrumentControl(track) {
    const select = document.querySelector(
        `[data-midi-piano-roll-track-index="${track.trackIndex}"] .midi-piano-roll-instrument-select`
    );
    if (!select) {
        return;
    }
    const presets = midiInstrumentPresets(track);
    select.replaceChildren(
        new Option(t('midi-reset', 'Reset'), ''),
        ...midiPresetOptions(presets)
    );
    select.value = track.instrumentOverride
        ? midiPresetValue(track.instrumentOverride)
        : midiOriginalPresetValue(track, presets);
    select.disabled = presets.length === 0;
}

function syncMidiInstrumentSelections() {
    for (const track of midiPlayer.tracks) {
        const select = document.querySelector(
            `[data-midi-piano-roll-track-index="${track.trackIndex}"] .midi-piano-roll-instrument-select`
        );
        if (select) {
            select.value = track.instrumentOverride
                ? midiPresetValue(track.instrumentOverride)
                : midiOriginalPresetValue(track);
        }
    }
}

function updateMidiTrackLabels() {
    for (const track of midiPlayer.tracks) {
        const heading = document.querySelector(
            `[data-midi-track-index="${track.trackIndex}"] .midi-sheet-track-heading`
        );
        if (heading) {
            heading.textContent = midiTrackLabel(track);
        }
        const pianoRollLabel = document.querySelector(
            `[data-midi-piano-roll-track-index="${track.trackIndex}"] .midi-piano-roll-legend-label`
        );
        if (pianoRollLabel) {
            pianoRollLabel.textContent = midiTrackLabel(track);
        }
    }
    const legend = document.querySelector('.midi-piano-roll-legend');
    if (legend) {
        balanceMidiPianoRollLegend(legend);
    }
}

function updateMidiTrackToggle(track) {
    const toggle = document.querySelector(
        `[data-midi-track-index="${track.trackIndex}"] .midi-sheet-track-toggle`
    );
    if (toggle) {
        toggle.setAttribute('aria-pressed', String(track.enabled));
        toggle.title = track.enabled
            ? t(
                  'midi-sheet-disable-track',
                  { name: track.name },
                  'Disable {name}'
              )
            : t(
                  'midi-sheet-enable-track',
                  { name: track.name },
                  'Enable {name}'
              );
        toggle.setAttribute('aria-label', toggle.title);
    }
    const legendToggle = document.querySelector(
        `[data-midi-piano-roll-track-index="${track.trackIndex}"] .midi-piano-roll-legend-toggle`
    );
    if (legendToggle) {
        legendToggle.setAttribute('aria-pressed', String(track.enabled));
        legendToggle.title = track.enabled
            ? t(
                  'midi-piano-roll-mute-track',
                  { name: track.name },
                  'Mute {name}'
              )
            : t(
                  'midi-piano-roll-unmute-track',
                  { name: track.name },
                  'Unmute {name}'
              );
        legendToggle.setAttribute('aria-label', legendToggle.title);
        legendToggle
            .closest('li')
            ?.classList.toggle('is-disabled', !track.enabled);
    }
    for (const note of document.querySelectorAll(
        `.midi-piano-roll-note[data-midi-track-index="${track.trackIndex}"]`
    )) {
        note.classList.toggle('is-disabled', !track.enabled);
    }
}

function renderMidiPianoRollKey(key, auditioned) {
    key.classList.toggle('is-auditioned', auditioned);
}

function setMidiTrackPreviewed(track, previewed) {
    track.previewed = previewed;
    for (const note of document.querySelectorAll(
        `.midi-piano-roll-note[data-midi-track-index="${track.trackIndex}"]`
    )) {
        note.classList.toggle('is-previewed', previewed);
    }
}

function createMidiSheetTrack(track) {
    const section = document.createElement('section');
    const body = document.createElement('div');
    const content = document.createElement('div');
    const toggle = document.createElement('button');
    const header = document.createElement('div');
    const heading = document.createElement('h4');
    const minimize = document.createElement('button');
    const minimizeIcon = document.createElement('span');
    const scoresElement = document.createElement('div');
    section.className = 'midi-sheet-track';
    section.dataset.midiTrackIndex = String(track.trackIndex);
    body.className = 'midi-sheet-track-body';
    content.className = 'midi-sheet-track-content';
    toggle.className = 'midi-sheet-track-toggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-pressed', 'true');
    toggle.title = t(
        'midi-sheet-disable-track',
        { name: track.name },
        'Disable {name}'
    );
    toggle.setAttribute('aria-label', toggle.title);
    toggle.addEventListener('click', () => {
        setMidiTrackEnabled(track, !track.enabled);
    });
    header.className = 'midi-sheet-track-header';
    heading.className = 'midi-sheet-track-heading';
    heading.textContent = midiTrackLabel(track);
    minimize.className = 'icon-button midi-sheet-track-minimize';
    minimize.type = 'button';
    minimizeIcon.textContent = '−';
    minimize.append(minimizeIcon);
    minimize.title = t(
        'midi-sheet-minimize-track',
        { name: track.name },
        'Minimize {name}'
    );
    minimize.setAttribute('aria-label', minimize.title);
    minimize.addEventListener('click', () => {
        track.minimized = !track.minimized;
        body.hidden = track.minimized;
        minimizeIcon.textContent = track.minimized ? '+' : '−';
        minimize.title = track.minimized
            ? t(
                  'midi-sheet-restore-track',
                  { name: track.name },
                  'Restore {name}'
              )
            : t(
                  'midi-sheet-minimize-track',
                  { name: track.name },
                  'Minimize {name}'
              );
        minimize.setAttribute('aria-label', minimize.title);
    });
    header.append(minimize, heading);
    scoresElement.className = 'midi-sheet-track-scores';
    for (const score of track.scores) {
        const scoreElement = document.createElement('div');
        scoreElement.id = score.selector.slice(1);
        scoreElement.className = 'sheet-score';
        scoreElement.setAttribute('role', 'img');
        scoreElement.setAttribute(
            'aria-label',
            t(
                'midi-sheet-score',
                {
                    name: track.name,
                    clef: t(`settings-value-clef-${score.clef}`, score.clef),
                },
                '{name} {clef} score'
            )
        );
        scoresElement.append(scoreElement);
    }
    content.append(scoresElement);
    body.append(...(track.scores.length ? [toggle, content] : [content]));
    section.append(header, body);
    return section;
}

function renderMidiFile(hasSignatureChanges) {
    const tracksElement = document.getElementById('midi-sheet-tracks');
    if (hasSignatureChanges) {
        const message = document.createElement('p');
        const pianoRollLink = document.createElement('a');
        message.className = 'practice-note';
        pianoRollLink.href = '#midi/piano-roll';
        pianoRollLink.dataset.i18nArg = 'pianoRoll';
        message.dataset.i18n = 'midi-sheet-meter-changes';
        pianoRollLink.textContent = t('midi-piano-roll-name', 'Piano Roll');
        message.append(
            'Sheet music does not yet support time-signature changes. Use ',
            pianoRollLink,
            ' for this MIDI file.'
        );
        translateElement(message);
        tracksElement.replaceChildren(message);
    } else {
        tracksElement.replaceChildren(
            ...midiPlayer.tracks.map(createMidiSheetTrack)
        );
    }
    tracksElement.hidden = false;
    if (!hasSignatureChanges) {
        for (const track of midiPlayer.tracks) {
            for (const score of track.scores) {
                renderSheetScore(score, score.selector, {
                    barGlide: true,
                    initialPosition:
                        -midiPlayer.unitsPerQuarter *
                        MIDI_SHEET_LEAD_IN_QUARTERS,
                    virtualize: true,
                });
            }
        }
    }
    renderMidiPianoRoll();
}

function clearMidiFile() {
    const tracksElement = document.getElementById('midi-sheet-tracks');
    tracksElement.replaceChildren();
    tracksElement.hidden = true;
    clearMidiPianoRoll();
}

function updateMidiPlayerTransport() {
    const hasFile = midiPlayer.notes.length > 0;
    const loading = midiPlayer.loading || playbackControlLoadingCount > 0;
    for (const row of document.querySelectorAll('.midi-player-time-row')) {
        row.hidden = !hasFile;
    }
    for (const seek of getInputs('shared-midi-seek')) {
        seek.disabled = !hasFile || loading;
    }
    setPlaybackTransportState(
        getActions('midi-rewind'),
        getActions('midi-play'),
        midiPlayer.playing,
        !hasFile ||
            loading ||
            (!midiPlayer.playing && midiPlayer.position === 0),
        !hasFile || loading
    );
    updateMidiPlayerTimer();
}

function updatePlaybackControls() {
    updateMidiPlayerTransport();
    updateRhythmSheetTransport();
    const loading = playbackControlLoadingCount > 0;
    for (const control of getSettings('shared-soundfont')) {
        control.disabled = loading;
    }
}

function formatMidiTime(seconds) {
    const wholeSeconds = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(wholeSeconds / 3600);
    const minutes = Math.floor((wholeSeconds % 3600) / 60);
    const remainder = wholeSeconds % 60;
    return hours
        ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
        : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function updateMidiPlayerTimer() {
    const current = formatMidiTime(midiPlayer.elapsed);
    const total = formatMidiTime(midiPlayer.duration);
    for (const output of getOutputs('midi-player-current-time')) {
        output.textContent = current;
    }
    for (const output of getOutputs('midi-player-total-time')) {
        output.textContent = total;
    }
    for (const seek of getInputs('shared-midi-seek')) {
        seek.max = String(midiPlayer.duration);
        seek.value = String(midiPlayer.elapsed);
        seek.setAttribute(
            'aria-valuetext',
            t('midi-progress', { current, total }, '{current} of {total}')
        );
    }
}

function midiSheetHighlightState(score) {
    const existing = midiSheetHighlightStates.get(score);
    if (existing) {
        return existing;
    }

    const starts = score.phrase
        .map((note, index) => {
            const start = note.performanceBeat ?? note.beat;
            const duration = note.soundingDuration ?? note.duration;

            return { end: start + duration, index, start };
        })
        .sort(
            (left, right) =>
                left.start - right.start || left.index - right.index
        );
    let maximumEnd = -Infinity;
    const prefixEnds = starts.map(({ end }) => {
        maximumEnd = Math.max(maximumEnd, end);
        return maximumEnd;
    });
    const ends = [...starts].sort(
        (left, right) => left.end - right.end || left.index - right.index
    );
    const state = {
        active: new Set(),
        ends,
        nextEnd: 0,
        nextStart: 0,
        position: -Infinity,
        prefixEnds,
        starts,
    };
    midiSheetHighlightStates.set(score, state);

    return state;
}

function midiEventUpperBound(events, position, property) {
    let low = 0;
    let high = events.length;

    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (events[middle][property] <= position) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low;
}

function setMidiSheetNoteHighlighted(score, state, index, highlighted) {
    if (state.active.has(index) === highlighted) {
        return;
    }
    if (highlighted) {
        state.active.add(index);
    } else {
        state.active.delete(index);
    }
    const view = sheetNotationViews.get(score);
    if (highlighted) {
        view?.highlighted.add(index);
    } else {
        view?.highlighted.delete(index);
    }
    for (const element of view?.noteElements[index] ?? []) {
        element.classList.toggle('is-current', highlighted);
    }
}

function resetMidiSheetHighlights(score) {
    const state = midiSheetHighlightState(score);
    for (const index of [...state.active]) {
        setMidiSheetNoteHighlighted(score, state, index, false);
    }
    state.nextEnd = 0;
    state.nextStart = 0;
    state.position = -Infinity;
}

function updateMidiSheetHighlights(score, position) {
    const state = midiSheetHighlightState(score);
    if (position < state.position) {
        for (const index of [...state.active]) {
            setMidiSheetNoteHighlighted(score, state, index, false);
        }
        state.nextStart = midiEventUpperBound(state.starts, position, 'start');
        state.nextEnd = midiEventUpperBound(state.ends, position, 'end');
        for (
            let index = state.nextStart - 1;
            index >= 0 && state.prefixEnds[index] > position;
            index -= 1
        ) {
            const event = state.starts[index];
            if (event.end > position) {
                setMidiSheetNoteHighlighted(score, state, event.index, true);
            }
        }
        state.position = position;
        return;
    }
    while (
        state.nextEnd < state.ends.length &&
        state.ends[state.nextEnd].end <= position
    ) {
        setMidiSheetNoteHighlighted(
            score,
            state,
            state.ends[state.nextEnd].index,
            false
        );
        state.nextEnd += 1;
    }
    while (
        state.nextStart < state.starts.length &&
        state.starts[state.nextStart].start <= position
    ) {
        const event = state.starts[state.nextStart];
        if (event.end > position) {
            setMidiSheetNoteHighlighted(score, state, event.index, true);
        }
        state.nextStart += 1;
    }
    state.position = position;
}

function updateRhythmSheetTransport() {
    const rewind = getAction('rhythm-sheet-rewind');
    const play = getAction('rhythm-sheet-play');
    const newPhrase = getAction('rhythm-sheet-new');
    const loading = playbackControlLoadingCount > 0;
    setPlaybackTransportState(
        [rewind],
        [play],
        rhythmPlayer.playing && isRhythmSheetEnabled(),
        loading || (!rhythmPlayer.playing && !rhythmSheet.paused),
        loading
    );
    newPhrase.disabled = loading;
}

function clearRhythmSheetResults() {
    document.getElementById('rhythm-sheet-practice-results').hidden = true;
    document.getElementById('rhythm-sheet-result').textContent = '';
    document.getElementById('rhythm-sheet-stats').hidden = true;
    document.getElementById('rhythm-sheet-results-heading').hidden = true;
    document.getElementById('rhythm-sheet-results').hidden = true;
}

function showRhythmSheetResult(text) {
    document.getElementById('rhythm-sheet-result').textContent = text;
    document.getElementById('rhythm-sheet-practice-results').hidden = false;
}

function showRhythmSheetReport() {
    document.getElementById('rhythm-sheet-practice-results').hidden = false;
    document.getElementById('rhythm-sheet-stats').hidden = false;
    document.getElementById('rhythm-sheet-results-heading').hidden = false;
    document.getElementById('rhythm-sheet-results').hidden = false;
}

function renderRhythmSheetReport(
    notes,
    attacks,
    releases,
    pitched,
    average,
    bias
) {
    const stats = document.getElementById('rhythm-sheet-stats');
    stats.replaceChildren();
    for (const [label, value] of [
        [
            t('rhythm-sheet-average-attack-error', 'Average attack error'),
            t(
                'rhythm-sheet-average-error',
                {
                    early: average(
                        attacks.filter(({ attack }) => attack < 0),
                        'attack'
                    ),
                    late: average(
                        attacks.filter(({ attack }) => attack >= 0),
                        'attack'
                    ),
                    average: average(attacks, 'attack'),
                },
                '-{early} ms, +{late} ms = ±{average} ms'
            ),
        ],
        [
            t('rhythm-sheet-average-release-error', 'Average release error'),
            t(
                'rhythm-sheet-average-error',
                {
                    early: average(
                        releases.filter(({ release }) => release < 0),
                        'release'
                    ),
                    late: average(
                        releases.filter(({ release }) => release >= 0),
                        'release'
                    ),
                    average: average(releases, 'release'),
                },
                '-{early} ms, +{late} ms = ±{average} ms'
            ),
        ],
        [t('rhythm-sheet-attack-bias', 'Attack bias'), bias(attacks, 'attack')],
        [
            t('rhythm-sheet-release-bias', 'Release bias'),
            bias(releases, 'release'),
        ],
        [
            t('rhythm-sheet-missed-notes', 'Missed notes'),
            notes.length - attacks.length,
        ],
        [
            t('rhythm-sheet-unreleased-notes', 'Unreleased notes'),
            attacks.length - releases.length,
        ],
        [t('rhythm-sheet-spurious-holds', 'Spurious holds'), rhythmSheet.extra],
        [
            t('rhythm-sheet-average-pitch-error', 'Average pitch error'),
            pitched.length
                ? t(
                      'rhythm-sheet-pitch-error',
                      {
                          cents: Math.round(
                              pitched.reduce(
                                  (sum, note) =>
                                      sum + Math.abs(note.pitchError),
                                  0
                              ) / pitched.length
                          ),
                      },
                      '{cents} cents'
                  )
                : t('rhythm-sheet-not-scored', 'Not scored'),
        ],
        [
            t('rhythm-sheet-notes-in-tune', 'Notes in tune'),
            pitched.length
                ? `${pitched.filter((note) => Math.abs(note.pitchError) <= RHYTHM_SHEET_CORRECT_CENTS).length} / ${pitched.length}`
                : t('rhythm-sheet-not-scored', 'Not scored'),
        ],
    ]) {
        const row = document.createElement('div');
        const term = document.createElement('dt');
        const detail = document.createElement('dd');
        term.textContent = label;
        detail.textContent = String(value);
        row.append(term, detail);
        stats.append(row);
    }

    const results = document.getElementById('rhythm-sheet-results');
    results.replaceChildren();
    for (const note of rhythmSheet.phrase) {
        const spurious = rhythmSheet.holdSpans.filter(
            (hold) =>
                hold.spurious &&
                ((hold.start >= note.beat &&
                    hold.start < note.beat + note.duration) ||
                    (note.beat === 0 && hold.start < 0))
        );
        if (note.rest && !spurious.length) {
            continue;
        }
        const item = document.createElement('li');
        item.textContent = notation.sheetNotePosition(note, rhythmSheet.meter);
        const holds = document.createElement('ul');
        if (note.rest) {
            const rest = document.createElement('li');
            rest.textContent = t('rhythm-sheet-rest', 'Rest');
            holds.append(rest);
        } else {
            const attack =
                note.attack === null
                    ? t('rhythm-sheet-missed', 'Missed')
                    : t(
                          'rhythm-sheet-attack-time',
                          { attack: rhythmOffset(note.attack) },
                          'Attack: {attack}'
                      );
            const release =
                note.release === null
                    ? t('rhythm-sheet-not-released', 'not released')
                    : t(
                          'rhythm-sheet-release-time',
                          { release: rhythmOffset(note.release) },
                          'release: {release}'
                      );
            const detail = document.createElement('li');
            const timing =
                note.attack === null
                    ? t('rhythm-sheet-missed', 'Missed')
                    : t(
                          'rhythm-sheet-timing',
                          { attack, release },
                          '{attack}, {release}'
                      );
            const pitch = music.noteNameFromMidi(note.midi, 'sharp');
            detail.textContent =
                note.pitchError === null
                    ? t(
                          'rhythm-sheet-detail',
                          { pitch, timing },
                          '{pitch} - {timing}'
                      )
                    : t(
                          'rhythm-sheet-detail-pitch',
                          { pitch, timing, cents: signed(note.pitchError, 0) },
                          '{pitch} - {timing}, {cents} cents'
                      );
            holds.append(detail);
        }
        for (const hold of spurious) {
            const detail = document.createElement('li');
            const offset = Math.round(
                (hold.start - note.beat) * rhythmSheet.interval * 1000
            );
            const duration = Math.round(
                (hold.end - hold.start) * rhythmSheet.interval * 1000
            );
            detail.textContent = t(
                'rhythm-sheet-spurious-hold-detail',
                { offset, duration },
                'Spurious hold: {offset} ms, held {duration} ms'
            );
            holds.append(detail);
        }
        item.append(holds);
        results.append(item);
    }
    showRhythmSheetReport();
}

function renderRhythmSheetStatus(status) {
    document.getElementById('rhythm-sheet-count-label').textContent = t(
        'rhythm-sheet-status',
        { status, unit: notation.sheetDurationUnit(rhythmSheet.meter) },
        '{status} - durations in {unit}'
    );
}

function renderRhythmSheetMessage(message, loading = false) {
    const label = document.getElementById('rhythm-sheet-count-label');
    label.textContent = message;
    label.classList.toggle('is-loading', loading);
}

function renderRhythmSheetMessageLoading(loading) {
    document
        .getElementById('rhythm-sheet-count-label')
        .classList.toggle('is-loading', loading);
}

function renderRhythmSheetActive(active) {
    document
        .querySelector(RHYTHM_SHEET_SCORE_SELECTOR)
        .setAttribute('aria-disabled', String(!active));
    const hold = document.getElementById('rhythm-sheet-hold');
    hold.disabled = !active;
    hold.classList.remove('is-held');
    if (active) {
        hold.focus();
    }
}

function renderRhythmHold(held) {
    document
        .getElementById('rhythm-sheet-hold')
        .classList.toggle('is-held', held);
}

function clearRhythmSheetCurrentNotes() {
    for (const element of document.querySelectorAll(
        `${RHYTHM_SHEET_SCORE_SELECTOR} .is-current`
    )) {
        element.classList.remove('is-current');
    }
}

function renderRhythmMetronomeMark() {
    const mark = document.getElementById('rhythm-metronome-mark');
    document
        .getElementById('rhythm-metronome-feedback')
        .classList.remove('is-correct', 'is-incorrect');
    mark.hidden = true;
    delete mark.dataset.label;
}

function renderRhythmMetronomeTap({
    error,
    correct,
    count,
    average,
    bias,
    signed,
}) {
    const status = correct
        ? t('rhythm-metronome-status-on-beat', 'on beat')
        : error < 0
          ? t('rhythm-metronome-status-early', 'early')
          : t('rhythm-metronome-status-late', 'late');
    const latest = document.createElement('span');
    const responseCount = document.createElement('span');
    const averageError = document.createElement('span');
    const averageBias = document.createElement('span');
    latest.textContent = t(
        'rhythm-metronome-latest',
        { error: signed(error), status },
        '{error} ms ({status})'
    );
    responseCount.textContent = t(
        'rhythm-metronome-samples',
        { count, total: RHYTHM_METRONOME_RESPONSE_LIMIT },
        'Rolling samples: {count}/{total}'
    );
    averageError.textContent = t(
        'rhythm-metronome-average-error',
        { error: Math.round(average) },
        'Average error: +/- {error} ms'
    );
    averageBias.textContent = t(
        'rhythm-metronome-bias',
        { bias: signed(bias) },
        'Bias: {bias} ms'
    );
    document
        .getElementById('rhythm-metronome-result')
        .replaceChildren(latest, responseCount, averageError, averageBias);
    const mark = document.getElementById('rhythm-metronome-mark');
    const feedback = document.getElementById('rhythm-metronome-feedback');
    mark.hidden = false;
    mark.dataset.label = `${signed(error)} ms`;
    feedback.classList.toggle('is-correct', correct);
    feedback.classList.toggle('is-incorrect', !correct);
    mark.style.left = `${50 + (error / (rhythmPlayer.clickInterval * 1000)) * 100}%`;
}

function renderRhythmMetronomeStarted(enabled) {
    if (enabled) {
        document.getElementById('rhythm-metronome-result').textContent = '';
    }
    document.getElementById('rhythm-metronome-tap').disabled = !enabled;
}

function focusRhythmMetronomeTap() {
    document.getElementById('rhythm-metronome-tap').focus();
}

function renderRhythmMetronomeStopped() {
    document.getElementById('rhythm-metronome-tap').disabled = true;
}

function renderFileDragSurface(surface, active) {
    surface.classList.toggle('is-drag-over', active);
}

function renderStatsView(stats, path = []) {
    if (!Object.hasOwn(stats, 'trials')) {
        for (const [name, child] of Object.entries(stats)) {
            renderStatsView(child, [...path, name]);
        }
        return;
    }

    const [module, mode, type] = path;
    if (type !== undefined && readStatsType(module, mode) !== type) {
        return;
    }

    const name = `${module}-${mode}`;
    const best = 'bestError' in stats ? stats.bestError : stats.bestStreak;
    getOutput(`${name}-streak`).textContent = String(stats.streak);

    if ('errorTotal' in stats) {
        const meanError =
            stats.trials > 0 ? stats.errorTotal / stats.trials : null;
        const output = getOutput(`${name}-mean-error`);
        output.textContent =
            meanError === null
                ? '--'
                : `${meanError.toFixed(1)} ${output.dataset.unit}`;
    } else {
        const accuracy =
            stats.trials > 0 ? (stats.correct / stats.trials) * 100 : 0;
        getOutput(`${name}-accuracy`).textContent = `${accuracy.toFixed(0)}%`;
    }

    const bestOutput = getOutput(`${name}-best`);
    bestOutput.textContent =
        best === null
            ? '--'
            : 'bestError' in stats
              ? `${best.toFixed(2)} ${bestOutput.dataset.unit}`
              : String(best);
}

function setPitchPlacementAnswerState({
    disabled,
    selected = null,
    correct = null,
}) {
    for (const button of document.querySelectorAll(
        '[data-pitch-placement-answers] [data-answer]'
    )) {
        button.disabled = disabled;
        setAnswerOptionState(button, button.dataset.answer, selected, correct);
    }
}

function renderAdaptiveStatus(exercise, text) {
    getOutput(`${exercise}-adaptive-status`).textContent = text;
}

function adaptiveProgress(count) {
    return t(
        'adaptive-progress',
        { count, total: ADAPTIVE_WINDOW_SIZE },
        '{count} of {total} answers'
    );
}

function renderAdaptiveProgress(exercise, answerCount, enabled) {
    getOutput(`${exercise}-adaptive-status`).textContent = enabled
        ? adaptiveProgress(answerCount)
        : '';
}

function formatPitchAndCents(frequency) {
    const note = music.nearestNoteFromFrequency(
        frequency,
        engine.referenceFrequency
    );

    return `${music.noteNameFromMidi(note.midi, 'sharp')} ${signed(note.cents, 0)}¢`;
}

function renderPitchMemoryResponsePitch(frequency) {
    getOutput('pitch-memory-response-pitch').textContent =
        formatPitchAndCents(frequency);
}

function hidePitchMemoryResponses() {
    document.getElementById('pitch-memory-pitch-response').hidden =
        !engine.state.pitch.memory;
    const response = document.getElementById('pitch-memory-response-actions');
    response.hidden = true;
    getAction('pitch-memory-submit', response).disabled = true;
}

function clearPitchMemoryPitchMarkers() {
    getInput('pitch-memory-pitch').classList.remove('has-result');
    for (const name of [
        'pitch-memory-target-marker',
        'pitch-memory-response-marker',
    ]) {
        const marker = getOutput(name);
        marker.hidden = true;
        marker.classList.remove('is-correct', 'is-incorrect');
    }
}

function showPitchMemoryPitchMarkers(result) {
    const targetMarker = getOutput('pitch-memory-target-marker');
    const responseMarker = getOutput('pitch-memory-response-marker');
    const responseFrequency =
        result.method === 'microphone'
            ? result.scoredResponseFrequency
            : result.responseFrequency;
    const minimumFrequency = engine.frequencyFromMidi(
        PITCH_MEMORY_MINIMUM_MIDI
    );
    const maximumFrequency = engine.frequencyFromMidi(
        PITCH_MEMORY_MAXIMUM_MIDI
    );
    const position = (frequency) =>
        clamp(
            Math.log2(frequency / minimumFrequency) /
                Math.log2(maximumFrequency / minimumFrequency),
            0,
            1
        );

    targetMarker.style.left = `${position(result.targetFrequency) * 100}%`;
    responseMarker.style.left = `${position(responseFrequency) * 100}%`;
    const correct = result.absoluteErrorCents < PITCH_MEMORY_CORRECT_CENTS;
    responseMarker.classList.toggle('is-correct', correct);
    responseMarker.classList.toggle('is-incorrect', !correct);
    getInput('pitch-memory-pitch').classList.add('has-result');
    targetMarker.hidden = false;
    responseMarker.hidden = false;
}

function setPitchMemoryStatus(text) {
    getOutput('pitch-memory-status').textContent = text;
}

function setPitchMemoryReplayEnabled(enabled) {
    getAction('pitch-memory-play').disabled = !enabled;
}

function setPitchMemoryRefreshEnabled(enabled) {
    document.querySelector(
        '[data-mode-panel="memory"] [data-action="pitch-memory-new"]'
    ).disabled = !enabled;
}

function renderPitchMemorySliderInitialized() {
    const slider = getInput('pitch-memory-pitch');
    slider.min = '0';
    slider.max = String(PITCH_MEMORY_RANGE_CENTS);
    slider.value = String(PITCH_MEMORY_RANGE_CENTS / 2);
}

function renderPitchMemoryStoredSettings(type, conditionValue) {
    getSetting('pitch-memory-type').value = type;
    getSetting(
        type === 'novel' ? 'pitch-memory-delay' : 'pitch-memory-distractors'
    ).value = conditionValue;
}

function setPitchMemoryStopEnabled(enabled) {
    getAction('pitch-memory-stop').disabled = !enabled;
}

function renderPitchMemoryDetectedFrequency(frequency) {
    getOutput('pitch-memory-response-pitch').textContent =
        formatPitchAndCents(frequency);
    getInput('pitch-memory-pitch').value = String(
        pitchMemorySliderValueForFrequency(frequency)
    );
}

function renderPitchMemoryNoStablePitch() {
    getOutput('pitch-memory-response-pitch').textContent =
        engine.MICROPHONE_MESSAGES.NO_STABLE_PITCH;
}

function renderPitchMemoryResponse(sliderValue, frequency) {
    hidePitchMemoryResponses();
    document.getElementById('pitch-memory-pitch-response').hidden = false;
    const response = document.getElementById('pitch-memory-response-actions');
    response.hidden = false;
    const slider = getInput('pitch-memory-pitch');
    slider.value = String(sliderValue);
    slider.disabled = false;
    renderPitchMemoryResponsePitch(frequency);
    clearPitchMemoryPitchMarkers();
    getAction('pitch-memory-response-play').disabled = false;
    getAction('pitch-memory-response-stop').disabled = false;
    getAction('pitch-memory-submit', response).disabled = false;
    setPitchMemoryStatus(
        t(
            'pitch-memory-response',
            'Produce the remembered pitch or adjust the tone, then submit.'
        )
    );
}

function renderPitchMemoryTrialStarted() {
    hidePitchMemoryResponses();
    clearPitchMemoryPitchMarkers();
    getOutput('pitch-memory-result').textContent = '';
    setPitchMemoryReplayEnabled(true);
    setPitchMemoryStopEnabled(true);
}

function renderPitchMemoryTrialCancelled(showStatus) {
    setPitchMemoryReplayEnabled(false);
    setPitchMemoryStopEnabled(false);
    hidePitchMemoryResponses();
    if (showStatus) {
        setPitchMemoryStatus(t('pitch-memory-cancelled', 'Trial cancelled.'));
    }
}

function renderPitchMemoryTrialStopped() {
    setPitchMemoryStopEnabled(false);
    hidePitchMemoryResponses();
    setPitchMemoryStatus(t('pitch-memory-stopped', 'Trial stopped.'));
}

function isPitchMemoryResponseVisible() {
    return !document.getElementById('pitch-memory-response-actions').hidden;
}

function renderPitchMemoryResult(result) {
    getOutput('pitch-memory-result').textContent =
        result.method === 'microphone'
            ? t(
                  'pitch-memory-microphone-result',
                  {
                      target: formatPitchAndCents(result.targetFrequency),
                      response: formatPitchAndCents(result.responseFrequency),
                      adjusted: formatPitchAndCents(
                          result.scoredResponseFrequency
                      ),
                      error: signed(result.errorCents, 1),
                  },
                  'Target {target}; response {response}; octave-adjusted {adjusted}; error {error} cents.'
              )
            : t(
                  'pitch-memory-result',
                  {
                      target: formatPitchAndCents(result.targetFrequency),
                      response: formatPitchAndCents(result.responseFrequency),
                      error: signed(result.errorCents, 1),
                  },
                  'Target {target}; response {response}; error {error} cents.'
              );
    showPitchMemoryPitchMarkers(result);
    getInput('pitch-memory-pitch').disabled = true;
    getAction('pitch-memory-response-play').disabled = true;
    getAction('pitch-memory-response-stop').disabled = true;
    getAction(
        'pitch-memory-submit',
        document.getElementById('pitch-memory-response-actions')
    ).disabled = true;
}

function renderPitchMemoryType(novel) {
    document.querySelector('[data-pitch-memory-type="novel"]').hidden = !novel;
    document.querySelector('[data-pitch-memory-type="interference"]').hidden =
        novel;
}

function enableMatchTargetAnswer(index) {
    const row = document.querySelector(`[data-match-target-answer="${index}"]`);
    const chooseButton = row
        ? getAction('match-target-answer-select', row)
        : null;
    if (chooseButton) {
        chooseButton.disabled = false;
    }
}

function getMatchTargetAnswerResult(index) {
    if (!matchTarget.committed) {
        return null;
    }

    const targetIndex = matchTarget.answers.findIndex(
        (answer) => answer.isTarget
    );
    const className = answerStateClass(
        index,
        matchTarget.selectedAnswerIndex,
        targetIndex
    );

    return {
        icon:
            {
                'is-correct': '✓',
                'is-incorrect': '✕',
                'is-target': '◎',
            }[className] ?? '',
        className,
    };
}

function createMatchTargetAnswerRow(answer, index) {
    const row = document.createElement('div');
    row.className = 'practice-row';
    row.dataset.matchTargetAnswer = String(index);

    const buttons = document.createElement('div');
    buttons.className = 'answer-actions';
    const playButton = document.createElement('button');
    playButton.type = 'button';
    playButton.className = 'icon-button answer-play';
    playButton.dataset.action = 'match-target-answer-play';
    playButton.title = t(
        'match-target-play-answer',
        { number: index + 1 },
        'Play answer {number}'
    );
    playButton.setAttribute('aria-label', playButton.title);
    playButton.textContent = '▶';

    const chooseButton = document.createElement('button');
    chooseButton.type = 'button';
    chooseButton.className = 'answer-option answer-select';
    chooseButton.dataset.action = 'match-target-answer-select';
    chooseButton.textContent = t(
        'match-target-choose-answer',
        { number: index + 1 },
        'Choose #{number}'
    );
    chooseButton.disabled = matchTarget.committed || !answer.played;
    buttons.append(playButton, chooseButton);
    row.append(buttons);

    const result = getMatchTargetAnswerResult(index);
    if (!result) {
        return row;
    }

    const details = document.createElement('span');
    details.className = 'practice-result';
    if (result.className) {
        chooseButton.classList.add(result.className);
        details.classList.add(result.className);
    }
    if (result.icon) {
        const icon = document.createElement('span');
        icon.className = 'result-icon';
        icon.textContent = result.icon;
        details.append(icon);
    }
    details.append(
        document.createTextNode(
            t(
                'match-target-details',
                {
                    frequency: answer.frequency.toFixed(3),
                    cents: signed(answer.cents, 2),
                },
                '{frequency} Hz, {cents} cents'
            )
        )
    );
    row.append(details);
    return row;
}

function renderMatchTargetAnswers() {
    document
        .querySelector('[data-match-target-answers]')
        .replaceChildren(
            ...matchTarget.answers.map(createMatchTargetAnswerRow)
        );
}

function renderMatchIdentificationAnswers(selected = null) {
    const trial = matchIdentification.trial;
    const buttons = music.PITCH_CLASS_NAMES.map((_, pitchClass) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'answer-option';
        button.dataset.matchIdentificationAnswer = String(pitchClass);
        button.textContent = music.pitchClassName(pitchClass);
        button.disabled = !trial?.played || trial.committed;
        setAnswerOptionState(
            button,
            pitchClass,
            selected,
            trial?.midi % music.SEMITONES_PER_OCTAVE
        );
        return button;
    });
    document
        .querySelector('[data-match-identification-answers]')
        .replaceChildren(...buttons);
}

function renderNoteGrid(container, buttons) {
    const rows = Math.ceil(buttons.length / 4);
    const columns = Math.ceil(buttons.length / rows);
    container.style.setProperty('--note-grid-columns', String(columns));
    container.replaceChildren(...buttons);
}

function matchMelodyNoteLabel(trial, degree) {
    const note = music.noteNameFromMidi(trial.tonicMidi + degree, 'sharp');
    if (trial.scale === 'chromatic') {
        return note;
    }
    return t(
        'match-melody-note-label',
        { solfege: music.solfegeName(degree), note },
        '{solfege} ({note})'
    );
}

function renderMatchMelodyTrial() {
    const trial = matchMelody.trial;
    const slots = trial.responses.map((_, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        const number = document.createElement('span');
        number.textContent = String(index + 1);
        const value = document.createElement('span');
        button.append(number, value);
        button.addEventListener('click', () => selectMatchMelodySlot(index));
        return button;
    });
    renderNoteGrid(getOutput('match-melody-sequence'), slots);

    const answers = music.MELODY_SCALES[trial.scale].map((degree) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = matchMelodyNoteLabel(trial, degree);
        button.addEventListener('click', () => enterMatchMelodyAnswer(degree));
        return button;
    });
    renderNoteGrid(getOutput('match-melody-answers'), answers);
    renderMatchMelodyResponses();
}

function renderMatchMelodyResult(count) {
    const trial = matchMelody.trial;
    const total = trial.notes.length;
    renderPracticeResult(
        'match-melody-result',
        count === total,
        t(
            'match-melody-result',
            { count, total },
            '{count} of {total} notes correct'
        )
    );
    const notes = trial.notes
        .map((degree) => matchMelodyNoteLabel(trial, degree))
        .join(t('match-melody-note-separator', ' → '));
    renderPlayedNotes(
        'match-melody-result',
        t(
            'match-melody-correct-sequence',
            { notes },
            'Correct sequence: {notes}'
        )
    );
}

function renderMatchMelodyPlaying(index) {
    const slots = getOutput('match-melody-sequence').children;
    for (const [position, button] of Array.from(slots).entries()) {
        button.classList.toggle('is-playing', position === index);
    }
}

function renderMatchMelodyResponses() {
    const trial = matchMelody.trial;
    const editable = trial.played && !trial.committed;
    const slots = getOutput('match-melody-sequence').children;
    trial.responses.forEach((degree, index) => {
        const button = slots[index];
        const active = editable && index === trial.activeSlot;
        const number = index + 1;
        const label =
            degree === null ? null : matchMelodyNoteLabel(trial, degree);
        button.lastElementChild.textContent = label ?? '•';
        button.setAttribute(
            'aria-label',
            label === null
                ? t(
                      'match-melody-slot-empty',
                      { number },
                      'Note {number}, empty'
                  )
                : t(
                      'match-melody-slot',
                      { number, label },
                      'Note {number}: {label}'
                  )
        );
        button.setAttribute('aria-pressed', String(active));
        button.disabled = !editable;
        button.classList.toggle('is-target', active);
        button.classList.toggle(
            'is-correct',
            trial.committed && degree === trial.notes[index]
        );
        button.classList.toggle(
            'is-incorrect',
            trial.committed && degree !== trial.notes[index]
        );
    });
    for (const button of getOutput('match-melody-answers').children) {
        button.disabled = !editable || trial.activeSlot === -1;
    }
    const hasInput = trial.responses.some((degree) => degree !== null);
    getAction('match-melody-clear').disabled = !editable || !hasInput;
    getAction('match-melody-submit').disabled =
        !editable || trial.responses.includes(null);
}

function renderIntervalAnswers(selected = null, enabled = false) {
    const answerSemitones = interval.trial?.answerSemitones || [];
    const buttons = answerSemitones.map((semitones) => {
        const answer = music.INTERVALS.find(
            (candidate) => candidate.semitones === semitones
        );
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'answer-option';
        button.dataset.intervalAnswer = String(answer.semitones);
        button.textContent =
            interval.trial.mode === 'construction'
                ? music.noteNameFromMidi(
                      interval.trial.rootMidi +
                          interval.trial.direction * answer.semitones
                  )
                : music.intervalName(answer);
        button.setAttribute(
            'aria-label',
            interval.trial.mode === 'construction'
                ? t(
                      'interval-construction-choose',
                      { note: button.textContent },
                      'Choose {note}'
                  )
                : button.textContent
        );
        button.disabled = interval.trial?.committed || !enabled;
        setAnswerOptionState(
            button,
            answer.semitones,
            selected,
            interval.trial.semitones
        );
        return button;
    });

    if (interval.trial?.mode === 'construction') {
        const prompt = getOutput('interval-construction-prompt');
        const intervalName = music.intervalName(
            music.INTERVALS.find(
                ({ semitones }) => semitones === interval.trial.semitones
            )
        );
        const build =
            interval.trial.semitones === 0
                ? t(
                      'interval-construction-build-unison',
                      { interval: intervalName },
                      'Build: {interval}.'
                  )
                : interval.trial.direction > 0
                  ? t(
                        'interval-construction-build-ascending',
                        { interval: intervalName },
                        'Build: {interval} ascending.'
                    )
                  : t(
                        'interval-construction-build-descending',
                        { interval: intervalName },
                        'Build: {interval} descending.'
                    );
        prompt.replaceChildren(
            document.createTextNode(
                t(
                    'interval-construction-start',
                    { note: music.noteNameFromMidi(interval.trial.rootMidi) },
                    'Start: {note}.'
                )
            ),
            document.createElement('br'),
            document.createTextNode(build)
        );
    }
    document
        .querySelector(`[data-interval-answers="${sectionView('interval')}"]`)
        .replaceChildren(...buttons);
}

function renderChordAnswers(selected = null, answersEnabled = false) {
    const buttons = Object.keys(music.CHORD_QUALITIES).map((quality) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'answer-option';
        button.dataset.chordQualityAnswer = quality;
        button.textContent = music.chordQualityName(quality);
        button.disabled = chord.committed || !answersEnabled;
        setAnswerOptionState(button, quality, selected, chord.quality);
        return button;
    });

    document
        .querySelector('[data-chord-quality-answers]')
        .replaceChildren(...buttons);
}

// Tuning

function renderTunerInstruments(instruments) {
    const select = getSetting('tuner-tuning-instrument');

    const emptyOption = document.createElement('option');
    emptyOption.value = '';
    emptyOption.textContent = t('settings-value-instrument-none', 'none');

    select.replaceChildren(
        emptyOption,
        ...instruments
            .map(
                ({ name, id }) =>
                    new Option(t(`settings-value-instrument-${id}`, name), name)
            )
            .sort((a, b) =>
                a.text.localeCompare(b.text, document.documentElement.lang)
            )
    );
}

function renderTunerTimbre(instrument) {
    const timbre = getTimbre('tuner-tuning');
    const option = timbre.querySelector('option[value="instrument"]');
    option.textContent = instrument
        ? t(
              'tuner-tuning-settings-selected-instrument',
              {
                  instrument: t(
                      `settings-value-instrument-${instrument.id}`,
                      instrument.name
                  ),
              },
              'selected instrument ({instrument})'
          )
        : t('tuner-tuning-settings-instrument', 'selected instrument');
    option.hidden = !instrument;
    option.disabled =
        !instrument ||
        (timbrePresets !== null &&
            !exactMidiPresetForPatch(
                tunerInstrumentPatch(instrument),
                timbrePresets
            ));
    if (option.disabled && timbre.value === 'instrument') {
        timbre.value = instrument ? 'piano' : 'sine';
    }
}

function renderTunerTunings(instrument) {
    renderTunerTimbre(instrument);
    const select = getSetting('tuner-tuning-tuning');
    select.closest('.field').hidden = !instrument;
    select.replaceChildren();
    select.disabled = !instrument || instrument.tunings.length === 1;
    if (instrument) {
        instrument.tunings.forEach(([id]) => {
            const name = music.TUNER_TUNING_NAMES[id];
            select.add(
                new Option(t(`settings-value-tuning-${id}`, name), name)
            );
        });
    }
}

function renderTunerNotes(notes, accidental, play) {
    const buttons = notes.map((midi) => {
        const button = document.createElement('button');
        const noteName = music.noteNameFromMidi(midi, accidental);
        button.type = 'button';
        button.dataset.midi = String(midi);
        button.textContent = noteName;
        button.setAttribute(
            'aria-label',
            t('tuner-tuning-note', { note: noteName }, 'Note: {note}')
        );
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => play(midi));
        return button;
    });
    renderNoteGrid(getOutput('tuner-tuning-notes'), buttons);
    updateTunerNoteTitles();
}

function updateTunerNoteTitles() {
    for (const button of getTunerNoteButtons()) {
        const frequency = engine.frequencyFromMidi(Number(button.dataset.midi));
        button.title = t(
            'tuner-tuning-note-frequency',
            { note: button.textContent, frequency: frequency.toFixed(3) },
            '{note} ({frequency} Hz)'
        );
    }
}

function renderTunerNotePlaying(midi) {
    for (const button of getTunerNoteButtons()) {
        const playing = Number(button.dataset.midi) === midi;
        button.setAttribute('aria-pressed', String(playing));
        button.classList.toggle('is-playing', playing);
    }
}

function renderTunerStopped() {
    for (const button of getTunerNoteButtons()) {
        button.classList.remove('is-playing');
        if (tunerTargetMidi === null) {
            button.setAttribute('aria-pressed', 'false');
        }
    }
}

function renderTunerReset(status) {
    getOutput('tuner-tuning-detected-note').textContent = '--';
    getOutput('tuner-tuning-detected').textContent = t(
        'tuner-tuning-no-pitch',
        '-- Hz detected'
    );
    getOutput('tuner-tuning-cents').textContent = t(
        'tuner-tuning-initial-cents',
        '-- cents'
    );
    getOutput('tuner-tuning-needle').classList.remove(
        'is-visible',
        'is-in-tune'
    );
    setTunerStatus(status);
}

function renderTunerHistory(time = performance.now()) {
    const canvas = getOutput('tuner-tuning-history');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (width === 0 || height === 0) {
        return;
    }

    const scale = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
    }

    const context = canvas.getContext('2d');
    const styles = getComputedStyle(document.documentElement);
    const mutedColor = styles.getPropertyValue('--muted');
    const gridColor = styles.getPropertyValue('--border');
    const pitchColor = styles.getPropertyValue('--target');
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);

    const cutoff = time - TUNER_PLOT_SECONDS * 1000;
    const visibleMidis = tunerMicrophoneInput.plotSamples.map((sample) =>
        engine.midiFromFrequency(sample.frequency)
    );
    const minimumMidi =
        Math.floor(
            visibleMidis.length
                ? Math.min(...visibleMidis)
                : tunerMicrophoneInput.plotCenterMidi
        ) - TUNER_PLOT_PADDING_SEMITONES;
    const maximumMidi =
        Math.ceil(
            visibleMidis.length
                ? Math.max(...visibleMidis)
                : tunerMicrophoneInput.plotCenterMidi
        ) + TUNER_PLOT_PADDING_SEMITONES;
    const midiRange = maximumMidi - minimumMidi;
    const labelWidth = 34;
    const plotWidth = width - labelWidth;
    const plotTop = 8;
    const plotHeight = height - plotTop * 2;
    canvas.setAttribute(
        'aria-label',
        t(
            'tuner-tuning-history',
            'Detected pitch history over the last eight seconds'
        )
    );
    const yForMidi = (midi) =>
        plotTop + (1 - (midi - minimumMidi) / midiRange) * plotHeight;

    context.font = '10px system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.textAlign = 'right';
    for (
        let midi = Math.ceil(minimumMidi);
        midi <= Math.floor(maximumMidi);
        midi += 1
    ) {
        const y = yForMidi(midi);
        const octaveBoundary =
            ((midi % music.SEMITONES_PER_OCTAVE) + music.SEMITONES_PER_OCTAVE) %
                music.SEMITONES_PER_OCTAVE ===
            0;
        if (octaveBoundary) {
            context.fillStyle = mutedColor;
            context.fillText(music.noteNameFromMidi(midi), labelWidth - 6, y);
        }
        context.globalAlpha = octaveBoundary ? 1 : 0.3;
        context.strokeStyle = gridColor;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(labelWidth, Math.round(y) + 0.5);
        context.lineTo(width - 1, Math.round(y) + 0.5);
        context.stroke();
    }
    context.globalAlpha = 1;

    context.save();
    context.beginPath();
    context.rect(labelWidth, 0, plotWidth, height);
    context.clip();
    context.strokeStyle = pitchColor;
    context.lineWidth = 2;
    context.lineJoin = 'round';
    context.beginPath();
    let previousTime = null;
    let previousInRange = false;
    for (const sample of tunerMicrophoneInput.plotSamples) {
        const exactMidi = engine.midiFromFrequency(sample.frequency);
        const x =
            labelWidth +
            ((sample.time - cutoff) / (TUNER_PLOT_SECONDS * 1000)) * plotWidth;
        const y = yForMidi(exactMidi);
        const inRange = exactMidi >= minimumMidi && exactMidi <= maximumMidi;
        if (
            !inRange ||
            !previousInRange ||
            sample.time - previousTime > TUNER_ANALYSIS_INTERVAL_MS * 3
        ) {
            context.moveTo(x, y);
        } else {
            context.lineTo(x, y);
        }
        previousTime = sample.time;
        previousInRange = inRange;
    }
    context.stroke();
    context.restore();
}

function renderTunerDetection({ cents, frequency, noteName }) {
    const limitedCents = clamp(cents, -50, 50);

    const percent = limitedCents + 50;

    getOutput('tuner-tuning-detected-note').textContent = noteName;
    getOutput('tuner-tuning-detected').textContent = t(
        'tuner-tuning-detected',
        { frequency: frequency.toFixed(3) },
        '{frequency} Hz detected'
    );

    getOutput('tuner-tuning-cents').textContent = t(
        'tuner-tuning-cents',
        { cents: signed(cents, 1) },
        '{cents} cents'
    );

    const inTune = Math.abs(cents) <= 3;

    const needle = getOutput('tuner-tuning-needle');
    needle.style.left = `${percent}%`;
    needle.classList.add('is-visible');
    needle.classList.toggle('is-in-tune', inTune);
    setTunerStatus(engine.MICROPHONE_MESSAGES.LISTENING);
}

// MIDI

function midiTrackLabel(track) {
    if (track.instrumentOverride) {
        return track.instrumentOverride.name.localeCompare(
            track.name,
            undefined,
            { sensitivity: 'accent' }
        ) === 0
            ? `*${track.name}`
            : `${track.name} (*${track.instrumentOverride.name})`;
    }
    const instruments = [
        ...new Set(track.patches.map(midiPresetName).filter(Boolean)),
    ];
    const distinctInstruments = instruments.filter(
        (instrument) =>
            instrument.localeCompare(track.name, undefined, {
                sensitivity: 'accent',
            }) !== 0
    );
    return distinctInstruments.length
        ? t(
              'midi-track-instruments',
              {
                  name: track.name,
                  instruments: distinctInstruments.join(
                      t('midi-instrument-separator', ', ')
                  ),
              },
              '{name} ({instruments})'
          )
        : track.name;
}

function midiOriginalPresetValue(
    track,
    presets = midiInstrumentPresets(track)
) {
    for (const patch of track.patches) {
        const preset = midiPresetForPatch(patch, presets);
        if (preset) {
            return midiPresetValue(preset);
        }
    }
    return '';
}

function midiPianoRollSegments(notes) {
    const eventsByPitch = new Map();
    for (const note of notes) {
        const timing = midiPianoRollNoteTiming(note);
        const events = eventsByPitch.get(note.midi) ?? [];
        events.push(
            {
                position: timing.start,
                trackIndex: note.trackIndex,
                change: 1,
            },
            {
                position: timing.start + timing.duration,
                trackIndex: note.trackIndex,
                change: -1,
            }
        );
        eventsByPitch.set(note.midi, events);
    }

    const segments = [];
    const lastSegments = new Map();
    for (const [midi, events] of eventsByPitch) {
        events.sort((left, right) => left.position - right.position);
        const activeTracks = new Map();
        let previousPosition = events[0].position;
        let previousGapStarts = new Set();
        let index = 0;
        while (index < events.length) {
            const position = events[index].position;
            let groupEnd = index;
            const eventTypes = new Map();
            while (
                groupEnd < events.length &&
                notation.compareSheetPositions(
                    events[groupEnd].position,
                    position
                ) === 0
            ) {
                const event = events[groupEnd];
                const types = eventTypes.get(event.trackIndex) ?? {
                    attack: false,
                    release: false,
                };
                types.attack ||= event.change > 0;
                types.release ||= event.change < 0;
                eventTypes.set(event.trackIndex, types);
                groupEnd += 1;
            }
            const separatesNotes =
                [...eventTypes.values()].some((types) => types.attack) &&
                [...eventTypes.values()].some((types) => types.release);
            const gapStarts = new Set(
                separatesNotes
                    ? [...eventTypes]
                          .filter(([, types]) => types.attack)
                          .map(([trackIndex]) => trackIndex)
                    : []
            );
            const gapEnds = new Set(
                separatesNotes
                    ? [...eventTypes]
                          .filter(([, types]) => types.release)
                          .map(([trackIndex]) => trackIndex)
                    : []
            );
            const trackIndexes = [...activeTracks.keys()].sort(
                (left, right) => left - right
            );
            if (
                notation.compareSheetPositions(position, previousPosition) >
                    0 &&
                trackIndexes.length
            ) {
                for (const [lane, trackIndex] of trackIndexes.entries()) {
                    const gapStart = previousGapStarts.has(trackIndex);
                    const gapEnd = gapEnds.has(trackIndex);
                    const key = `${midi}:${trackIndex}:${lane}:${trackIndexes.length}`;
                    const lastSegment = lastSegments.get(key);
                    if (
                        lastSegment &&
                        !lastSegment.gapEnd &&
                        !gapStart &&
                        notation.compareSheetPositions(
                            lastSegment.start + lastSegment.duration,
                            previousPosition
                        ) === 0
                    ) {
                        lastSegment.duration = position - lastSegment.start;
                        lastSegment.gapEnd = gapEnd;
                    } else {
                        const segment = {
                            midi,
                            trackIndex,
                            start: previousPosition,
                            duration: position - previousPosition,
                            lane,
                            count: trackIndexes.length,
                            gapStart,
                            gapEnd,
                        };
                        segments.push(segment);
                        lastSegments.set(key, segment);
                    }
                }
            }

            while (index < groupEnd) {
                const event = events[index];
                const count =
                    (activeTracks.get(event.trackIndex) ?? 0) + event.change;
                if (count > 0) {
                    activeTracks.set(event.trackIndex, count);
                } else {
                    activeTracks.delete(event.trackIndex);
                }
                index += 1;
            }
            previousPosition = position;
            previousGapStarts = gapStarts;
        }
    }
    return segments.sort(
        (left, right) => left.start - right.start || left.midi - right.midi
    );
}

function midiPianoRollNoteTiming(note) {
    return {
        start: note.performanceBeat ?? note.beat,
        duration:
            note.soundingDuration ?? note.performanceDuration ?? note.duration,
    };
}

function midiPianoRollSegmentIndexAtOrAfter(position) {
    let low = 0;
    let high = midiPlayer.pianoRollSegments.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (midiPlayer.pianoRollSegments[middle].start < position) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

function midiPianoRollMarkerIndexAtOrAfter(position) {
    let low = 0;
    let high = midiPlayer.pianoRollMarkers.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (midiPlayer.pianoRollMarkers[middle].position < position) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

function midiMeasureDurationAtPosition(position) {
    let signature = midiPlayer.signatureMap[0];
    for (const candidate of midiPlayer.signatureMap) {
        if (candidate.position > position) {
            break;
        }
        signature = candidate;
    }
    return signature
        ? (signature.numerator * midiPlayer.unitsPerQuarter * 4) /
              signature.denominator
        : midiPlayer.unitsPerQuarter * 4;
}

function isMidiPianoRollBlackKey(midi) {
    return MIDI_PIANO_ROLL_BLACK_PITCH_CLASSES.has(
        music.pitchClassFromMidi(midi)
    );
}

function midiPianoRollPitchLayout(minimumNote, maximumNote) {
    const pitches = new Map();
    const startEdgeSize = isMidiPianoRollBlackKey(minimumNote)
        ? MIDI_PIANO_ROLL_EDGE_KEY_SIZE
        : 0;
    const endEdgeSize = isMidiPianoRollBlackKey(maximumNote)
        ? MIDI_PIANO_ROLL_EDGE_KEY_SIZE
        : 0;
    const startPadding = startEdgeSize
        ? startEdgeSize - MIDI_PIANO_ROLL_BLACK_KEY_WIDTH / 2
        : 0;
    const endPadding = endEdgeSize
        ? endEdgeSize - MIDI_PIANO_ROLL_BLACK_KEY_WIDTH / 2
        : 0;
    let minimum = Infinity;
    let maximum = -Infinity;

    for (let midi = minimumNote; midi <= maximumNote; midi += 1) {
        const pitchClass = music.pitchClassFromMidi(midi);
        const octave = Math.floor(midi / music.SEMITONES_PER_OCTAVE);
        const size = isMidiPianoRollBlackKey(midi)
            ? MIDI_PIANO_ROLL_BLACK_KEY_WIDTH
            : 1;
        const start = octave * 7 + MIDI_PIANO_ROLL_KEY_OFFSETS[pitchClass];
        const end = start + size;
        pitches.set(midi, { key: { start, end, size } });
        minimum = Math.min(minimum, start);
        maximum = Math.max(maximum, end);
    }

    for (const { key } of pitches.values()) {
        key.start += startPadding - minimum;
        key.end += startPadding - minimum;
    }
    const extent = maximum - minimum + startPadding + endPadding;
    const startEdge = startEdgeSize
        ? { midi: minimumNote - 1, start: 0, size: startEdgeSize }
        : isMidiPianoRollBlackKey(minimumNote - 1)
          ? {
                midi: minimumNote - 1,
                start: -MIDI_PIANO_ROLL_BLACK_KEY_WIDTH / 2,
                size: MIDI_PIANO_ROLL_BLACK_KEY_WIDTH,
                isBlack: true,
            }
          : null;
    const endEdge = endEdgeSize
        ? {
              midi: maximumNote + 1,
              start: extent - endEdgeSize,
              size: endEdgeSize,
          }
        : isMidiPianoRollBlackKey(maximumNote + 1)
          ? {
                midi: maximumNote + 1,
                start: extent - MIDI_PIANO_ROLL_BLACK_KEY_WIDTH / 2,
                size: MIDI_PIANO_ROLL_BLACK_KEY_WIDTH,
                isBlack: true,
            }
          : null;
    for (let midi = minimumNote; midi <= maximumNote; midi += 1) {
        const layout = pitches.get(midi);
        const center = (layout.key.start + layout.key.end) / 2;
        const previousKey = pitches.get(midi - 1)?.key;
        const nextKey = pitches.get(midi + 1)?.key;
        const start = previousKey
            ? ((previousKey.start + previousKey.end) / 2 + center) / 2
            : startEdge
              ? center / 2
              : 0;
        const end = nextKey
            ? (center + (nextKey.start + nextKey.end) / 2) / 2
            : endEdge
              ? (center + extent) / 2
              : extent;
        layout.lane = { start, end, size: end - start };
    }
    return {
        pitches,
        edges: [startEdge, endEdge].filter(Boolean),
        extent,
    };
}

function createMidiPianoRollNote(segment) {
    const track = midiPlayer.tracks.find(
        (candidate) => candidate.trackIndex === segment.trackIndex
    );
    const vertical = midiPlayer.pianoRollOrientation === 'vertical';
    const pianoRollPitchLayout = midiPlayer.pianoRollPitchLayout;
    const pitchLayout = pianoRollPitchLayout.pitches.get(segment.midi).lane;
    const laneSize = pitchLayout.size / segment.count;
    const laneSizeRem = laneSize * MIDI_PIANO_ROLL_ROW_HEIGHT_REM;
    const inset = vertical ? 0 : Math.min(0.06, laneSizeRem * 0.12);
    const bar = document.createElement('span');
    const timeOffset =
        (segment.start / midiPlayer.unitsPerQuarter) *
        MIDI_PIANO_ROLL_REM_PER_QUARTER;
    const timeSize = Math.max(
        0.125,
        (segment.duration / midiPlayer.unitsPerQuarter) *
            MIDI_PIANO_ROLL_REM_PER_QUARTER
    );
    const requestedLeftInset = segment.gapStart
        ? MIDI_PIANO_ROLL_NOTE_GAP_REM / 2
        : 0;
    const requestedRightInset = segment.gapEnd
        ? MIDI_PIANO_ROLL_NOTE_GAP_REM / 2
        : 0;
    const requestedInset = requestedLeftInset + requestedRightInset;
    const insetScale = requestedInset
        ? Math.min(1, (timeSize - 0.0625) / requestedInset)
        : 1;
    const leftInset = requestedLeftInset * insetScale;
    const rightInset = requestedRightInset * insetScale;
    bar.className = `midi-piano-roll-note${track.enabled ? '' : ' is-disabled'}${track.previewed ? ' is-previewed' : ''}`;
    bar.dataset.midiTrackIndex = String(track.trackIndex);
    bar.style.setProperty('--midi-track-color', track.color);
    if (vertical) {
        bar.style.left = `${((pitchLayout.start + segment.lane * laneSize) / pianoRollPitchLayout.extent) * 100}%`;
        bar.style.width = `${(laneSize / pianoRollPitchLayout.extent) * 100}%`;
        bar.style.top = `${timeOffset + leftInset}rem`;
        bar.style.height = `${timeSize - leftInset - rightInset}rem`;
    } else {
        bar.style.left = `${timeOffset + leftInset}rem`;
        bar.style.width = `${timeSize - leftInset - rightInset}rem`;
        bar.style.top = `${(pianoRollPitchLayout.extent - pitchLayout.end + segment.lane * laneSize) * MIDI_PIANO_ROLL_ROW_HEIGHT_REM + inset}rem`;
        bar.style.height = `${laneSizeRem - inset * 2}rem`;
    }
    const noteLabel = track.channels.every(
        (channel) => channel === music.MIDI_PERCUSSION_CHANNEL
    )
        ? notation.percussionName(segment.midi)
        : music.noteNameFromMidi(segment.midi, 'sharp');
    bar.title = `${midiTrackLabel(track)}: ${noteLabel}`;
    return bar;
}

function renderMidiPianoRollNotes(
    position = midiPlayer.position,
    force = false
) {
    const timeline = midiPlayer.pianoRollTimeline;
    const visibleDuration = midiPlayer.pianoRollVisibleDuration;
    if (!timeline || !visibleDuration) {
        return;
    }

    const measureDuration = midiMeasureDurationAtPosition(position);
    const wantedStart = position - measureDuration;
    const wantedEnd = position + visibleDuration + measureDuration;
    const refreshMargin = measureDuration / 4;
    if (
        !force &&
        wantedStart >= midiPlayer.pianoRollWindowStart + refreshMargin &&
        wantedEnd <= midiPlayer.pianoRollWindowEnd - refreshMargin
    ) {
        return;
    }
    const renderStart = wantedStart - refreshMargin * 2;
    const renderEnd = wantedEnd + refreshMargin * 2;
    midiPlayer.pianoRollWindowStart = renderStart;
    midiPlayer.pianoRollWindowEnd = renderEnd;
    const firstIndex = midiPianoRollSegmentIndexAtOrAfter(renderStart);
    const renderedIndexes = new Set();
    for (
        let index = firstIndex - 1;
        index >= 0 &&
        midiPlayer.pianoRollSegmentPrefixEnds[index] > renderStart;
        index -= 1
    ) {
        const segment = midiPlayer.pianoRollSegments[index];
        if (segment.start + segment.duration > renderStart) {
            renderedIndexes.add(index);
        }
    }
    for (
        let index = firstIndex;
        index < midiPlayer.pianoRollSegments.length;
        index += 1
    ) {
        const segment = midiPlayer.pianoRollSegments[index];
        if (segment.start >= renderEnd) {
            break;
        }
        if (segment.start + segment.duration <= renderStart) {
            continue;
        }
        renderedIndexes.add(index);
    }
    for (const index of renderedIndexes) {
        if (!midiPlayer.pianoRollSegmentElements.has(index)) {
            const segment = midiPlayer.pianoRollSegments[index];
            const bar = createMidiPianoRollNote(segment);
            midiPlayer.pianoRollSegmentElements.set(index, bar);
            timeline.append(bar);
        }
    }

    for (const [index, bar] of midiPlayer.pianoRollSegmentElements) {
        if (!renderedIndexes.has(index)) {
            bar.remove();
            midiPlayer.pianoRollSegmentElements.delete(index);
        }
    }

    const firstMarkerIndex = midiPianoRollMarkerIndexAtOrAfter(renderStart);
    const renderedMarkerIndexes = new Set();
    for (
        let index = firstMarkerIndex;
        index < midiPlayer.pianoRollMarkers.length;
        index += 1
    ) {
        const marker = midiPlayer.pianoRollMarkers[index];
        if (marker.position >= renderEnd) {
            break;
        }
        renderedMarkerIndexes.add(index);
        if (!midiPlayer.pianoRollMarkerElements.has(index)) {
            const element = document.createElement('span');
            element.className = marker.className;
            const offset = `${(marker.position / midiPlayer.unitsPerQuarter) * MIDI_PIANO_ROLL_REM_PER_QUARTER}rem`;
            element.style[
                midiPlayer.pianoRollOrientation === 'vertical' ? 'top' : 'left'
            ] = offset;
            element.textContent = marker.textContent;
            element.setAttribute('aria-hidden', 'true');
            midiPlayer.pianoRollMarkerElements.set(index, element);
            timeline.append(element);
        }
    }
    for (const [index, marker] of midiPlayer.pianoRollMarkerElements) {
        if (!renderedMarkerIndexes.has(index)) {
            marker.remove();
            midiPlayer.pianoRollMarkerElements.delete(index);
        }
    }
}

function updateMidiPianoRoll(
    position = midiPlayer.position,
    flashAttacks = false
) {
    const timeline = midiPlayer.pianoRollTimeline;
    if (!timeline) {
        return;
    }
    const quarterPosition = position / midiPlayer.unitsPerQuarter;
    const offset = -quarterPosition * MIDI_PIANO_ROLL_REM_PER_QUARTER;
    timeline.style.transform =
        midiPlayer.pianoRollOrientation === 'vertical'
            ? `translateY(${offset}rem)`
            : `translateX(${offset}rem)`;
    renderMidiPianoRollNotes(position);

    const enabledTrackIndexes = new Set(
        midiPlayer.tracks
            .filter((track) => track.enabled)
            .map((track) => track.trackIndex)
    );
    const activePitches = new Set();
    const activeTrackIndexes = new Set();
    const activeTrackStates = new Map();
    const attackedPitches = new Set();
    for (const index of midiPlayer.pianoRollSegmentElements.keys()) {
        const segment = midiPlayer.pianoRollSegments[index];
        if (!enabledTrackIndexes.has(segment.trackIndex)) {
            continue;
        }
        if (
            position >= segment.start &&
            position < segment.start + segment.duration
        ) {
            activePitches.add(segment.midi);
            if (midiPlayer.playing) {
                activeTrackIndexes.add(segment.trackIndex);
                const state = activeTrackStates.get(segment.trackIndex) ?? [];
                state.push(index);
                activeTrackStates.set(segment.trackIndex, state);
            }
        }
        if (
            flashAttacks &&
            notation.compareSheetPositions(
                segment.start,
                midiPlayer.pianoRollPosition
            ) > 0 &&
            notation.compareSheetPositions(segment.start, position) <= 0
        ) {
            attackedPitches.add(segment.midi);
        }
    }
    for (const [midi, key] of midiPlayer.pianoRollKeyElements) {
        key.classList.toggle('is-active', activePitches.has(midi));
        if (attackedPitches.has(midi)) {
            key.classList.remove('is-struck');
            void key.offsetWidth;
            key.classList.add('is-struck');
        }
    }
    for (const [trackIndex, item] of midiPlayer.pianoRollTrackElements) {
        const activeState = (activeTrackStates.get(trackIndex) ?? [])
            .sort((left, right) => left - right)
            .join(',');
        const stateChanged =
            item.dataset.midiPianoRollActiveState !== activeState;
        item.dataset.midiPianoRollActiveState = activeState;
        item.classList.toggle('is-playing', activeTrackIndexes.has(trackIndex));
        if (flashAttacks && stateChanged) {
            item.classList.remove('is-switching');
            void item.offsetWidth;
            item.classList.add('is-switching');
        }
    }
    midiPlayer.pianoRollPosition = position;
}

function balanceMidiPianoRollLegend(legend) {
    const items = [
        ...legend.querySelectorAll(
            ':scope > li:not(.midi-piano-roll-legend-break)'
        ),
    ];
    const styles = getComputedStyle(legend);
    const availableWidth =
        legend.clientWidth -
        Number.parseFloat(styles.paddingLeft) -
        Number.parseFloat(styles.paddingRight);
    const gap = Number.parseFloat(styles.columnGap) || 0;
    const widths = items.map((item) => item.getBoundingClientRect().width);
    const layoutKey = `${availableWidth}:${widths.join(',')}`;
    if (legend.dataset.layoutKey === layoutKey) {
        return;
    }
    legend.dataset.layoutKey = layoutKey;
    for (const breaker of legend.querySelectorAll(
        ':scope > .midi-piano-roll-legend-break'
    )) {
        breaker.remove();
    }
    if (items.length < 2 || availableWidth <= 0) {
        return;
    }

    const layouts = Array(items.length + 1).fill(null);
    layouts[0] = { rows: 0, raggedness: 0, breaks: [] };
    for (let end = 1; end <= items.length; end += 1) {
        let rowWidth = 0;
        for (let start = end - 1; start >= 0; start -= 1) {
            rowWidth += widths[start] + (start === end - 1 ? 0 : gap);
            if (rowWidth > availableWidth && start < end - 1) {
                break;
            }
            const previous = layouts[start];
            const candidate = {
                rows: previous.rows + 1,
                raggedness:
                    previous.raggedness + (availableWidth - rowWidth) ** 2,
                breaks: start ? [...previous.breaks, start] : [],
            };
            const current = layouts[end];
            if (
                !current ||
                candidate.rows < current.rows ||
                (candidate.rows === current.rows &&
                    candidate.raggedness < current.raggedness)
            ) {
                layouts[end] = candidate;
            }
        }
    }
    for (const index of layouts.at(-1).breaks) {
        const breaker = document.createElement('li');
        breaker.className = 'midi-piano-roll-legend-break';
        breaker.setAttribute('aria-hidden', 'true');
        legend.insertBefore(breaker, items[index]);
    }
}

function balanceMidiPianoRollLegends() {
    for (const legend of document.querySelectorAll('.midi-piano-roll-legend')) {
        balanceMidiPianoRollLegend(legend);
    }
}

function clearMidiPianoRoll() {
    const pianoRoll = document.getElementById('midi-piano-roll');
    midiPlayer.pianoRollResizeObserver?.disconnect();
    midiPlayer.pianoRollResizeObserver = null;
    midiPlayer.pianoRollLegendResizeObserver?.disconnect();
    midiPlayer.pianoRollLegendResizeObserver = null;
    midiPlayer.pianoRollSegments = [];
    midiPlayer.pianoRollSegmentElements = new Map();
    midiPlayer.pianoRollKeyElements = new Map();
    midiPlayer.pianoRollPitchLayout = null;
    midiPlayer.pianoRollMarkers = [];
    midiPlayer.pianoRollMarkerElements = new Map();
    midiPlayer.pianoRollTrackElements = new Map();
    midiPlayer.pianoRollSegmentPrefixEnds = [];
    midiPlayer.pianoRollTimeline = null;
    midiPlayer.pianoRollVisibleDuration = 0;
    midiPlayer.pianoRollWindowEnd = -Infinity;
    midiPlayer.pianoRollWindowStart = Infinity;
    pianoRoll.replaceChildren();
    pianoRoll.hidden = true;
}

function createMidiPianoRollMarkers() {
    const markers = [];
    let barlineCount = 0;
    for (let index = 0; index < midiPlayer.signatureMap.length; index += 1) {
        const signature = midiPlayer.signatureMap[index];
        const nextSignature = midiPlayer.signatureMap[index + 1];
        const end = nextSignature?.position ?? midiPlayer.total;
        const measureDuration =
            (signature.numerator * midiPlayer.unitsPerQuarter * 4) /
            signature.denominator;
        for (
            let position = signature.position;
            notation.compareSheetPositions(position, end) < 0 &&
            barlineCount < MIDI_PIANO_ROLL_MAX_BARLINES;
            position += measureDuration
        ) {
            markers.push({
                className: 'midi-piano-roll-barline',
                position,
                textContent: '',
            });
            barlineCount += 1;
        }

        markers.push({
            className: 'midi-piano-roll-signature',
            position: signature.position,
            textContent: `${signature.numerator}/${signature.denominator}`,
        });
    }
    return markers.sort(
        (left, right) =>
            left.position - right.position ||
            left.className.localeCompare(right.className)
    );
}

function createMidiPianoRollKeyboard(minimumNote, maximumNote, pitchLayout) {
    const keyboard = document.createElement('div');
    const rows = document.createElement('div');
    const vertical = midiPlayer.pianoRollOrientation === 'vertical';
    keyboard.className = 'midi-piano-roll-keyboard';
    keyboard.style.setProperty(
        '--midi-piano-roll-black-key-length',
        MIDI_PIANO_ROLL_BLACK_KEY_LENGTH
    );
    keyboard.style.setProperty(
        '--midi-piano-roll-pitch-extent',
        pitchLayout.extent
    );
    if (!vertical) {
        keyboard.style.height = `${pitchLayout.extent * MIDI_PIANO_ROLL_ROW_HEIGHT_REM}rem`;
    }
    rows.className = 'midi-piano-roll-rows';

    const positionPitchElement = (element, layout) => {
        if (vertical) {
            element.style.left = `${(layout.start / pitchLayout.extent) * 100}%`;
            element.style.width = `${(layout.size / pitchLayout.extent) * 100}%`;
        } else {
            element.style.top = `${(pitchLayout.extent - layout.end) * MIDI_PIANO_ROLL_ROW_HEIGHT_REM}rem`;
            element.style.height = `${layout.size * MIDI_PIANO_ROLL_ROW_HEIGHT_REM}rem`;
        }
    };
    const initializeKey = (key, midi) => {
        key.type = 'button';
        key.dataset.midiPianoRollKey = String(midi);
        key.title = music.noteNameFromMidi(midi, 'sharp');
        key.setAttribute(
            'aria-label',
            t('midi-play-key', { key: key.title }, 'Play {key}')
        );
        midiPlayer.pianoRollKeyElements.set(midi, key);
        key.addEventListener('keydown', (event) => {
            if (!event.repeat && ['Enter', ' '].includes(event.key)) {
                event.preventDefault();
                strikeMidiPianoRollKey(key);
            }
        });
        key.addEventListener('keyup', (event) => {
            if (['Enter', ' '].includes(event.key)) {
                event.preventDefault();
                releaseMidiPianoRollKey(midi);
            }
        });
        key.addEventListener('blur', () => {
            releaseMidiPianoRollKey(midi);
        });
        key.addEventListener('animationend', () => {
            key.classList.remove('is-struck');
        });
    };
    const appendEdge = ({ midi, start, size, isBlack = false }) => {
        const edge = document.createElement('button');
        edge.className = `midi-piano-roll-key is-edge${isBlack ? ' is-black' : ''}`;
        initializeKey(edge, midi);
        positionPitchElement(edge, { start, end: start + size, size });
        keyboard.append(edge);
    };
    for (const edge of pitchLayout.edges) {
        appendEdge(edge);
    }

    for (let midi = minimumNote; midi <= maximumNote; midi += 1) {
        const { key: keyLayout, lane: laneLayout } =
            pitchLayout.pitches.get(midi);
        const isBlack = isMidiPianoRollBlackKey(midi);
        const key = document.createElement('button');
        const label = document.createElement('span');
        const row = document.createElement('span');
        key.className = `midi-piano-roll-key${isBlack ? ' is-black' : ''}`;
        initializeKey(key, midi);
        positionPitchElement(key, keyLayout);
        label.className = 'midi-piano-roll-key-label';
        label.textContent = key.title;
        key.append(label);
        row.className = `midi-piano-roll-row${isBlack ? ' is-black' : ''}${midi === minimumNote ? ' is-first-pitch' : ''}${midi === maximumNote ? ' is-last-pitch' : ''}`;
        positionPitchElement(row, laneLayout);
        keyboard.append(key);
        rows.append(row);
    }
    initializeMidiPianoRollKeyboard(keyboard);
    return { keyboard, rows };
}

function createMidiPianoRollLegend() {
    const legend = document.createElement('ul');
    legend.className = 'midi-piano-roll-legend';
    legend.setAttribute(
        'aria-label',
        t('midi-instrument-colors', 'Instrument colors')
    );

    for (const track of midiPlayer.tracks) {
        const item = document.createElement('li');
        const toggle = document.createElement('button');
        const swatch = document.createElement('span');
        const instrument = document.createElement('label');
        const label = document.createElement('span');
        const select = document.createElement('select');
        item.dataset.midiPianoRollTrackIndex = String(track.trackIndex);
        midiPlayer.pianoRollTrackElements.set(track.trackIndex, item);
        item.dataset.midiPianoRollActiveState = '';
        toggle.type = 'button';
        toggle.className = 'midi-piano-roll-legend-toggle';
        toggle.setAttribute('aria-pressed', String(track.enabled));
        toggle.addEventListener('click', () => {
            setMidiTrackEnabled(track, !track.enabled);
        });
        item.addEventListener('pointerenter', () => {
            setMidiTrackPreviewed(track, true);
        });
        item.addEventListener('pointerleave', () => {
            setMidiTrackPreviewed(track, false);
        });
        item.addEventListener('animationend', () => {
            item.classList.remove('is-switching');
        });
        swatch.className = 'midi-piano-roll-legend-swatch';
        swatch.style.setProperty('--midi-track-color', track.color);
        swatch.setAttribute('aria-hidden', 'true');
        instrument.className = 'midi-piano-roll-instrument';
        instrument.title = t(
            'midi-choose-instrument',
            { name: track.name },
            'Choose an instrument for {name}'
        );
        label.className = 'midi-piano-roll-legend-label';
        label.textContent = midiTrackLabel(track);
        select.className = 'midi-piano-roll-instrument-select';
        select.setAttribute(
            'aria-label',
            t('midi-instrument', { name: track.name }, 'Instrument for {name}')
        );
        select.addEventListener('change', () => {
            changeMidiTrackInstrument(track, select.value);
        });
        toggle.append(swatch);
        instrument.append(label, select);
        item.append(toggle, instrument);
        legend.append(item);
    }
    return legend;
}

function renderMidiPianoRoll() {
    const pianoRoll = document.getElementById('midi-piano-roll');
    clearMidiPianoRoll();
    if (!midiPlayer.notes.length) {
        return;
    }
    pianoRoll.hidden = false;

    const minimumNote = Math.min(...midiPlayer.notes.map((note) => note.midi));
    const maximumNote = Math.max(...midiPlayer.notes.map((note) => note.midi));
    const pitchLayout = midiPianoRollPitchLayout(minimumNote, maximumNote);
    const narrowestLane = Math.min(
        ...[...pitchLayout.pitches.values()].map(({ lane }) => lane.size)
    );
    const remPixels = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize
    );
    const minimumWidth =
        (pitchLayout.extent * MIDI_PIANO_ROLL_MIN_NOTE_WIDTH_REM * remPixels) /
            narrowestLane +
        2;
    const getOrientation = (width) => {
        const orientation = getComputedStyle(pianoRoll).getPropertyValue(
            '--midi-piano-roll-orientation'
        );
        return orientation === 'horizontal' ||
            (width > 0 && width < minimumWidth)
            ? 'horizontal'
            : 'vertical';
    };
    const orientation = getOrientation(pianoRoll.getBoundingClientRect().width);
    const vertical = orientation === 'vertical';
    const timeRow = pianoRoll
        .closest('[data-mode-panel="piano-roll"]')
        ?.querySelector('.midi-player-time-row');
    if (!vertical) {
        timeRow?.style.removeProperty('width');
    }
    const rotateKeyLabels =
        vertical &&
        [...pitchLayout.pitches.keys()].some(
            (midi) => music.noteNameFromMidi(midi, 'sharp').length > 2
        );
    const pitchExtent = pitchLayout.extent * MIDI_PIANO_ROLL_ROW_HEIGHT_REM;
    const stage = document.createElement('div');
    const viewport = document.createElement('div');
    const timeline = document.createElement('div');
    const segments = midiPianoRollSegments(midiPlayer.notes);
    midiPlayer.pianoRollOrientation = orientation;
    midiPlayer.pianoRollPitchLayout = pitchLayout;
    const { keyboard, rows } = createMidiPianoRollKeyboard(
        minimumNote,
        maximumNote,
        pitchLayout
    );
    const legend = createMidiPianoRollLegend();
    midiPlayer.pianoRollSegments = segments;
    let maximumSegmentEnd = -Infinity;
    midiPlayer.pianoRollSegmentPrefixEnds = segments.map((segment) => {
        maximumSegmentEnd = Math.max(
            maximumSegmentEnd,
            segment.start + segment.duration
        );
        return maximumSegmentEnd;
    });
    stage.className = `midi-piano-roll-stage is-${orientation}${rotateKeyLabels ? ' has-rotated-key-labels' : ''}`;
    stage.setAttribute('role', 'group');
    stage.setAttribute(
        'aria-label',
        vertical
            ? t(
                  'midi-piano-roll-vertical',
                  'Interactive piano roll with notes moving from bottom to top'
              )
            : t(
                  'midi-piano-roll-horizontal',
                  'Interactive piano roll with notes moving from right to left'
              )
    );
    viewport.className = 'midi-piano-roll-viewport';
    if (!vertical) {
        viewport.style.height = `${pitchExtent}rem`;
    }
    timeline.className = 'midi-piano-roll-timeline';
    if (!vertical) {
        timeline.style.height = `${pitchExtent}rem`;
    }
    timeline.style[vertical ? 'height' : 'width'] =
        `calc(100% + ${(midiPlayer.total / midiPlayer.unitsPerQuarter) * MIDI_PIANO_ROLL_REM_PER_QUARTER}rem)`;
    timeline.style.setProperty(
        '--midi-piano-roll-quarter-width',
        `${MIDI_PIANO_ROLL_REM_PER_QUARTER}rem`
    );
    midiPlayer.pianoRollMarkers = createMidiPianoRollMarkers();

    viewport.append(rows, timeline);
    stage.append(keyboard, viewport, legend);
    pianoRoll.append(stage);
    if (vertical) {
        const keyboardWidth = `${pitchLayout.extent * MIDI_PIANO_ROLL_MAX_COLUMN_WIDTH_REM}rem`;
        stage.style.width = keyboardWidth;
        if (timeRow) {
            timeRow.style.width = keyboardWidth;
        }
    }
    updateMidiInstrumentControls();
    midiPlayer.pianoRollLegendResizeObserver = new ResizeObserver(() => {
        balanceMidiPianoRollLegend(legend);
    });
    midiPlayer.pianoRollLegendResizeObserver.observe(legend);
    midiPlayer.pianoRollTimeline = timeline;
    const updateVisibleDuration = (size) => {
        midiPlayer.pianoRollVisibleDuration =
            (size / remPixels / MIDI_PIANO_ROLL_REM_PER_QUARTER) *
            midiPlayer.unitsPerQuarter;
        renderMidiPianoRollNotes(midiPlayer.position, true);
    };
    updateVisibleDuration(
        vertical ? viewport.clientHeight : viewport.clientWidth
    );
    midiPlayer.pianoRollResizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
            if (entry.target === pianoRoll) {
                const width = entry.contentRect.width;
                if (width && getOrientation(width) !== orientation) {
                    renderMidiPianoRoll();
                    return;
                }
            } else {
                updateVisibleDuration(
                    vertical
                        ? entry.contentRect.height
                        : entry.contentRect.width
                );
            }
        }
    });
    midiPlayer.pianoRollResizeObserver.observe(viewport);
    midiPlayer.pianoRollResizeObserver.observe(pianoRoll);
    for (const track of midiPlayer.tracks) {
        updateMidiTrackToggle(track);
    }
    updateMidiPianoRoll();
}

function applyToMidiSheetScores(callback) {
    for (const track of midiPlayer.tracks) {
        for (const score of track.scores) {
            callback(score);
        }
    }
}

function renderMidiPlayer(position) {
    applyToMidiSheetScores((score) => {
        positionSheetLane(score, score.selector, position);
        updateMidiSheetHighlights(score, position);
    });
    updateMidiPianoRoll(position, true);
}

function renderMidiPlayerLeadIn(position) {
    applyToMidiSheetScores((score) => {
        positionSheetLane(score, score.selector, position);
    });
}

// Rhythm

function rhythmSheetLane() {
    return document.querySelector(`${RHYTHM_SHEET_SCORE_SELECTOR} .sheet-lane`);
}

function clearRhythmFeedback() {
    for (const element of rhythmSheetLane().querySelectorAll(
        '.rhythm-sheet-feedback-section'
    )) {
        element.remove();
    }
}

function renderRhythmSheet() {
    rhythmSheet.holdSpans = [];
    rhythmSheet.currentHold = null;
    clearRhythmSheetResults();
    document.getElementById('rhythm-sheet-stats').replaceChildren();
    document.getElementById('rhythm-sheet-results').replaceChildren();
    renderSheetScore(rhythmSheet, RHYTHM_SHEET_SCORE_SELECTOR, {
        countIn: true,
        durationGuide: true,
        initialPosition: rhythmSheetInitialPosition(),
        pitchGuide: true,
    });
    document.getElementById('rhythm-sheet-description').textContent =
        notation.describeSheetScore(rhythmSheet);
    rhythmSheet.countMarkerElements = [
        ...document.querySelectorAll(
            `${RHYTHM_SHEET_SCORE_SELECTOR} [data-sheet-count-index]`
        ),
    ];
    rhythmSheet.noteElements = rhythmSheet.phrase.map((_, index) => [
        ...document.querySelectorAll(
            `${RHYTHM_SHEET_SCORE_SELECTOR} [data-sheet-note-index="${index}"]`
        ),
    ]);
    const { units, denominator, compound } = rhythmSheet.meter;
    const signature = rhythmSheet.signature;
    const beat =
        denominator === 2
            ? t('notation-note-2', 'half')
            : denominator === 8
              ? t('notation-note-8', 'eighth')
              : t('notation-note-4', 'quarter');
    document.getElementById('rhythm-sheet-meter-help').textContent = compound
        ? t(
              'rhythm-sheet-meter-compound',
              { signature },
              '{signature}: BPM counts dotted-quarter beats; each beat has three eighth-note subdivisions (1 & a). A dotted quarter lasts three subdivisions, a quarter two, and an eighth one.'
          )
        : t(
              'rhythm-sheet-meter-simple',
              { signature, beat, units },
              '{signature}: BPM counts {beat} notes, with {units} beats per bar.'
          );
    renderRhythmSheetStatus(t('rhythm-sheet-ready', 'Ready'));
}

function renderRhythmSheetPitch(frequency = null) {
    const line = document.querySelector(
        `${RHYTHM_SHEET_SCORE_SELECTOR} .sheet-pitch-line`
    );
    if (!line) {
        return;
    }

    const midi = Number.isFinite(frequency)
        ? engine.midiFromFrequency(frequency)
        : null;
    const clef = notation.CLEFS[rhythmSheet.clef];
    const visible = midi !== null;
    line.hidden = !visible;

    if (visible) {
        const visibleFrequency = engine.frequencyFromMidi(
            clamp(midi, clef.minimumMidi, clef.maximumMidi)
        );
        const staffStep =
            notation.diatonicPositionFromFrequency(visibleFrequency) -
            notation.diatonicPositionFromMidi(clef.bottomLineMidi);
        line.style.setProperty('--staff-step', String(staffStep));
    }
}

function renderRhythmFeedback(position) {
    const lane = rhythmSheetLane();
    const layout = notation.createSheetLayout(rhythmSheet);
    clearRhythmFeedback();

    const appendSection = (start, end, state, endsNote) => {
        if (end <= start) {
            return;
        }

        const element = document.createElement('span');
        const width =
            layout.playbackPosition(end) - layout.playbackPosition(start);
        element.className = `rhythm-sheet-feedback-section is-${state}`;
        element.style.left = `${layout.playbackPosition(start)}rem`;
        element.style.width = endsNote
            ? `calc(${width}rem - 1px)`
            : `${width}rem`;
        lane.append(element);
    };

    for (const note of rhythmSheet.phrase) {
        if (note.rest || position <= note.beat) {
            continue;
        }

        const noteEnd = note.beat + note.duration;
        const elapsedEnd = Math.min(position, noteEnd);
        const holds = rhythmSheet.holdSpans
            .filter((hold) => hold.note === note)
            .sort((left, right) => left.start - right.start);
        const detectedFrequency = note.pitchSamples.length
            ? median(note.pitchSamples)
            : note.pitchFrequency;
        const pitchMissed =
            Number.isFinite(detectedFrequency) &&
            Math.abs(
                music.centsBetween(
                    detectedFrequency,
                    engine.frequencyFromMidi(note.midi)
                )
            ) > RHYTHM_SHEET_CORRECT_CENTS;
        let cursor = note.beat;

        for (const hold of holds) {
            const holdStart = clamp(hold.start, note.beat, elapsedEnd);
            const holdEnd = clamp(hold.end, note.beat, elapsedEnd);

            appendSection(cursor, holdStart, 'missed', false);
            appendSection(
                Math.max(cursor, holdStart),
                holdEnd,
                pitchMissed ? 'pitch-missed' : 'correct',
                holdEnd === noteEnd
            );
            cursor = Math.max(cursor, holdEnd);
        }

        appendSection(cursor, elapsedEnd, 'missed', elapsedEnd === noteEnd);
    }
}

function renderRhythmSheetPosition(position) {
    const { units } = rhythmSheet.meter;
    const label = document.getElementById('rhythm-sheet-count-label');
    if (position < -units) {
        label.textContent = t('rhythm-sheet-get-ready', 'Get ready');
    } else if (position < 0) {
        const click = clamp(units + 1 + Math.floor(position), 1, units);
        label.textContent = t(
            'rhythm-sheet-count-in',
            { beat: click, total: units },
            'Count-in {beat} / {total}'
        );
    } else {
        label.textContent = t(
            'rhythm-sheet-play',
            { unit: notation.sheetDurationUnit(rhythmSheet.meter) },
            'Play - durations in {unit}'
        );
    }
    positionSheetLane(rhythmSheet, RHYTHM_SHEET_SCORE_SELECTOR, position);
    const activeCount =
        position >= -units && position < 0
            ? Math.floor(position + units)
            : null;
    for (const marker of rhythmSheet.countMarkerElements) {
        marker.classList.toggle(
            'is-current',
            Number(marker.dataset.sheetCountIndex) === activeCount
        );
    }
    renderRhythmFeedback(position);
    rhythmSheet.phrase.forEach((note, index) => {
        const active =
            position >= note.beat && position < note.beat + note.duration;
        for (const element of rhythmSheet.noteElements[index]) {
            element.classList.toggle('is-current', active);
        }
    });
}

function renderRhythmMetronome(position) {
    document.getElementById('rhythm-metronome-dot').style.left =
        `${position * 100}%`;
}
