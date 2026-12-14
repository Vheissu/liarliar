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

## Playback

| Control | Action |
| --- | --- |
| Space | Play or pause |
| Left or right arrow | Skip five seconds |
| Comma or full stop | Step one frame back or forward |
| Coloured diamond | Jump to a change or claim |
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

## Claim risk

GPT-6.3 Astra uses web search to check up to ten factual claims across all speakers. The app checks that the quoted words match the transcript and only links to URLs returned by the search. Claims without a matching source remain unresolved. Check the original wording and sources before relying on a finding.

The score is the percentage of selected claims marked mixed, contradicted or unresolved, rounded to the nearest integer. With no claims, the score is blank. A score of 50 means half the selected claims need review. It tells you nothing about the likelihood that somebody lied. [Research notes](docs/research.md) explain why physical cues stay separate.

## Data

The local server stores video, measurements and reports in `.data/jobs/`. Remove a saved analysis from **History**. Models live in `.data/models/`. Set `LIARLIAR_DATA` to change the storage directory.

With an API key, the server sends audio to Whisper for transcription. Astra receives the transcript and video metadata for claim checks. A separate request sends selected frame pairs and their measurements for visual notes. API usage incurs charges. Local deletion only removes files on this machine.

## Development

`npm run dev` starts Vite and the local API. Run `npm test`, `uv run ruff check server tests` and `npm run build` before committing. Tests use temporary job directories and the bundled sample. They don’t call OpenAI.
