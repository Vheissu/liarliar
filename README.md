# Liar Liar

Paste a YouTube link or upload a video to review speech and movement frame by frame. Choose a change in the signal monitor to replay it. Open **Claim checks** to see the transcript and sources for selected statements.

## Run locally

Install Node.js 22.12 or newer, npm, [uv](https://docs.astral.sh/uv/), FFmpeg with ffprobe, and Deno for YouTube imports. Use Python 3.11 or 3.12. On macOS with Homebrew, `brew install uv ffmpeg deno` installs the media tools and Python package manager.

The server reads `OPENAI_API_KEY` from the shell or a local `.env` file. Leave it unset to use local measurements and the [sample interview](sample/README.md) without API calls.

```sh
npm ci
uv sync --locked --python 3.11
npm start
```

Open [Liar Liar](http://127.0.0.1:8765). A new installation starts with a 32-second sample. The first new analysis downloads two MediaPipe models and checks their hashes. The app processes one recording at a time. It accepts recorded videos up to two hours long and file uploads up to 2 GB.

If YouTube requires sign-in, upload a copy you have permission to use. The importer doesn’t read browser cookies.

## Focus

Enter one or more times after pasting a link or choosing a file. For a saved analysis, open **Focus** and enter times such as `01:55, 23:05.552`, or pause and select **Add current frame**. Seconds and hours are also accepted.

Choose examples where the box tracks the same person. The first request downloads [OpenCV SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) and matches short stretches of footage locally. If two examples disagree, choose a clearer frame. The line below the waveform marks the matches.

Use the arrows to jump between appearances. **Skip others** plays matching stretches in sequence. Clear focus to restore the full timeline. The graphs, clusters and key moments follow the selection. The transcript, claim checks and claim risk cover the whole recording.

The tracker follows one face at a time. It can miss someone in a group shot or match a similar face. A visible person may be listening to another speaker. The audio comes from the recording’s mix.

## Playback

| Control | Action |
| --- | --- |
| Space | Play or pause |
| Left or right arrow | Skip five seconds |
| Comma or full stop | Step one frame back or forward |
| Coloured diamond | Jump to a cluster, change or claim |
| Overlays | Show or hide face tracking and claim details |
| Export | Save the report, frame data or transcript |

## Measurements

MediaPipe tracks one face and one pose. Praat estimates pitch from the audio every 10 ms. The player aligns the nearest estimate with each frame’s presentation time.

| Signal | Reading |
| --- | --- |
| Voice pitch | Estimated fundamental frequency in Hz during voiced sound |
| Eye movement | Lateral iris position relative to the centre of the visible eye, in percent of eye width |
| Head rotation | Estimated yaw in degrees |
| Body movement | Speed of the shoulder midpoint in percent of shoulder width per second |

The graph scales each trace to its visible range. Gaps indicate missing readings. The app compares short intervals, skips detected cuts and selects up to 16 changes for a closer look. A camera movement can look like a gesture. The person in view may be listening, and the tracker can switch between people.

## Signal shifts

A dashed line marks each signal’s recent median. Open **Signal shifts** to see the baseline, its range and the observed reading. Each sustained change counts once in the two-second window. Two or more different signals moving outside their ranges make a cluster. **Clusters** lists the strongest point in each stretch.

A change of speaker, a cut or a break in tracking resets the baseline. With too little history, the player shows a dash. Recordings without speaker labels use visual signals alone. The [research notes](docs/research.md) cover the thresholds and limits.

The JSON export includes cluster details and any selected frame ranges. The CSV keeps every frame, with columns for focus, speaker label, shift count and the signals that changed.

## Claim risk

GPT-6.3 Astra uses web search to check up to ten factual claims across all speakers. The app checks that the quoted words match the transcript and only links to URLs returned by the search. Claims without a matching source remain unresolved. Check the original wording and sources before relying on a finding.

The score is the percentage of selected claims marked mixed, contradicted or unresolved, rounded to the nearest integer. With no claims, the score is blank. A score of 50 means half the selected claims need review. It tells you nothing about the likelihood that somebody lied. [Research notes](docs/research.md) explain why physical cues stay separate.

## Data

The local server stores video, measurements and reports in `.data/jobs/`. Remove a saved analysis from **History**. Models live in `.data/models/`. Set `LIARLIAR_DATA` to change the storage directory.

The local matcher discards face vectors after grouping. It caches anonymous frame ranges alongside the recording. The browser remembers selected timestamps for each analysis.

With an API key, the server sends two-minute audio sections to [OpenAI for transcription and speaker labels](https://developers.openai.com/api/docs/guides/speech-to-text). Labels are local to each section. Whisper can supply plain transcription if speaker labelling is unavailable. Astra receives the transcript and video metadata for claim checks. A separate request sends selected frame pairs and their measurements for visual notes. API usage incurs charges. Local deletion only removes files on this machine.

## Development

`npm run dev` starts Vite and the local API. Run `npm test`, `uv run ruff check server tests` and `npm run build` before committing. Tests use temporary job directories and the bundled sample. They don’t call OpenAI.
