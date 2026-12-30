import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Color,
  Mesh,
  MeshStandardMaterial,
  GridHelper,
  HemisphereLight,
  DirectionalLight,
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
  PlaneGeometry,
  CanvasTexture,
  MeshBasicMaterial,
  Vector3,
  Matrix4,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// A depth-buffered software renderer keeps the viewer usable without WebGL2.
function software(canvas, camera) {
  const ctx = canvas.getContext('2d')
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    light = new Vector3(-0.4, 0.6, 0.7).normalize()
  function render(geometry, hex, wire, base) {
    const w = canvas.width,
      h = canvas.height
    ctx.clearRect(0, 0, w, h)
    if (!geometry) return
    const pixels = ctx.createImageData(w, h),
      z = new Float32Array(w * h).fill(Infinity),
      v = geometry.attributes.position
    const M = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const rgb = [1, 3, 5].map((j) => parseInt(hex.slice(j, j + 2), 16))
    const project = (p, k) => {
      p.fromBufferAttribute(v, k).applyMatrix4(M)
      p.x = ((p.x + 1) * w) / 2
      p.y = ((1 - p.y) * h) / 2
    }
    for (let k = 0; k < v.count; k += 3) {
      project(a, k)
      project(b, k + 1)
      project(c, k + 2)
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        maxX = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        maxY = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
      const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
      if (Math.abs(den) < 1e-9) continue
      const normal = new Vector3()
        .fromBufferAttribute(geometry.attributes.normal, k)
        .transformDirection(camera.matrixWorldInverse)
      if (normal.z < 0) normal.negate()
      const shade = 0.45 + 0.62 * Math.max(0, normal.dot(light))
      for (let y = minY; y <= maxY; y++)
        for (let x = minX; x <= maxX; x++) {
          const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / den
          const s = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / den
          const t = 1 - u - s
          if (u < 0 || s < 0 || t < 0) continue
          const depth = u * a.z + s * b.z + t * c.z,
            idx = x + y * w
          if (z[idx] <= depth) continue
          z[idx] = depth
          for (let j = 0; j < 3; j++)
            pixels.data[idx * 4 + j] = rgb[j] * (wire && Math.min(u, s, t) < 0.07 ? 0.22 : shade)
          pixels.data[idx * 4 + 3] = 255
        }
    }
    ctx.putImageData(pixels, 0, 0)
  }
  return render
}
export function viewer(canvas) {
  const scene = new Scene(),
    camera = new PerspectiveCamera(34, 1, 0.01, 100)
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })
  const renderer = gl ? new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true }) : null
  const fallback = gl ? null : software(canvas, camera)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minDistance = 1.05
  controls.maxDistance = 7
  controls.autoRotateSpeed = 1.6
  controls.minPolarAngle = 0.03
  const key = new DirectionalLight(0xfffcf7, 3.05)
  key.position.set(-3, 5, 3)
  const rim = new DirectionalLight(0xe1ecff, 2.1)
  rim.position.set(3, 3, -4)
  scene.add(new HemisphereLight(0xffffff, 0x98a9c7, 1.35), key, rim)
  const grid = new GridHelper(4.3, 32, 0xa1aec5, 0xb9c6dc)
  grid.material.transparent = true
  grid.material.opacity = 0.46
  const tex = document.createElement('canvas')
  tex.width = tex.height = 128
  const ctx = tex.getContext('2d'),
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 63)
  gradient.addColorStop(0, 'rgba(21,36,72,.36)')
  gradient.addColorStop(0.45, 'rgba(38,58,91,.18)')
  gradient.addColorStop(1, 'rgba(40,54,85,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const shadow = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: new CanvasTexture(tex), transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.54, metalness: 0.05 })
  let mesh,
    hex = '#335ee9',
    pending = false,
    rotation = false,
    root = 0,
    radius = 1,
    fit = 1
  function axes() {
    const svg = canvas.parentElement?.querySelector('.axis svg')
    if (!svg) return
    const paths = svg.querySelectorAll('path'),
      labels = svg.querySelectorAll('text')
    ;[
      [0, 1, 0],
      [0, 0, -1],
      [1, 0, 0],
    ].forEach((axis, j) => {
      const dir = new Vector3(...axis).transformDirection(camera.matrixWorldInverse)
      paths[j].setAttribute('d', 'M36 33 l' + 22 * dir.x + ' ' + -22 * dir.y)
      labels[j].setAttribute('x', 33 + 29 * dir.x)
      labels[j].setAttribute('y', 37 - 28 * dir.y)
    })
    svg.querySelector('circle').setAttribute('cy', 33)
  }
  const draw = () => {
    pending = false
    camera.updateMatrixWorld()
    axes()
    if (mesh) {
      grid.visible = shadow.visible = camera.position.y > root
    }
    if (renderer) renderer.render(scene, camera)
    else fallback(mesh?.geometry, hex, mat.wireframe, root)
  }
  function schedule() {
    if (!pending) {
      pending = true
      requestAnimationFrame(draw)
    }
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const next = Math.max(1, 0.94 / camera.aspect)
    camera.position.multiplyScalar(next / fit)
    fit = next
    if (renderer) {
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      renderer.setSize(w, h, false)
    } else {
      canvas.width = w
      canvas.height = h
    }
    schedule()
  }
  function reset() {
    controls.target.set(0, 0, 0)
    const r = radius * fit
    camera.position.set(1.28, 0.92, 1.98).normalize().multiplyScalar(r)
    controls.update()
    schedule()
  }
  function animate() {
    if (!rotation) return
    controls.update()
    requestAnimationFrame(animate)
  }
  function spin(on) {
    if (rotation === on) return
    rotation = on
    controls.autoRotate = on
    if (on) requestAnimationFrame(animate)
  }
  function change(action) {
    if (action === 'original') reset()
    if (action === 'auto') spin(!rotation)
    if (action === 'rotateL' || action === 'rotateR')
      camera.position.applyAxisAngle(new Vector3(0, 1, 0), action === 'rotateL' ? -0.3 : 0.3)
    if (action === 'zoomIn' || action === 'zoomOut')
      camera.position.multiplyScalar(action === 'zoomIn' ? 0.83 : 1.2)
    if (action === 'wire') mat.wireframe = !mat.wireframe
    controls.update()
    schedule()
  }
  controls.addEventListener('change', schedule)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function load(v, stats) {
    spin(false)
    if (mesh) {
      scene.remove(mesh, shadow, grid)
      mesh.geometry.dispose()
      mesh = null
    }
    mat.wireframe = false
    if (!v) {
      schedule()
      return
    }
    const g = new BufferGeometry()
    const max = Math.max(...stats.size)
    g.setAttribute('position', new Float32BufferAttribute(v, 3))
    g.scale(1 / max, 1 / max, 1 / max)
    g.rotateX(-Math.PI / 2)
    g.computeVertexNormals()
    mesh = new Mesh(g, mat)
    root = -stats.size[2] / max / 2
    grid.position.y = root - 0.005
    shadow.position.y = root - 0.001
    const width = Math.max(stats.size[0], stats.size[1]) / max
    shadow.scale.setScalar(width * 1.5)
    radius = Math.min(...stats.size) / max > 0.8 ? 2.94 : stats.size[2] / max < 0.8 ? 2.4 : 2.42
    scene.add(mesh, grid, shadow)
    reset()
  }
  function dispose() {
    spin(false)
    observer.disconnect()
    controls.dispose()
    mesh?.geometry.dispose()
    mat.dispose()
    grid.dispose()
    shadow.material.map.dispose()
    shadow.geometry.dispose()
    shadow.material.dispose()
    renderer?.dispose()
    renderer?.forceContextLoss()
  }
  return {
    load,
    change,
    spin,
    dispose,
    software: !gl,
    color(c) {
      hex = c
      mat.color.set(c)
      schedule()
    },
    state() {
      return { wire: mat.wireframe, auto: rotation }
    },
  }
}
