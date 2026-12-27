type GalleryAudioOptions = {
  sources: [string, ...string[]]
  start: number
  isCurrent: () => boolean
  onMetadata: (duration: number) => void
  onTime: (time: number) => void
  onEnded: (ended: boolean) => void
  onBlocked: () => void
  onFailed: () => void
}

// One element per gallery. Changing photos must not restart its soundtrack.
export function connectGalleryAudio(audio: HTMLAudioElement, options: GalleryAudioOptions) {
  let index = 0,
    request = 0,
    stopped = false,
    playing = false
  let position = options.start
  let timer: ReturnType<typeof setTimeout> | undefined
  const active = () => !stopped && options.isCurrent()
  const clear = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const remember = () => {
    if (audio.readyState >= 1 && Number.isFinite(audio.currentTime)) position = audio.currentTime
    return position
  }
  const pause = () => {
    playing = false
    request++
    clear()
    audio.pause()
  }
  function next() {
    if (!active()) return
    clear()
    request++
    remember()
    audio.pause()
    const url = options.sources[++index]
    if (!url) {
      stopped = true
      options.onFailed()
      return
    }
    audio.src = url
    audio.load()
    if (playing) play()
  }
  function waiting() {
    if (active() && playing && timer === undefined) timer = setTimeout(next, 8000)
  }
  function play() {
    if (!active()) return
    playing = true
    const id = ++request
    waiting()
    void audio
      .play()
      .then(() => {
        if (request === id) clear()
      })
      .catch((error: unknown) => {
        // A failed request may also raise 'error', or settle after the next track started.
        if (!active() || id !== request) return
        const name = (error as { name?: string } | null)?.name
        if (name === 'NotAllowedError') {
          pause()
          options.onBlocked()
        } else if (name !== 'AbortError') next()
      })
  }
  audio.onerror = () => {
    if (audio.error) next()
  }
  audio.onwaiting = waiting
  audio.onplaying = clear
  audio.onloadedmetadata = () => {
    if (!active()) return
    if (position > 0) {
      const max = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.05) : position
      audio.currentTime = Math.min(position, max)
    }
    options.onMetadata(audio.duration)
  }
  audio.ontimeupdate = () => {
    if (active() && audio.readyState >= 1) options.onTime(remember())
  }
  audio.onended = () => {
    if (!active()) return
    clear()
    playing = false
    options.onEnded(true)
  }
  audio.onseeked = () => {
    if (!active()) return
    const ended = Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05
    options.onEnded(ended)
  }
  audio.src = options.sources[0]
  return {
    play,
    pause,
    position: remember,
    dispose() {
      stopped = true
      pause()
      audio.onerror = audio.onwaiting = audio.onplaying = audio.onloadedmetadata = null
      audio.ontimeupdate = audio.onended = audio.onseeked = null
      audio.removeAttribute('src')
      audio.load()
    }
  }
}
