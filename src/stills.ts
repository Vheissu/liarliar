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
export async function stills(data: Analysis, indices: number[]) {
  const images = new Map<number, string>()
  if (!indices.length) return images
  const { frames } = data.signals
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = urlFor(data.report.id, 'video.mp4')
  try {
    await once(video, 'loadeddata')
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')!
    for (const index of indices) {
      const start = frames[index][0]
      const ready = once(video, 'seeked')
      // Seek inside the frame, including when the video has irregular timestamps.
      video.currentTime = (start + (frames[index + 1]?.[0] ?? start + 0.001)) / 2
      await ready
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      drawFace(ctx, data, index)
      images.set(index, canvas.toDataURL('image/jpeg', 0.84))
    }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
  return images
}
