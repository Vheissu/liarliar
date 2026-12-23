import face from './face.json'
import { urlFor, type Analysis } from './model'

function once(video: HTMLVideoElement, name: 'loadeddata' | 'seeked') {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => end(new Error('The video took too long to load.')), 15000)
    const done = () => end()
    const failed = () => end(new Error('The video couldn’t be read.'))
    function end(error?: Error) {
      clearTimeout(timer)
      video.removeEventListener(name, done)
      video.removeEventListener('error', failed)
      if (error) reject(error)
      else resolve()
    }
    video.addEventListener(name, done)
    video.addEventListener('error', failed)
  })
}

function drawFace(ctx: CanvasRenderingContext2D, data: Analysis, index: number) {
  const { points } = data.signals
  const { width, height } = ctx.canvas
  const offset = index * points.length * 2
  if (!data.landmarks[offset] && !data.landmarks[offset + 1]) return
  const place = new Map(
    points.map((id, i) => [
      id,
      [
        (data.landmarks[offset + 2 * i] * width) / 10000,
        (data.landmarks[offset + 2 * i + 1] * height) / 10000,
      ],
    ]),
  )
  const trace = (chains: number[][], size: number, opacity: number) => {
    ctx.beginPath()
    for (const chain of chains)
      chain.forEach((id, i) => {
        const [x, y] = place.get(id)!
        if (i) ctx.lineTo(x, y)
        else ctx.moveTo(x, y)
      })
    ctx.lineWidth = (size * width) / 1000
    ctx.globalAlpha = opacity
    ctx.stroke()
  }
  ctx.save()
  ctx.strokeStyle = '#91ffda'
  ctx.lineJoin = 'round'
  trace(face.mesh, 1.2, 0.55)
  trace([face.outline, ...face.features], 2.2, 0.95)
  ctx.restore()
}

// Read frames from the local copy without moving the player.
async function grab(
  data: Analysis,
  indices: number[],
  use: (video: HTMLVideoElement, index: number) => void,
) {
  if (!indices.length) return
  const { frames } = data.signals
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = urlFor(data.report.id, 'video.mp4')
  try {
    await once(video, 'loadeddata')
    for (const index of indices) {
      const start = frames[index][0]
      const ready = once(video, 'seeked')
      // Seek inside the frame, including when the video has irregular timestamps.
      video.currentTime = (start + (frames[index + 1]?.[0] ?? start + 0.001)) / 2
      await ready
      use(video, index)
    }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

export async function stills(data: Analysis, indices: number[]) {
  const images = new Map<number, string>()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  await grab(data, indices, (video, index) => {
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    drawFace(ctx, data, index)
    images.set(index, canvas.toDataURL('image/jpeg', 0.84))
  })
  return images
}

// Square crops around the tracked face.
export async function portraits(data: Analysis, indices: number[], size = 96) {
  const images = new Map<number, string>()
  const { points } = data.signals
  const ids = face.outline.map((id) => points.indexOf(id))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  await grab(data, indices, (video, index) => {
    const { videoWidth: w, videoHeight: h } = video
    const at = (i: number, axis: 0 | 1) =>
      (data.landmarks[(index * points.length + i) * 2 + axis] * (axis ? h : w)) / 10000
    const xs = ids.map((i) => at(i, 0)),
      ys = ids.map((i) => at(i, 1))
    const top = Math.min(...ys),
      bottom = Math.max(...ys)
    // Leave room for hair above the landmarks.
    const side = Math.min(w, h, (bottom - top) * 1.55)
    const x = (Math.min(...xs) + Math.max(...xs) - side) / 2,
      y = (top + bottom) / 2 - side * 0.56
    const place = (v: number, limit: number) => Math.max(0, Math.min(limit - side, v))
    ctx.drawImage(video, place(x, w), place(y, h), side, side, 0, 0, size, size)
    images.set(index, canvas.toDataURL('image/jpeg', 0.86))
  })
  return images
}
