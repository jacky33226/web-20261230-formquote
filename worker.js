import { measure, parse, sample } from './geometry.js'
self.onmessage = ({ data }) => {
  try {
    const v = data.file ? parse(data.file) : sample(data.sample)
    const stats = measure(v)
    self.postMessage({ v, stats }, [v.buffer])
  } catch (e) {
    self.postMessage({ error: ['large', 'broken'].includes(e.message) ? e.message : 'format' })
  }
}
