import { desktopApi } from '../services/desktop-api'

const EDGE_THRESHOLD_LOGICAL = 14
const PEEK_LOGICAL = 12
const CHECK_DELAY_MS = 160
const RESTORE_BLOCK_MS = 800
const MOVE_SETTLE_MS = 180
const STARTUP_GRACE_MS = 1200

let suppressBoundsSave = false

export function shouldSkipBoundsSave() {
  return suppressBoundsSave
}

export function useAutoHide() {
  let windowApi = null
  let PhysicalPositionCtor = null
  let unlistenMoved = null
  let checkTimer = null
  let dockedEdge = null
  let restorePosition = null
  let restoreBlockedUntil = 0
  let armedUntil = 0
  let transitioning = false
  let started = false

  function getScreenBounds(scale) {
    const left = (window.screen?.availLeft || 0) * scale
    const top = (window.screen?.availTop || 0) * scale
    const width = (window.screen?.availWidth || window.screen?.width || 0) * scale
    const height = (window.screen?.availHeight || window.screen?.height || 0) * scale
    return { left, top, right: left + width, bottom: top + height }
  }

  async function moveTo(x, y) {
    transitioning = true
    suppressBoundsSave = true
    try {
      await windowApi.setPosition(new PhysicalPositionCtor(Math.round(x), Math.round(y)))
    } finally {
      setTimeout(() => {
        transitioning = false
        suppressBoundsSave = Boolean(dockedEdge)
      }, MOVE_SETTLE_MS)
    }
  }

  async function dock(edge, position, size, scale) {
    if (dockedEdge || transitioning) return

    restorePosition = { x: position.x, y: position.y }
    dockedEdge = edge
    const bounds = getScreenBounds(scale)
    const peek = PEEK_LOGICAL * scale

    let x = position.x
    let y = position.y
    if (edge === 'left') x = bounds.left - (size.width - peek)
    if (edge === 'right') x = bounds.right - peek
    if (edge === 'top') y = bounds.top - (size.height - peek)

    restoreBlockedUntil = Date.now() + RESTORE_BLOCK_MS
    await moveTo(x, y)
  }

  async function restore() {
    if (!dockedEdge || transitioning || !restorePosition) return

    const edge = dockedEdge
    const position = restorePosition
    dockedEdge = null
    restorePosition = null

    try {
      await moveTo(position.x, position.y)
    } catch (error) {
      dockedEdge = edge
      restorePosition = position
      suppressBoundsSave = true
      throw error
    }
  }

  async function checkEdge() {
    if (!windowApi || dockedEdge || transitioning || Date.now() < armedUntil) return

    const [position, size, scale] = await Promise.all([
      windowApi.outerPosition(),
      windowApi.innerSize(),
      windowApi.scaleFactor()
    ])
    const bounds = getScreenBounds(scale)
    const threshold = EDGE_THRESHOLD_LOGICAL * scale

    let edge = null
    if (position.x <= bounds.left + threshold) edge = 'left'
    else if (position.x + size.width >= bounds.right - threshold) edge = 'right'
    else if (position.y <= bounds.top + threshold) edge = 'top'

    if (edge) await dock(edge, position, size, scale)
  }

  function scheduleCheck() {
    clearTimeout(checkTimer)
    checkTimer = setTimeout(() => {
      void checkEdge().catch(error => {
        console.error('Unable to auto hide window', error)
      })
    }, CHECK_DELAY_MS)
  }

  function handlePointerMove() {
    if (!dockedEdge || transitioning || Date.now() < restoreBlockedUntil) return
    void restore().catch(error => {
      console.error('Unable to restore auto hidden window', error)
    })
  }

  async function startAutoHide() {
    if (started || !desktopApi.isTauri) return
    started = true
    armedUntil = Date.now() + STARTUP_GRACE_MS

    const windowModule = await import('@tauri-apps/api/window')
    const dpiModule = await import('@tauri-apps/api/dpi')
    windowApi = windowModule.getCurrentWindow()
    PhysicalPositionCtor = dpiModule.PhysicalPosition

    unlistenMoved = await windowApi.onMoved(scheduleCheck)
    document.addEventListener('mouseenter', handlePointerMove)
    document.addEventListener('mousemove', handlePointerMove)
  }

  function stopAutoHide() {
    clearTimeout(checkTimer)
    checkTimer = null
    document.removeEventListener('mouseenter', handlePointerMove)
    document.removeEventListener('mousemove', handlePointerMove)
    if (unlistenMoved) unlistenMoved()
    unlistenMoved = null
    windowApi = null
    PhysicalPositionCtor = null
    dockedEdge = null
    restorePosition = null
    armedUntil = 0
    transitioning = false
    suppressBoundsSave = false
    started = false
  }

  return { startAutoHide, stopAutoHide }
}
