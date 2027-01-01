# 440 Lab

A small browser-based music and ear-training tool for MIDI playback and visualization, practicing absolute and relative pitch, intervals, intonation, tuning, rhythm, chord quality, and pitch memory using the Web Audio API.

Live demo: [https://440lab.com/](https://440lab.com/)

## Table of Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Usage](#usage)
- [Files](#files)
- [Technologies](#technologies)
- [Development](#development)
- [License](#license)

## Features

- Play reference notes with adjustable A4 tuning
- Chromatic microphone tuner
    - Detects the nearest musical note
    - Shows the detected note and frequency
    - Shows pitch deviation in cents on a tuning meter
    - Uses the adjustable A4 reference
- Global output volume control
- Interactive metronome practice with adjustable BPM and time signature
    - Set the BPM by value or tap tempo
    - Match the moving beat with Space or a tap and review early/late timing feedback
- Generated sheet-music rhythm practice
    - Practice in treble, bass, alto, or tenor clef using microphone input or press-and-hold responses
    - Score note timing and microphone pitch against the generated phrase
- Play Standard MIDI files with a selectable SoundFont
    - Choose an included file, attach a local file, or drag and drop it anywhere in the active MIDI view
    - Drop an SF2 or SF3 SoundFont into a MIDI or rhythm sheet view to use it for the current session
    - View synchronized multi-track sheet music or a color-coded scrolling piano roll
    - Follow tempo and time-signature changes in the piano roll; sheet music currently requires a single meter
    - Seek through playback and mute individual tracks
- Practice identifying flat vs. sharp pitch
- Identify chromatic notes by name without a reference
- Transcribe short melodies using solfège and note names
- Pick the correctly tuned target from multiple candidates
- Identify melodic intervals in ascending or descending note pairs
- Identify major, minor, diminished, and augmented chord qualities
- Test pitch memory after a delay or interfering tones
    - Respond with an adjustable tone or microphone input
    - Compare the target and response on a continuous frequency slider
    - Track streak, mean error, and best result
- Sine, triangle, and SoundFont instruments for tuning, pitch placement, pitch memory, matching, intervals, and chords
    - Practice tools share a timbre. The tuner can match the instrument being tuned or use a separate timbre.
- Adjustable duration, interval, range, and candidate count
- Streak and error statistics for ear-training exercises
- Direct links to individual tools using URL fragments
- Keeps the screen awake during microphone use, audio playback and preparation, and timed pitch-memory delays when supported
- No client-side installation or build step

## Screenshots

| Tuner                                                                                              | Flat or sharp                                                                                    | MIDI piano roll                                                                           |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| ![440 Lab tuner showing pitch history](site/assets/images/screenshots/screenshot-tuner-tuning.png) | ![440 Lab flat or sharp exercise](site/assets/images/screenshots/screenshot-pitch-placement.png) | ![440 Lab MIDI piano roll](site/assets/images/screenshots/screenshot-midi-piano-roll.png) |

## Usage

Open `site/index.html` in a modern browser.

Most features can run directly from a `file://` path without a web server, including MIDI files and dropped SF2 or SF3 SoundFonts. Some modules require microphone permission and may require HTTPS or localhost, depending on the browser.

To serve the site locally instead, install the dependencies and run:

```sh
yarn serve
```

The site will be available at [http://localhost:3000/](http://localhost:3000/).

For an nginx deployment with HTTPS, run `yarn deploy <host>` or follow the deployment instructions at the top of `nginx.conf.example`. Use `-d <domain>` one or more times to add domain aliases that redirect to the primary host, and/or `--no-www` to omit the default `www` alias. Use `yarn deploy --no-https <host>` to serve without TLS; IP addresses imply `--no-https`.

Use the global A4 reference to change the tuning standard used throughout the application. The global volume control adjusts generated audio output.

The Tuning tab can play a selected reference note, detect live pitches through the microphone, or do both at the same time. Pitch Memory microphone responses have the same permission and secure-context requirements as the tuner.

The Rhythm tab includes an interactive metronome that measures tap timing and generated sheet-music practice that scores note timing and pitch. Metronome tempo can be entered directly or set by tapping. Sheet-music phrases can be performed through the microphone or with Space and pointer input.

The MIDI tab includes a selection of MIDI files and parses local files in the browser. It can display them as multi-track sheet music or as a scrolling piano roll. The piano roll follows tempo and time-signature changes; sheet music currently supports files with a single meter. Dropped SF2 and SF3 SoundFonts can also be used for the current session, including when the site is opened through `file://`. MIDI and SoundFont files are not uploaded.

## Files

- `nginx.conf.example` - optional nginx HTTPS configuration template with deployment and Certbot instructions
- `scripts/deploy.js` - deploys the site and nginx configuration
- `scripts/serve.js` - optional local static-file server
- `scripts/generate.js` - copies third-party browser files and generates `file://`-compatible SoundFont and MIDI data scripts
- `site/index.html` - interface and application metadata
- `site/assets/css/base.css` - shared variables and base element styles
- `site/assets/css/controls.css` - shared settings, form control, tooltip, and icon button styles
- `site/assets/css/tools.css` - tool-specific tuner, rhythm, MIDI, pitch, and interval displays
- `site/assets/css/layout.css` - page and panel layout
- `site/assets/css/practice.css` - practice-tool styles
- `site/assets/js/index.js` - shared browser utilities and service worker registration
- `site/assets/js/application.js` - interface, MIDI playback and visualization, microphone pitch detection, and application logic
- `site/assets/js/render.js` - application rendering and display updates
- `site/assets/js/practice.js` - ear-training exercises and practice statistics
- `site/assets/js/engine.js` - shared audio, microphone, preference, and music utilities
- `site/assets/midi/` - included MIDI files and their generated `file://` data wrappers
- `site/assets/soundfonts/` - included SoundFonts and their generated `file://` data wrappers
- `site/assets/vendor/` - checked-in third-party files organized by package and asset type

## Technologies

HTML, CSS, and JavaScript using browser APIs including:

- Web Audio API
- MediaDevices / `getUserMedia()`
- Screen Wake Lock API
- `requestAnimationFrame()`
- Local storage for practice statistics
- SpessaSynth for MIDI and SoundFont playback

No frameworks, build step, or external runtime services are required.

## Development

SoundFont assets are stored with Git LFS. Before working on the project,
install and configure Git LFS, then clone the repository:

```sh
git lfs install
git clone https://github.com/qwell/440lab.git
cd 440lab
```

The clone downloads the LFS objects automatically. Subsequent `git pull`
commands also download updated LFS objects; a separate `git lfs pull` is not
normally required.

If the repository was cloned before Git LFS was configured, run the following
inside the clone to replace any LFS pointer files with their contents:

```sh
git lfs install --local
git lfs pull
```

Generated browser assets are committed with the site. Run `yarn generate`
after changing MIDI files in `site/assets/midi/`, SoundFonts in
`site/assets/soundfonts/`, the vendored browser dependencies, or the HTML
import map.

For MIDI and SoundFont assets, the generator creates base64 JavaScript wrappers
for `file://` use and rebuilds the corresponding `files.js` dropdown catalogs.
It also converts SF2 inputs to SF3 with `sf3convert -z -q 0.8 -a -1`.

The generator refreshes configured browser files and licenses from their
installed packages, and updates the nginx CSP hash when the import map changes.

## License

440 Lab is licensed under the [GNU General Public License v3.0](https://www.gnu.org/licenses/gpl-3.0.en.html) or later.
