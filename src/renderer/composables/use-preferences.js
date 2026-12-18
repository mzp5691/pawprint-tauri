import { ref } from 'vue'
import { desktopApi } from '../services/desktop-api'
import { shouldSkipBoundsSave } from './use-auto-hide'

const DEFAULTS = Object.freeze({
  theme: 'light',
  accentColor: '#66bb6a',
  sortOrder: 'desc',
  mainWindowPinned: false,
  mainWindowOpacity: 1
})

const BOUNDS_DELAY_MS = 250

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme)
}

function applyAccentColor(color) {
  document.documentElement.style.setProperty('--accent', color)
  document.documentElement.style.setProperty('--accent-light', `${color}20`)
}

function applyOpacity(value) {
  const app = document.getElementById('app')
  if (app) app.style.opacity = String(value)
  document.documentElement.style.background = value < 1 ? 'transparent' : ''
  document.body.style.background = value < 1 ? 'transparent' : ''
}

export function usePreferences({ onError = console.error } = {}) {
  const theme = ref(DEFAULTS.theme)
  const accentColor = ref(DEFAULTS.accentColor)
  const sortOrder = ref(DEFAULTS.sortOrder)
  const isPinned = ref(DEFAULTS.mainWindowPinned)
  const mainOpacity = ref(DEFAULTS.mainWindowOpacity)

  let boundsTimer = null
  let boundsTracking = false
  let unlistenResize = null
  let unlistenMove = null

  function report(error, context) {
    onError(error, context)
    console.error(context, error)
  }

  async function load() {
    try {
      const settings = { ...DEFAULTS, ...await desktopApi.settings.get() }
      theme.value = settings.theme
      accentColor.value = settings.accentColor
      sortOrder.value = settings.sortOrder
      isPinned.value = settings.mainWindowPinned
      mainOpacity.value = settings.mainWindowOpacity
      applyTheme(theme.value)
      applyAccentColor(accentColor.value)
      await desktopApi.window.setAlwaysOnTop(isPinned.value)
      mainOpacity.value = await desktopApi.window.setOpacity(mainOpacity.value)
      applyOpacity(mainOpacity.value)
    } catch (error) {
      report(error, '无法读取偏好设置')
    }
  }

  async function setTheme(value) {
    const previous = theme.value
    theme.value = value
    applyTheme(value)
    try {
      await desktopApi.settings.set('theme', value)
    } catch (error) {
      theme.value = previous
      applyTheme(previous)
      report(error, '无法保存主题设置')
    }
  }

  async function setAccentColor(value) {
    const previous = accentColor.value
    accentColor.value = value
    applyAccentColor(value)
    try {
      await desktopApi.settings.set('accentColor', value)
    } catch (error) {
      accentColor.value = previous
      applyAccentColor(previous)
      report(error, '无法保存主题色')
    }
  }

  async function toggleSortOrder() {
    const previous = sortOrder.value
    sortOrder.value = previous === 'desc' ? 'asc' : 'desc'
    try {
      await desktopApi.settings.set('sortOrder', sortOrder.value)
    } catch (error) {
      sortOrder.value = previous
      report(error, '无法保存排序设置')
    }
  }

  async function togglePinned() {
    const previous = isPinned.value
    isPinned.value = !previous
    try {
      isPinned.value = await desktopApi.window.setAlwaysOnTop(isPinned.value)
    } catch (error) {
      isPinned.value = previous
      report(error, '无法切换窗口置顶')
    }
  }

  async function setMainOpacity() {
    try {
      mainOpacity.value = await desktopApi.window.setOpacity(mainOpacity.value)
      applyOpacity(mainOpacity.value)
    } catch (error) {
      report(error, '无法调整窗口透明度')
    }
  }

  async function applySavedBounds() {
    const bounds = await desktopApi.window.getBounds()
    if (!bounds || !desktopApi.isTauri) return

    const x = Number(bounds.x)
    const y = Number(bounds.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return

    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const { PhysicalPosition, PhysicalSize } = await import('@tauri-apps/api/dpi')
    const window = getCurrentWindow()
    const [scale, currentSize] = await Promise.all([window.scaleFactor(), window.innerSize()])

    const left = (window.screen?.availLeft || 0) * scale
    const top = (window.screen?.availTop || 0) * scale
    const right = left + (window.screen?.availWidth || window.screen?.width || 0) * scale
    const bottom = top + (window.screen?.availHeight || window.screen?.height || 0) * scale

    const visibleWidth = Math.min(x + currentSize.width, right) - Math.max(x, left)
    const visibleHeight = Math.min(y + currentSize.height, bottom) - Math.max(y, top)
    if (visibleWidth < 100 * scale || visibleHeight < 50 * scale) return

    await window.setPosition(new PhysicalPosition(Math.round(x), Math.round(y)))

    const savedWidth = Number(bounds.width)
    const savedHeight = Number(bounds.height)
    if (Number.isFinite(savedWidth) && Number.isFinite(savedHeight)) {
      const width = Math.min(Math.max(savedWidth, 280 * scale), right - left)
      const height = Math.min(Math.max(savedHeight, 320 * scale), bottom - top)
      await window.setSize(new PhysicalSize(Math.round(width), Math.round(height)))
    }
  }

  async function saveBounds() {
    clearTimeout(boundsTimer)
    boundsTimer = null
    if (!desktopApi.isTauri || shouldSkipBoundsSave()) return

    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const window = getCurrentWindow()
    const [position, size] = await Promise.all([window.outerPosition(), window.innerSize()])
    await desktopApi.window.saveBounds({
      x: Math.round(position.x),
      y: Math.round(position.y),
      width: Math.round(size.width),
      height: Math.round(size.height)
    })
  }

  function scheduleBoundsSave() {
    clearTimeout(boundsTimer)
    if (shouldSkipBoundsSave()) return
    boundsTimer = setTimeout(() => void saveBounds().catch(error => {
      report(error, '无法保存窗口位置')
    }), BOUNDS_DELAY_MS)
  }

  async function startWindowBoundsTracking() {
    if (boundsTracking || !desktopApi.isTauri) return
    boundsTracking = true
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const window = getCurrentWindow()
    await applySavedBounds()
    unlistenResize = await window.onResized(scheduleBoundsSave)
    unlistenMove = await window.onMoved(scheduleBoundsSave)
  }

  async function disposeWindowBoundsTracking() {
    boundsTracking = false
    clearTimeout(boundsTimer)
    boundsTimer = null
    if (unlistenResize) unlistenResize()
    if (unlistenMove) unlistenMove()
    unlistenResize = null
    unlistenMove = null
  }

  return {
    accentColor,
    isPinned,
    mainOpacity,
    sortOrder,
    theme,
    load,
    setAccentColor,
    setMainOpacity,
    setTheme,
    togglePinned,
    toggleSortOrder,
    startWindowBoundsTracking,
    disposeWindowBoundsTracking,
    minimize: () => desktopApi.window.minimize(),
    toggleMaximize: () => desktopApi.window.toggleMaximize(),
    closeWindow: () => desktopApi.window.close()
  }
}
