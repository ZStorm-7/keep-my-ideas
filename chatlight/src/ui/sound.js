'use strict'
// The garden's sounds, made on the spot: no files. All notes come from one five-note scale, so any two fit together.
// Kept short (under a second), soft, and between about 500 Hz and 2 kHz. Nothing plays for scrolling or for refreshes.
;(() => {
  const SCALE = [587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51, 1567.98] // D E G A B, then higher
  const LOUD = 0.26

  /** A chat always has the same note, so you learn which one you brushed. */
  const noteOf = id => {
    let sum = 0
    for (const c of String(id)) sum = (sum * 31 + c.charCodeAt(0)) >>> 0
    return SCALE[sum % SCALE.length]
  }

  function kit(ctx, out) {
    const gain = (at, peak, attack, length) => {
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(peak, at + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, at + length)
      g.connect(out)
      return g
    }
    const tone = (at, hz, { to = hz, type = 'sine', peak = 0.5, attack = 0.004, length = 0.3 } = {}) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(hz, at)
      if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, at + length * 0.6)
      o.connect(gain(at, peak, attack, length))
      o.start(at)
      o.stop(at + length + 0.02)
    }
    /** A plucked string: a soft note with a quick, quiet overtone. */
    const pluck = (at, hz, peak = 0.5) => {
      tone(at, hz, { type: 'triangle', peak, length: 0.42 })
      tone(at, hz * 2.01, { peak: peak * 0.25, length: 0.14 })
    }
    const rustle = (at, { peak = 0.25, length = 0.09, hz = 2400 } = {}) => {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const noise = ctx.createBufferSource()
      const band = ctx.createBiquadFilter()
      Object.assign(band, { type: 'bandpass' })
      band.frequency.value = hz
      band.Q.value = 0.9
      noise.buffer = buffer
      noise.connect(band)
      band.connect(gain(at, peak, length * 0.3, length))
      noise.start(at)
    }
    return {
      out: t => { rustle(t, { length: 0.16, hz: 1500, peak: 0.2 }); pluck(t + 0.03, SCALE[0], 0.26) },
      open: t => { rustle(t, { length: 0.2, hz: 1800, peak: 0.2 }); pluck(t + 0.02, SCALE[0], 0.3); pluck(t + 0.09, SCALE[2], 0.3) },
      close: t => { pluck(t, SCALE[2], 0.24); pluck(t + 0.07, SCALE[0], 0.2) },
      tap: t => tone(t, 1180, { to: 760, peak: 0.28, attack: 0.002, length: 0.06 }),
      on: t => { tone(t, SCALE[1], { peak: 0.3, length: 0.1 }); tone(t + 0.06, SCALE[4], { peak: 0.3, length: 0.16 }) },
      off: t => { tone(t, SCALE[4], { peak: 0.26, length: 0.1 }); tone(t + 0.06, SCALE[1], { peak: 0.26, length: 0.16 }) },
      copy: t => { tone(t, SCALE[3], { peak: 0.3, length: 0.09 }); tone(t + 0.05, SCALE[5], { peak: 0.28, length: 0.18 }) },
      water: t => [0, 0.12, 0.24].forEach((d, i) => tone(t + d, 520 + i * 90, { to: 1150 + i * 160, peak: 0.34, length: 0.13 })),
      pick: t => { rustle(t, { peak: 0.3 }); [0, 2, 3, 5].forEach((n, i) => pluck(t + 0.04 + i * 0.065, SCALE[n], 0.32)) },
      brush: (t, id) => pluck(t, noteOf(id), 0.3),
      'needs-you': t => { pluck(t, SCALE[2], 0.42); pluck(t + 0.15, SCALE[5], 0.42) },
      stuck: t => { pluck(t, SCALE[3], 0.4); pluck(t + 0.17, SCALE[0], 0.4) },
      done: t => [0, 2, 4].forEach((n, i) => pluck(t + i * 0.08, SCALE[n], 0.34)),
      limit: t => { pluck(t, SCALE[1], 0.4); pluck(t + 0.16, SCALE[1], 0.34) },
    }
  }

  let ctx, sounds
  const lately = new Map()
  const api = {
    on: true,
    kit, noteOf, LOUD,
    /** Starting the sound system takes a sixth of a second, so it is done ahead of time, never in the middle of a motion. */
    warm() {
      if (ctx) return
      ctx = new AudioContext({ latencyHint: 'interactive' })
      const master = ctx.createGain()
      master.gain.value = LOUD
      const soft = ctx.createDynamicsCompressor()
      master.connect(soft)
      soft.connect(ctx.destination)
      sounds = kit(ctx, master)
      ctx.suspend()
    },
    play(name, id) {
      if (!api.on) return
      const now = performance.now()
      if (now - (lately.get(name) || -1e9) < (name === 'brush' ? 45 : 90)) return // never a burst
      lately.set(name, now)
      try {
        api.warm()
        const start = () => sounds[name]?.(ctx.currentTime + 0.005, id)
        if (ctx.state === 'running') start()
        else ctx.resume().then(start)
        // Let the sound card rest when the garden has been quiet for a while.
        clearTimeout(api.rest)
        api.rest = setTimeout(() => ctx.suspend(), 4000)
      } catch {
        // No sound device: the garden is simply silent.
      }
    },
  }
  if (typeof module !== 'undefined') module.exports = api
  else window.sound = api
})()
