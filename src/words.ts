import type { SpeakerTurn } from './behaviour'
import type { Segment } from './model'
import type { Tell } from './tells'

// Phrases that FBI and CIA interview training teaches people to listen for.
// The transcript has a time for each line, so a phrase gets the moment its
// first letter falls on. Lines are joined first: speech recognition often
// breaks one in the middle of a sentence.
type Rule = {
  kind: string
  title: string
  detail: string
  match: RegExp
  // By default a phrase inside a question is skipped, since the interviewer
  // asks most of them. 'reply' accepts one that comes straight after another.
  asked?: 'any' | 'reply'
  when?: RegExp
}

const rules: Rule[] = [
  {
    kind: 'oath',
    title: 'Swears to it',
    detail: 'The speaker backs a claim with an oath instead of a detail.',
    match:
      /\b(?:i swear(?: to god| on (?:my|a|the) \w+(?: \w+)?)?|as god is my witness|honest to god|cross my heart|hand on (?:my )?heart|on my (?:mother|mum|mom|kid|child|children)(?:'s|s'|’s|s’)? li(?:fe|ves))\b/gi,
  },
  {
    kind: 'honesty',
    title: 'Honesty claim',
    detail: 'The speaker vouches for their own honesty.',
    match:
      /\b(?:to be (?:perfectly |totally |completely |brutally |quite |very |really )?(?:honest|frank|candid)|(?<!\b(?:answer|speak|act|talk|work) )honestly|frankly|truthfully|candidly|in all (?:honesty|candou?r)|to tell you the truth|i['’]m not (?:going to|gonna) lie|i won['’]t lie|let me be (?:very |perfectly |totally )?(?:clear|honest))\b|(?<=^|[.,;:!?¶] |\b(?:and|but|so) )(?:believe|trust) me\b/gi,
  },
  {
    kind: 'character',
    title: 'Character reference',
    detail: 'The speaker answers with what kind of person they are.',
    asked: 'any',
    match:
      /\bi(?:['’]m| am) (?:not (?:that|the) (?:kind|type|sort) of \w+|an? (?:very |truly )?(?:honest|decent|ethical|loyal|good) (?:person|man|woman|guy|human being))\b|\b(?:ask anyone|(?:anyone|everyone|anybody|everybody|people) who knows? me)\b|\bwhy would i (?:lie|do that|do something like that)\b|\bi would never (?:do|say|hurt|harm|lie|steal|cheat)\b/gi,
  },
  {
    kind: 'denial',
    title: 'Formal denial',
    detail: 'The speaker spells out the denial where a contraction would be usual.',
    match:
      /\bi (?:(?:did|was|had|have) (?:not|never)|do not(?! (?:know|think|want|need|believe|mean|see|recall|remember)\b)|would not have)\b(?! (?:only|just)\b)/gi,
  },
  {
    kind: 'distance',
    title: 'Distancing words',
    detail: 'The speaker refers to someone without using a name.',
    match:
      /\bthat (?:woman|man|person|individual|gentleman|lady|guy)\b(?!['’]s| (?:who|that|whose|with|in|over|you|we|i)\b)/gi,
  },
  {
    kind: 'stall',
    title: 'Buys time',
    detail: 'The reply comments on the question before answering it.',
    asked: 'reply',
    match:
      /\b(?:that['’]s|that is|it['’]s) (?:an? )?(?:really |very |such an? )?(?:good|great|interesting|fair|excellent|tough|hard|important) question\b|(?<=^|[.!?¶] )(?:good|great|interesting|excellent|tough) question\b|\bi['’]m (?:really |so )?glad you asked\b|\bwhat do you mean\b|\b(?:could|can) you repeat (?:the|that)\b|\blet me think\b|\bhow (?:do|should|can) i (?:put|say) (?:this|it)\b|\bwhy (?:do|would|are) you ask(?:ing)?\b/gi,
  },
  {
    kind: 'referral',
    title: 'Points to an earlier answer',
    detail: 'The speaker says they have covered this before.',
    match:
      /\b(?:as|like) i(?:['’]ve| have)?(?: just| already)? (?:said|told you|mentioned|stated|explained)\b|\bi(?:['’]ve| have)? already (?:answered|told you|said|addressed|explained)\b|\bas we(?:['’]ve| have)? (?:repeatedly|already|previously) (?:said|stated)\b/gi,
  },
  {
    kind: 'memory',
    title: 'Memory hedge',
    detail: 'The speaker limits the answer to what they can recall.',
    match:
      /\b(?:as far as i(?:['’]m| am)? (?:know|knew|recall|remember|aware)|to the best of my (?:knowledge|recollection|memory)|i (?:don['’]t|do not|can['’]t|cannot|couldn['’]t) (?:really |quite |exactly |specifically )?(?:recall|remember)|not that i(?:['’]m| am)? (?:know of|knew of|can recall|recall|remember|aware of)|i have no (?:specific )?(?:recollection|memory)|if (?:i (?:recall|remember)|memory serves))\b/gi,
  },
  {
    kind: 'closer',
    title: 'Closes the story',
    detail: 'The speaker signs off with a phrase that leaves room for more.',
    match:
      /\bthat(?:['’]s| is| was) (?:(?:about|pretty much|basically|more or less) (?:it|all|what happened)|all i (?:know|remember|recall|can (?:say|remember|recall|tell you)))\b/gi,
  },
  {
    kind: 'bridge',
    title: 'Skips ahead',
    detail: 'The account jumps forward without saying what happened in between.',
    match:
      /\b(?:(?:the )?next thing (?:i knew|i know|i remember|you know)|before i knew it|some ?time later|a (?:short|little) (?:time|while) later|a while later|shortly (?:after(?:wards?)?|thereafter)|later on|after that|(?<=^|[.!?¶] )eventually)\b/gi,
    // Only a first-person account of the past has a gap to skip.
    when: /\b(?:i|we)\b.*\b(?:was|were|had|went|came|got|did|said|told|left|took|saw|knew|\w{2,}ed)\b/i,
  },
  {
    kind: 'started',
    title: 'Unfinished action',
    detail: 'The verb says the action began. It doesn’t say it ended.',
    match: /\b(?:i|we) (?:started|began|commenced|proceeded) to (?!be\b)\w+/gi,
  },
]

export const wordKinds = [...rules.map((r) => r.kind), 'echo', 'counter', 'hedging']

const hedge =
  /\b(?:kind of|sort of|i guess|i think|i suppose|probably|maybe|perhaps|possibly|basically|more or less|for the most part|roughly|somewhat|in a way|to some extent|you know|i mean|um+|uh+)\b/gi
const hedgeWindow = 12

// “It’s hard to tell, right?” is a statement with a tag on the end.
const opening =
  /^(?:(?:well|so|but|and|look|okay|ok|yeah|now|i mean|you know)[, ]+)*(?:who|what|when|where|why|how|which|is|are|am|was|were|do|does|did|can|could|should|would|will|have|has|had|(?:is|are|was|do|does|did|would|could|should|have|has)n['’]t)\b/i
const asks = (text: string) =>
  opening.test(text) && !/\b(?:right|yeah|okay|correct|you know)\?\W*$/i.test(text)

type Line = { from: number; to: number; segment: Segment }
export type Sentence = { from: number; to: number; text: string; asked: boolean; speaker?: string }

function speakerAt(line: Segment, turns: SpeakerTurn[]) {
  if (line.speaker) return line.speaker
  let best: string | undefined,
    longest = 0
  for (const t of turns) {
    if (t.start >= line.end) break
    const shared = Math.min(t.end, line.end) - Math.max(t.start, line.start)
    if (t.speaker && shared > longest) {
      longest = shared
      best = t.speaker
    }
  }
  return longest >= (line.end - line.start) * 0.6 ? best : undefined
}

export function readTranscript(transcript: Segment[], turns: SpeakerTurn[]) {
  const lines: Line[] = []
  let text = ''
  let previous: string | undefined
  const sentences: Sentence[] = []
  let open = 0
  const close = (end: number, speaker?: string) => {
    const part = text.slice(open, end)
    // Start on the first letter. The space before it belongs to the last line.
    const from = open + part.search(/\S/)
    if (part.trim())
      sentences.push({ from, to: end, text: part.trim(), asked: /\?\W*$/.test(part), speaker })
    open = end
  }
  const sorted = turns === transcript ? turns : [...turns].sort((a, b) => a.start - b.start)
  for (const segment of transcript) {
    const speaker = speakerAt(segment, sorted === transcript ? [] : sorted)
    const changed = speaker !== previous && speaker && previous
    if (changed && text) {
      // A phrase never runs from one speaker into the next.
      close(text.length, previous)
      text += '¶ '
      open = text.length
    } else if (text) text += ' '
    const from = text.length
    const spoken = segment.text.trim()
    text += spoken
    lines.push({ from, to: text.length, segment })
    for (const stop of spoken.matchAll(/[.!?…]+["”’')\]]*(?=\s|$)/g))
      close(from + stop.index + stop[0].length, speaker)
    if (speaker) previous = speaker
  }
  close(text.length, previous)
  let cursor = 0
  const locate = (index: number) => {
    if (lines[cursor]?.from > index) cursor = 0
    while (cursor + 1 < lines.length && lines[cursor + 1].from <= index) cursor++
    return lines[cursor]
  }
  const time = (index: number) => {
    const { from, to, segment } = locate(index)
    const share = to > from ? Math.min(1, Math.max(0, (index - from) / (to - from))) : 0
    return segment.start + share * (segment.end - segment.start)
  }
  return { text, sentences, time, locate }
}

const swap: Record<string, string> = {
  i: 'you',
  me: 'you',
  my: 'your',
  mine: 'yours',
  am: 'are',
  we: 'you',
  us: 'you',
  our: 'your',
  was: 'were',
}
const filler = new Set([
  'well',
  'so',
  'um',
  'uh',
  'yeah',
  'yes',
  'no',
  'look',
  'i',
  'mean',
  'okay',
  'ok',
  'like',
  'and',
  'oh',
])
const common = new Set(
  'a an the of to in on for and or is are was were do does did be been it that this what how why when who where which you your we they he she as at with about have has had not can could would will should think'.split(
    ' ',
  ),
)
const tokens = (text: string) =>
  (
    text
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/[a-z0-9']+/g) ?? []
  ).map((w) => swap[w] ?? w)

// How many words of the question come back in a row at the top of the reply.
export function echoed(question: string, reply: string) {
  const asked = tokens(question)
  const said = tokens(reply)
  while (said.length && filler.has(said[0])) said.shift()
  const head = said.slice(0, asked.length + 4)
  let best: string[] = []
  for (let i = 0; i < asked.length; i++)
    for (let j = 0; j < Math.min(5, head.length); j++) {
      let n = 0
      while (i + n < asked.length && j + n < head.length && asked[i + n] === head[j + n]) n++
      if (n > best.length) best = asked.slice(i, i + n)
    }
  return best.length >= 4 && best.some((w) => !common.has(w) && w.length > 2) ? best.length : 0
}

export function wordTells(transcript: Segment[], turns: SpeakerTurn[] = transcript): Tell[] {
  if (!transcript.length) return []
  const { text, sentences, time, locate } = readTranscript(transcript, turns)
  const found: Tell[] = []
  const add = (kind: string, title: string, detail: string, from: number, to: number, phrase?: string) => {
    const at = time(from)
    const event: Tell = {
      kind,
      group: 'Words',
      title,
      detail,
      start: at,
      at,
      end: Math.max(at + 0.4, time(to)),
      segment: locate(from).segment.start,
    }
    if (phrase) event.phrase = phrase
    found.push(event)
  }
  const sentenceAt = (index: number) => sentences.findIndex((s) => s.from <= index && index < s.to)
  const taken: [number, number][] = []
  for (const rule of rules)
    for (const m of text.matchAll(rule.match)) {
      const from = m.index,
        to = from + m[0].length
      // An oath can contain an honesty claim. Count the phrase once.
      if (taken.some(([a, b]) => from < b && to > a)) continue
      const n = sentenceAt(from)
      const sentence = sentences[n]
      if (!sentence || (rule.when && !rule.when.test(sentence.text))) continue
      const before = sentences[n - 1]
      const reply = before?.asked && (!before.speaker || before.speaker !== sentence.speaker)
      if (sentence.asked && rule.asked !== 'any' && !(rule.asked === 'reply' && reply)) continue
      taken.push([from, to])
      add(rule.kind, rule.title, rule.detail, from, to, m[0])
    }

  for (let i = 1; i < sentences.length; i++) {
    const question = sentences[i - 1],
      reply = sentences[i]
    // Without two different labels the next line may be the same person.
    if (!question.asked || !question.speaker || !reply.speaker || question.speaker === reply.speaker)
      continue
    if (!asks(question.text)) continue
    const count = echoed(question.text, reply.text)
    if (count) {
      add(
        'echo',
        'Repeats the question',
        'The reply opens with ' + count + ' words from the question.',
        reply.from,
        reply.to,
      )
    } else if (reply.asked && asks(reply.text) && tokens(reply.text).length >= 4) {
      add(
        'counter',
        'Answers with a question',
        'The first thing back is another question.',
        reply.from,
        reply.to,
      )
    }
  }

  // Everyone hedges. Look for a stretch far above this recording's own rate.
  const hedges = [...text.matchAll(hedge)].map((m) => ({
    from: m.index,
    to: m.index + m[0].length,
    at: time(m.index),
  }))
  const spoken = transcript.reduce((n, s) => n + s.end - s.start, 0)
  const usual = (hedges.length / Math.max(spoken, hedgeWindow)) * hedgeWindow
  const limit = Math.max(5, Math.ceil(usual * 2.5))
  let next = -Infinity
  for (let i = 0; i + limit <= hedges.length; i++) {
    const first = hedges[i]
    if (first.at < next) continue
    let last = i
    while (last + 1 < hedges.length && hedges[last + 1].at - first.at <= hedgeWindow) last++
    const count = last - i + 1
    if (count < limit) continue
    const span = Math.max(1, Math.round(hedges[last].at - first.at))
    add(
      'hedging',
      'Hedges pile up',
      count +
        ' hedges or fillers in ' +
        span +
        ' s. This recording averages ' +
        usual.toFixed(1) +
        ' in the same time.',
      first.from,
      hedges[last].to,
    )
    next = hedges[last].at + hedgeWindow
  }
  return found.sort((a, b) => a.at - b.at)
}
