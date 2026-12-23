# Liar Liar

Paste a YouTube link, upload a video or put someone in the hot seat. Liar Liar tracks their face, hands, shoulders and voice, reads the transcript and flags the tells that interviewers and FBI trainers swear by. It then scores how they pile up.

It’s a game. No movement or phrase shows that someone is lying, so every tell comes with the ordinary reasons for it.

## Run locally

Install Node.js 22.12 or newer, npm, [uv](https://docs.astral.sh/uv/), FFmpeg with ffprobe, and Deno for YouTube imports. Use Python 3.11 or 3.12. On macOS with Homebrew, `brew install uv ffmpeg deno` installs the media tools and Python package manager.

The server reads `OPENAI_API_KEY` from the shell or a local `.env` file. Leave it unset to use local measurements and the [sample interview](sample/README.md) without API calls.

```sh
npm ci
uv sync --locked --python 3.11
npm start
```

Open [Liar Liar](http://127.0.0.1:8765). A new installation starts with a 32-second sample. The first new analysis downloads two MediaPipe models and a face matcher, and checks their hashes. The app processes one recording at a time. It accepts recorded videos up to two hours long and file uploads up to 2 GB.

If YouTube requires sign-in, upload a copy you have permission to use. The importer doesn’t read browser cookies.

## Hot seat

Pick **Hot seat** in the header to test someone in front of your webcam. Choose a deck, such as **Two truths and a lie**, or write your own questions. The first few are a warm-up with easy, honest answers. Press **Space** or **Next question** as they finish each answer, then check the recording and select **Analyse**.

The warm-up becomes their baseline. Liar Liar compares every real answer with it and picks the one that strayed furthest, using the signs from the first five seconds, the lie risk, and how their voice, blinks, eyes, head and body changed. Mark which answers were lies to see whether it got one. It keeps score across recordings next to what picking at random would have averaged.

The app saves the question times with the analysis, so the **Questions** tab works without a transcript. Your deck and the running score stay in this browser. The camera turns off as soon as a take ends. Ask before you record someone.

## Spot the tell

Pick **Spot the tell** in the header. Watch a silent clip and guess which movement Liar Liar flagged. Click an answer or press **1**, **2** or **3**. The clip plays again at half speed and freezes on the tell. Switch between **Close-up** and **Full shot** on face replays.

A game uses up to five different clips from the current person’s footage, or the full video if you haven’t set a focus. It skips camera cuts and competing gestures. The bundled sample has two rounds.

Select a result to review the moment in the full video. For a rematch, choose **Challenge a friend** and pass the device over. Both players get the same clips and choices. The game runs locally using the saved analysis.

## Focus

The faces under the title show everyone with real time on screen. Select one to follow that person, or **Everyone** to go back. A green dot marks whoever is on screen now. An analysis made before this feature shows **Find the people in this video** instead, which takes about a minute for each hour of footage.

If the faces miss someone, open **Focus** and enter times such as `01:55, 23:05.552`, or pause and select **Add current frame**. Seconds and hours are also accepted. You can also enter times after pasting a link or choosing a file. Choose examples where the box tracks the same person. If two examples disagree, choose a clearer frame.

Matching downloads [OpenCV SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) the first time and runs locally. The green line under the audio marks the matches.

Use the arrows to jump between appearances. **Skip others** plays matching stretches in sequence. The graphs, tells, questions and key moments follow the selection. The transcript covers the whole recording.

The tracker follows one face at a time. It can miss someone in a group shot or match a similar face. A visible person may be listening to another speaker. The audio comes from the recording’s mix.

## Baseline

A movement only stands out next to what’s normal for that person. Select **Baseline** and mark a stretch where they talk about something easy, such as their name or their job. **Find a calm stretch** suggests one with steady speech and no tells. Leave **Follow this person** ticked when more than one person appears.

With a baseline set, **Signal shifts** and the lie risk compare each moment with that stretch instead of the last 20 seconds. The panel beside the list shows how pitch, blinks, eyes, head, body and hands differ within five seconds of the playhead. Coloured bars mark the larger changes.

One camera angle works best. From another angle the same person’s head and eyes appear to sit somewhere else.

## Tells

Pick a group from the menu above the list, or a lane on the chart roll. Choose **Mismatch** to find a head shake near an affirmative response, or a nod near a negative one. **In sync** finds the opposite pairings and hands that keep a steady beat while someone talks. Those never add to the lie risk. The word matcher recognises short English responses and requires word timing and visible jaw movement. A voice change near the gesture is marked in **Details**.

Choose **Words** to search the transcript for phrases that interviewers learn to listen for. It finds oaths and honesty claims, stalling, memory hedges, formal denials and stretches packed with “you know” and “kind of”. The rules run locally on any analysis with a transcript.

**Gaze shifts** finds glances that return and longer looks away from the previous position. **Steady gaze** finds stretches where the eyes settle after moving around. **Blinks** includes bursts, pauses followed by a pair of blinks and longer closures.

Use **Brows** for a quick eyebrow raise or a furrow, **Mouth** for a lip press or a lift at both corners, and **Head tilt** or **Shoulders** for posture changes. Select an eye, brow or mouth event to compare three close-ups. Select one to jump to that frame.

Click a timestamp to replay a short clip, or click the row to pause on the relevant frame and see the measurement, close-ups and research beside the list. On a small screen, open **Details**. The [research notes](docs/research.md) explain what each detector looks for.

Detectors get things wrong. Open a tell and choose **Dismiss it** to leave it out of the lists, charts, score and exports. The end of the list offers to bring dismissed tells back.

With an API key, **Get a second look** in the moment panel sends up to 12 frames around the flagged movements to Astra, cropped to the head, shoulders and hands, with close-ups of the face for eyes, brows and lips. The answer sits under each tell: whether the movement is really there, what the frames show and an everyday reason for it. When nothing is there, dismiss the tell on the spot. Tells that rest on sound or words are left out, since a still can’t show them. Each movement is paid for once, and the answers are saved with the analysis.

The browser calculates both gaze axes from saved landmarks. Older recordings that lack wrist, shoulder, eyelid, lip, jaw or head pitch readings need a fresh analysis for those measurements.

## Questions

Open **Questions** to see how each reply starts. Former CIA interviewers teach two rules in [*Spy the Lie*](https://www.supersummary.com/spy-the-lie/chapters-3-5-summary). Only count a reaction that begins within five seconds of the question, and only when two or more different signs land together. The list shows the signs in that window, how long the reply took and the highest lie risk score. **Most signs** puts the busiest replies first.

Select a question to play its last few words and the reaction. The numbered flags on the chart roll mark the same questions. A flag turns red when a reply reaches two signs. The list needs a transcript or a hot seat recording, and speaker labels make it more reliable. Set a **Focus** to leave out the interviewer’s own reactions.

## Transcript

Open **Transcript** to read along. The icons beside a line are the tells that landed while someone said it. Select one to inspect it. A bar beside the time marks lines where the lie risk reached 35, and the highlighted words set off a word tell. **With tells** hides every other line.

An analysis made without an API key offers **Add transcript** once the server has one. It keeps the tracking, and you can leave the page while it works.

## Chart roll

Everything below the video shares one time axis, so a spike lines up with the words, movements and questions around it.

- **Top moments** lists up to three peaks. Select one to jump to it or use its play button to watch the clip.
- Click or drag anywhere on the roll to move through the video. Hover over a mark to read it, and click to jump there.
- Each lane holds one kind of tell. Select its name to filter the list below. Select it again to show everything.
- Zoom with the buttons or pinch on a trackpad. Scroll sideways to move along. During playback the paper runs under the pen.

The panel beside the list explains the current moment. It shows the tells behind the score, how they overlap and any research on that pairing. Select a tell for close-ups, the measurement and what else might explain it. The scissors turn the moment into a clip.

Scroll down and the video docks beside the list, so you can keep reading while it plays.

## Lie risk

The meter in the top right scores each frame from 0 to 100. Tap it to see the points and inspect the tells behind them. The score uses game rules. A reading of 74 doesn’t mean a 74% chance someone lied.

**Focus** recalculates the score for the chosen face. Filtering the tell list keeps the score unchanged so you can explore the same peaks. The roll leaves gaps when the face isn’t tracked.

[Scoring rules](docs/research.md#lie-risk) explain how the points add up. The CSV includes the score for every tracked frame. The JSON report includes the rules, ranked peaks, point breakdowns and questions.

## Combinations

**Group tells** on the chart roll sets which tells count as one moment. Choose **that overlap** for tells whose detection windows share time. **Within 2 s** and **within 4 s** compare the times of the markers instead, which adds shorter sequences.

Use the arrows at the bottom of the moment panel to step through every combination. Its menu can narrow them to three or more tells, or to pairings with research notes.

## Find Shorts

Choose **Export → Find Shorts → Scan transcript**. One Astra request looks for both types of clips across the full recording. Open **Shorts** to return to the saved results.

- **Viral moments** ranks up to ten clips. The Hook Score adds up to 25 points each for the opening, clarity, surprise and payoff. It describes the edit’s appeal. It doesn’t predict views or affect the lie risk score.
- **Question dodges** lists up to six possible gaps between a question and the reply. Play the timestamp for the whole exchange, or click either quote to hear it separately. Each result shows what the speaker addressed and what remains open. Either list can be empty.

**Make Short** saves an editable vertical highlight and selects it for export. Question and reply appear as two adjacent cuts with a shared hook. Use **Preview Short** to check the framing and captions, then download the MP4. **Open Short** recalls your saved cuts. **Copy caption** copies the hook and source timestamp, including a YouTube link when available.

## Contradictions

Open **Contradictions → Scan transcript** on a new or saved analysis. Astra compares statements across the full recording. The app shows up to five pairs, or an empty result if none qualify. Each quote and timestamp comes from the saved transcript. Click either quote to play the passage, including footage outside the current focus.

- **Contradiction** means two claims appear mutually exclusive under the same conditions and share a speaker label in one audio section.
- **Reversal** means the speaker describes a change of position.
- **Tension** means the two statements appear to clash but could fit together. Check the context and listen to both passages, especially when the speaker is unconfirmed.

**Make Short** saves the passages as two custom highlights, selects just those clips and switches to 9:16. Edit the on-screen question, adjust either cut and choose **Preview Short**. The MP4 includes the original audio, captions, source timestamps and colour-coded **Earlier** and **Later** labels. **Copy caption** copies the question and timestamps, with links for YouTube sources.

**Pick two quotes** lets you search for any two transcript lines without a model call. The app puts them in chronological order. Reopening the same pair keeps your trims.

## Highlight reels

Choose **Export → New highlight** to start at the current playback position. Scrub through the full video and click **Start here** and **End here**, or type both times. Enter an optional title and click **Add highlight**. The title appears in the video. You can move either end of a custom clip, even past its original peak. The score updates to show the highest reading in the new range.

Open **Export → Highlight reel** and drag the six-dot handle beside a clip to move it. With the handle focused, press Space, use the up or down arrow, then press Space again to drop. Escape cancels the move. The app saves the order with the analysis. Unchecked clips keep their place, and both the reel and the numbered ZIP files follow the list from top to bottom.

The initial order puts custom clips first, followed by up to five suggestions in score order. You can add a highlight even if there are no suggestions. To delete a custom clip, choose **Edit → Remove → Delete**. Each download can include up to 20 clips totalling five minutes.

- **Download MP4** joins the selected clips into one reel. Select just one clip to download it on its own.
- Tick **Separate MP4s in a ZIP** and click **Download ZIP** for one video per highlight. Each filename includes the clip number, source timestamp and peak score. Each video keeps its tracking overlays, live score, audio and any available captions.

Click **Edit** beside a highlight to play the source footage. Type the start and end times, adjust them a second at a time or add the previous or next transcript line. **Preview** renders the short with the selected framing, scores and captions. Download it directly or return to **All clips** to include your edits in a reel or ZIP. The app saves timing, clip selections, framing, the ZIP option and the current scoring window with the local analysis. Reopen it from **History** to pick up where you left off. Custom clips stay in the list when you change focus. Edits to suggestions follow their peak timestamps, even when they drop out of the list. **Reset** restores the suggested timing.

Automatic cuts favour pauses and sentence endings within six seconds before and eight seconds after the peak. All clips run for 1–60 seconds. Suggested clips keep their peak in view. If you extend a clip beyond the person’s focus range, the audio and captions continue while scoring and tracking pause. Overlapping edits repeat the shared footage in a combined reel.

**Original** keeps the source framing at up to 1280 pixels on the long side. **Vertical 9:16** exports at 1080 × 1920 for TikTok, Instagram Reels and YouTube Shorts. The crop follows the tracked face and resets at cuts. Tight close-ups use blurred margins to keep the face clear of the score and captions. If a shot has no face track, the crop centres on the video.

Both formats render locally with FFmpeg, OpenCV and Pillow and use H.264 at 30 fps. The renderer normalises the source audio and adds a short fade at each cut. It burns in the tracking overlays and captions using the saved measurements and transcript. Longer transcript segments split across caption pages using estimated timing. Clips without transcript coverage have no captions.

## Case file

Choose **Export → Case file** for a report you can read, send or print. It’s one HTML file with the charts, stills, fonts and links inside, so it opens in any browser without Liar Liar. It holds up to five of the strongest moments with the frame, the tells, any second looks and the words spoken, replies that reach two signs, contradictions from a scan you’ve already run, and other explanations for every tell it mentions.

The file follows the current focus, baseline and **Group tells** setting. A hot seat file leads with the questions and the pick. Building one happens in the browser and sends nothing.

## Playback

| Control | Action |
| --- | --- |
| Space or K | Play or pause |
| Left or right arrow | Skip five seconds, or one with Shift |
| Comma or full stop | Step one frame back or forward |
| P or N | Previous or next tell in the current filter |
| M, C, O, F | Mute, captions, overlays, full screen |
| ? | Show the shortcuts |
| Overlays | Show or hide face tracking and signals |
| Export | Download a highlight reel, case file, report, frame data or transcript |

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

A dashed line marks each signal’s recent median, or its median in the baseline you set. Open **Signal shifts** to see the baseline, its range and the observed reading. Each sustained change counts once in the two-second window. Two or more different signals moving outside their ranges make a cluster. The **Signal shifts** tab lists the strongest point in each stretch.

A change of speaker, a cut or a break in tracking resets the baseline. With too little history, the player shows a dash. Recordings without speaker labels use visual signals alone. The [research notes](docs/research.md) cover the thresholds and limits.

The JSON report includes detected tells, word timings, cluster details and selected frame ranges. It also includes all combinations for the current focus and timing window with their source notes. Display filters only change the chart. The CSV keeps every frame, including facial and pose readings, focus, speaker label, shift count and the signals that changed. The last two columns give iris position as a percentage of eye width. Positive X points right in the video and positive Y points down. Empty cells indicate missing data.

## Data

The local server stores video, measurements and reports in `.data/jobs/`. Remove a saved analysis from **History**. Models live in `.data/models/`. Set `LIARLIAR_DATA` to change the storage directory.

The local matcher discards face vectors after grouping. It caches anonymous frame ranges alongside the recording, and the browser cuts the small portraits from the video each time. The browser remembers selected timestamps for each analysis.

With an API key, the server sends two-minute audio sections to [OpenAI for transcription and speaker labels](https://developers.openai.com/api/docs/guides/speech-to-text). Labels are local to each section. Whisper can supply plain transcription if speaker labelling is unavailable. When the transcript includes candidate responses, a second pass sends the relevant audio sections to Whisper for word timestamps. GPT-6.3 Astra receives selected frame pairs and measurements for visual notes. **Get a second look** sends up to 12 cropped frames and the measurements that flagged them. Choosing **Scan transcript** sends transcript text, timing and available speaker labels to Astra. Results are cached with the analysis until the transcript or scan settings change. The app runs the tell detectors locally and never searches the web during analysis. API usage incurs charges. Local deletion only removes files on this machine.

## Development

`npm run dev` starts Vite and the local API. Run `npm test`, `uv run ruff check server tests` and `npm run build` before committing. Tests use temporary job directories and the bundled sample. They don’t call OpenAI.
