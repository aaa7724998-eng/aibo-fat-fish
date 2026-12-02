export type SoundscapeId = 'off' | 'ocean' | 'rain' | 'deep'

class SleepSoundscapePlayer {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private lfo: OscillatorNode | null = null
  private source: AudioBufferSourceNode | null = null
  private currentId: SoundscapeId = 'off'

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds = 6): AudioBuffer {
    const sampleRate = ctx.sampleRate
    const length = sampleRate * seconds
    const buffer = ctx.createBuffer(2, length, sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch)
      let b0 = 0
      let b1 = 0
      let b2 = 0
      let b3 = 0
      let b4 = 0
      let b5 = 0
      let b6 = 0
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + white * 0.0555179
        b1 = 0.99332 * b1 + white * 0.0750759
        b2 = 0.96900 * b2 + white * 0.1538520
        b3 = 0.86650 * b3 + white * 0.3104856
        b4 = 0.55000 * b4 + white * 0.5329522
        b5 = -0.7616 * b5 - white * 0.0168980
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05
        b6 = white * 0.115926
      }
    }
    return buffer
  }

  play(id: SoundscapeId, volume = 0.35): void {
    this.stop()
    this.currentId = id
    if (id === 'off') return

    try {
      const ctx = this.ensureContext()
      const noise = ctx.createBufferSource()
      noise.buffer = this.createPinkNoiseBuffer(ctx, 6)
      noise.loop = true

      const filter = ctx.createBiquadFilter()
      const master = ctx.createGain()
      master.gain.setValueAtTime(0.001, ctx.currentTime)
      master.gain.exponentialRampToValueAtTime(Math.max(0.02, volume * 0.65), ctx.currentTime + 1.2)

      if (id === 'ocean') {
        filter.type = 'lowpass'
        filter.frequency.value = 420
        filter.Q.value = 0.7

        // Gentle 9-second ocean wave swell
        const waveGain = ctx.createGain()
        waveGain.gain.value = 0.65
        const lfo = ctx.createOscillator()
        const lfoDepth = ctx.createGain()
        lfo.frequency.value = 0.11
        lfoDepth.gain.value = 0.32
        lfo.connect(lfoDepth)
        lfoDepth.connect(waveGain.gain)
        lfo.start()
        this.lfo = lfo

        noise.connect(filter)
        filter.connect(waveGain)
        waveGain.connect(master)
      } else if (id === 'rain') {
        filter.type = 'bandpass'
        filter.frequency.value = 1150
        filter.Q.value = 0.45
        noise.connect(filter)
        filter.connect(master)
      } else {
        // Deep underwater cozy drone
        filter.type = 'lowpass'
        filter.frequency.value = 210
        filter.Q.value = 1.1
        noise.connect(filter)
        filter.connect(master)
      }

      master.connect(ctx.destination)
      noise.start()

      this.source = noise
      this.masterGain = master
    } catch {
      // ignore audio context restrictions
    }
  }

  setVolume(volume: number): void {
    if (!this.ctx || !this.masterGain) return
    const target = Math.max(0.01, Math.min(1, volume) * 0.65)
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12)
  }

  stop(): void {
    try {
      this.lfo?.stop()
      this.lfo?.disconnect()
    } catch {
      // ignore
    }
    try {
      this.source?.stop()
      this.source?.disconnect()
    } catch {
      // ignore
    }
    try {
      this.masterGain?.disconnect()
    } catch {
      // ignore
    }
    this.lfo = null
    this.source = null
    this.masterGain = null
    this.currentId = 'off'
  }

  getActive(): SoundscapeId {
    return this.currentId
  }
}

export const sleepSoundscape = new SleepSoundscapePlayer()
