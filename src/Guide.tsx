import type { ReactNode } from 'react'
import {
  ChevronDown,
  Clapperboard,
  Eye,
  FileText,
  FlaskConical,
  Gamepad2,
  Gauge,
  Keyboard,
  type LucideIcon,
  MessageCircleQuestion,
  Quote,
  ScanFace,
  Scale,
  Send,
  UserRoundSearch,
  Video,
} from 'lucide-react'
import { ShortcutList } from './Dialogs'
import './guide.css'

const papers = [
  ['https://doi.org/10.1207/s15327957pspr1003_2', 'Bond and DePaulo (2006) on how often people spot lies'],
  ['https://doi.org/10.1146/annurev-psych-010418-103135', 'Vrij et al. (2019) on nonverbal cues'],
  ['https://doi.org/10.1007/s10919-012-0132-y', 'Mann et al. (2012) on eye contact'],
  ['https://doi.org/10.1371/journal.pone.0040259', 'Wiseman et al. (2012) on eye movement'],
  ['https://doi.org/10.1002/acp.1190', 'Sporer and Schwandt (2006) on speech'],
]

const topics: { title: string; icon: LucideIcon; body: ReactNode }[] = [
  {
    title: 'Find your way around',
    icon: ScanFace,
    body: (
      <>
        <p>
          <strong>Signal monitor</strong> draws voice pitch, eyes, head and body as the video plays. The
          chart roll underneath lines up every flagged moment with the sound and the questions. Click
          anywhere on it to go there, or pinch to zoom.
        </p>
        <p>Scroll down to the lists and the video stays in the corner.</p>
      </>
    ),
  },
  {
    title: 'Tells',
    icon: Eye,
    body: (
      <>
        <p>
          A tell is a movement, sound or phrase that interviewers learn to watch for. Select the name of a
          lane on the roll to filter the list. Select a row to pause on the frame and see close-ups, the
          measurement and what else could explain it.
        </p>
        <p>
          <strong>Mismatch</strong> marks a yes with a head shake or a no with a nod.{' '}
          <strong>In sync</strong> marks the opposite, along with hands that keep a steady beat while
          someone talks. Those never add to the score. <strong>Words</strong> finds oaths, honesty claims,
          stalling and hedges in the transcript.
        </p>
        <p>
          If a tell looks wrong, open it and dismiss it. The score updates without it.{' '}
          <strong>Get a second look</strong> asks Astra whether the movement is really there and what
          everyday reason might explain it.
        </p>
      </>
    ),
  },
  {
    title: 'Questions',
    icon: MessageCircleQuestion,
    body: (
      <p>
        Former CIA interviewers only count what starts within five seconds of a question, and only when two
        or more different signs land together. A red flag on the roll marks a reply that reaches two.
      </p>
    ),
  },
  {
    title: 'Lie risk',
    icon: Gauge,
    body: (
      <>
        <p>
          Points add up when tells land together. It’s a game score, so 74 doesn’t mean a 74% chance of a
          lie. Select the score on the video to see the points, or play the <strong>Top moments</strong>{' '}
          above the roll.
        </p>
        <p>
          <strong>Group tells</strong> sets how close together tells must be to count as one moment.
        </p>
      </>
    ),
  },
  {
    title: 'Baseline',
    icon: Scale,
    body: (
      <p>
        Mark a stretch where they talk about something easy, such as their name or their job. Everything
        else is then compared with it, and the panel beside the list shows what changed.
      </p>
    ),
  },
  {
    title: 'Focus',
    icon: UserRoundSearch,
    body: (
      <p>
        When more than one person appears, select a face under the title. The charts and tells follow that
        person, and <strong>Skip others</strong> plays only their parts. A match can be wrong, especially in
        wide shots. If someone is missing, open <strong>Focus</strong> and add a frame that shows them.
      </p>
    ),
  },
  {
    title: 'Hot seat',
    icon: Video,
    body: (
      <p>
        Record someone on your webcam as they answer cards. The easy warm-up questions set their baseline.
        Liar Liar then picks the answer that strayed furthest and keeps count of how often it’s right.
      </p>
    ),
  },
  {
    title: 'Spot the tell',
    icon: Gamepad2,
    body: (
      <p>
        Watch a silent clip and pick the movement the scanner caught. Tap an answer or use keys 1–3. After
        the last round, <strong>Challenge a friend</strong> plays the same clips again on this device.
      </p>
    ),
  },
  {
    title: 'Shorts and highlight reels',
    icon: Clapperboard,
    body: (
      <>
        <p>
          <strong>Shorts → Scan transcript</strong> finds strong clips and possible question dodges. The
          Hook Score rates the opening, clarity, surprise and payoff out of 25 each.{' '}
          <strong>Make Short</strong> saves a vertical cut you can edit.
        </p>
        <p>
          <strong>Export → Highlight reel</strong> holds your clips and up to five suggestions. Drag the
          handle to reorder them, or select <strong>Edit</strong> to change the timing. The scissors beside
          a moment turn it into a clip.
        </p>
      </>
    ),
  },
  {
    title: 'Contradictions',
    icon: Quote,
    body: (
      <p>
        <strong>Scan transcript</strong> compares statements from the whole recording. A reversal means
        someone describes changing their mind. A tension means both statements could still be true. Play
        both quotes before you decide, or use <strong>Pick two quotes</strong> to choose your own.
      </p>
    ),
  },
  {
    title: 'Case file',
    icon: FileText,
    body: (
      <p>
        <strong>Export → Case file</strong> saves a report you can send or print. It holds the charts, the
        strongest moments with a still and the words spoken, and what else could explain each tell. Set a
        focus first to leave everyone else out.
      </p>
    ),
  },
  { title: 'Keyboard shortcuts', icon: Keyboard, body: <ShortcutList /> },
  {
    title: 'What goes to OpenAI',
    icon: Send,
    body: (
      <p>
        Video and measurements stay on this computer. With a key, the app sends the sound to OpenAI for a
        transcript with speaker labels. GPT-6.3 Astra gets a few frames and their measurements to write the
        notes or a second look, and the transcript when you scan it. OpenAI charges for these requests.
      </p>
    ),
  },
  {
    title: 'Does any of this work?',
    icon: FlaskConical,
    body: (
      <>
        <p>
          Not reliably. No movement, sound or phrase shows that someone is lying, and people only spot lies
          slightly more often than a coin toss would. Nerves, glasses, lighting and camera angles all set
          off tells.
        </p>
        <ul>
          {papers.map(([url, name]) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
            </li>
          ))}
        </ul>
      </>
    ),
  },
]

export function Guide() {
  return (
    <div className="guide">
      {topics.map(({ title, icon: Icon, body }, i) => (
        <details key={title} name="guide" open={!i}>
          <summary>
            <Icon size={18} />
            {title}
            <ChevronDown size={16} />
          </summary>
          {body}
        </details>
      ))}
    </div>
  )
}
