import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectGalleryAudio } from '../../src/renderer/src/galleryAudio'

function setup() {
  vi.useFakeTimers()
  const audio = {
    src: '',
    currentTime: 0,
    duration: 20,
    readyState: 0,
    error: null as null | object,
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    load: vi.fn(() => {
      audio.readyState = 0
      audio.currentTime = 0
      audio.error = null
    }),
    removeAttribute: vi.fn(() => {
      audio.src = ''
    }),
    onerror: null as (() => void) | null,
    onplaying: null as (() => void) | null,
    onwaiting: null as (() => void) | null,
    onloadedmetadata: null as (() => void) | null,
    ontimeupdate: null as (() => void) | null,
    onended: null as (() => void) | null,
    onseeked: null as (() => void) | null
  }
  const events = {
    isCurrent: vi.fn(() => true),
    onMetadata: vi.fn(),
    onTime: vi.fn(),
    onEnded: vi.fn(),
    onBlocked: vi.fn(),
    onFailed: vi.fn()
  }
  const controller = connectGalleryAudio(audio as unknown as HTMLAudioElement, {
    ...events,
    sources: ['first', 'second'],
    start: 2
  })
  const fail = () => {
    audio.error = {}
    audio.onerror?.()
  }
  return { audio, events, controller, fail }
}
afterEach(() => {
  vi.useRealTimers()
})

describe('gallery soundtrack', () => {
  it('keeps the last position on fallback, including while the new source is loading', async () => {
    const { audio, events, controller, fail } = setup()
    expect(audio.src).toBe('first')
    expect(audio.play).not.toHaveBeenCalled()
    controller.play()
    audio.readyState = 1
    audio.onloadedmetadata?.()
    expect(audio.currentTime).toBe(2)
    audio.currentTime = 7
    audio.ontimeupdate?.()
    expect(events.onTime).toHaveBeenCalledWith(7)
    fail()
    expect(audio.src).toBe('second')
    expect(controller.position()).toBe(7)
    audio.readyState = 1
    audio.onloadedmetadata?.()
    expect(audio.currentTime).toBe(7)
    expect(audio.play).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(9000)
    expect(events.onFailed).not.toHaveBeenCalled()
    audio.onended?.()
    expect(events.onEnded).toHaveBeenCalledWith(true)
    audio.currentTime = 3
    audio.onseeked?.()
    expect(events.onEnded).toHaveBeenLastCalledWith(false)
  })
  it('advances once when both an error and a rejected play promise arrive', async () => {
    const { audio, events, controller, fail } = setup()
    audio.play.mockRejectedValueOnce(new Error('decode failed'))
    controller.play()
    fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(audio.src).toBe('second')
    expect(events.onFailed).not.toHaveBeenCalled()
    fail()
    fail()
    controller.play()
    expect(events.onFailed).toHaveBeenCalledTimes(1)
    expect(audio.play).toHaveBeenCalledTimes(2)
  })
  it('tries another URL even if only play() rejects', async () => {
    const { audio, controller } = setup()
    audio.play.mockRejectedValueOnce(new DOMException('unsupported', 'NotSupportedError'))
    controller.play()
    await vi.advanceTimersByTimeAsync(0)
    expect(audio.src).toBe('second')
  })
  it('allows a user gesture after blocked autoplay without exhausting URLs', async () => {
    const { audio, controller, events } = setup()
    audio.play.mockRejectedValueOnce(new DOMException('gesture required', 'NotAllowedError'))
    controller.play()
    await vi.advanceTimersByTimeAsync(9000)
    expect(events.onBlocked).toHaveBeenCalledOnce()
    expect(audio.src).toBe('first')
    controller.play()
    await vi.advanceTimersByTimeAsync(9000)
    expect(audio.src).toBe('first')
    expect(audio.play).toHaveBeenCalledTimes(2)
  })
  it('bounds stalled loads without advancing during pause', async () => {
    const { audio, controller, events } = setup()
    audio.play.mockImplementation(() => new Promise<void>(() => {}))
    controller.play()
    await vi.advanceTimersByTimeAsync(8000)
    expect(audio.src).toBe('second')
    audio.onplaying?.()
    await vi.advanceTimersByTimeAsync(9000)
    audio.onwaiting?.()
    controller.pause()
    await vi.advanceTimersByTimeAsync(9000)
    expect(events.onFailed).not.toHaveBeenCalled()
    controller.play()
    await vi.advanceTimersByTimeAsync(8000)
    expect(events.onFailed).toHaveBeenCalledOnce()
  })
  it('does not restart after a pause or let previous works affect the current one', async () => {
    const { audio, controller, events, fail } = setup()
    controller.play()
    controller.pause()
    fail()
    expect(audio.src).toBe('second')
    expect(audio.play).toHaveBeenCalledOnce()
    events.isCurrent.mockReturnValue(false)
    fail()
    controller.dispose()
    await vi.advanceTimersByTimeAsync(9000)
    expect(audio.src).toBe('')
    expect(audio.onerror).toBeNull()
    expect(events.onFailed).not.toHaveBeenCalled()
  })
})
