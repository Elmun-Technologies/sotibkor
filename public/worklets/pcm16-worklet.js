// AudioWorklet: mikrofon Float32 → 16-bit PCM (s16le), 100 ms bo'laklar.
// AudioContext 16 kHz bilan ochiladi, shuning uchun resampling brauzerda.
class Pcm16Worklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(1600);
    this.len = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    let sum = 0;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      sum += s * s;
      this.buf[this.len++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.len === this.buf.length) {
        this.port.postMessage({ pcm: this.buf.buffer, rms: Math.sqrt(sum / ch.length) }, [this.buf.buffer]);
        this.buf = new Int16Array(1600);
        this.len = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm16-worklet", Pcm16Worklet);
