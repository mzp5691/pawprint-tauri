import { ref } from 'vue'
import { createNoteDraft } from '../domain/note.mjs'
import { desktopApi } from '../services/desktop-api'
import { shouldSkipBoundsSave } from './use-auto-hide'

const UPDATE_DELAY_MS = 450
const BOUNDS_DELAY_MS = 250

function applyNoteOpacity(value) {
  const app = document.getElementById('app')
  if (app) app.style.opacity = String(value)
  document.documentElement.style.background = value < 1 ? 'transparent' : ''
  document.body.style.background = value < 1 ? 'transparent' : ''
}

export function useNoteEditor(noteId) {
  const note = ref(createNoteDraft(noteId))
  const saved = ref(false)
  const errorMessage = ref('')
  const isLoading = ref(true)
  let debounceTimer = null
  let savedTimer = null
  let boundsTimer = null
  let dirty = false
  let saveInProgress = null
  let saveQueue = Promise.resolve()
  let boundsTracking = false
  let unlistenResize = null
  let unlistenMove = null

  async function load() {
    isLoading.value = true
    try {
      const notes = await desktopApi.notes.list()
      if (notes[noteId]) note.value = { ...note.value, ...notes[noteId], id: noteId }
      applyNoteOpacity(note.value.opacity)
      errorMessage.value = ''
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '无法读取便签'
      console.error('Unable to load note', error)
    } finally {
      isLoading.value = false
    }
  }

  async function save() {
    clearTimeout(debounceTimer)
    debounceTimer = null
    const snapshot = {
      title: note.value.title,
      content: note.value.content,
      opacity: note.value.opacity,
      alwaysOnTop: note.value.alwaysOnTop
    }
    dirty = false

    const operation = saveQueue
      .catch(() => undefined)
      .then(() => desktopApi.notes.update(noteId, snapshot))
    saveQueue = operation
    saveInProgress = operation
    try {
      const persisted = await operation
      if (!dirty) note.value = { ...note.value, ...persisted }
      applyNoteOpacity(note.value.opacity)
      saved.value = true
      errorMessage.value = ''
      clearTimeout(savedTimer)
      savedTimer = setTimeout(() => { saved.value = false }, 1500)
      return true
    } catch (error) {
      dirty = true
      errorMessage.value = error instanceof Error ? error.message : '保存失败'
      console.error('Unable to save note', error)
      return false
    } finally {
      if (saveInProgress === operation) saveInProgress = null
    }
  }

  function scheduleSave() {
    dirty = true
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => void save(), UPDATE_DELAY_MS)
  }

  async function toggleAlwaysOnTop() {
    note.value.alwaysOnTop = !note.value.alwaysOnTop
    dirty = true
    await save()
  }

  async function saveBounds() {
    clearTimeout(boundsTimer)
    boundsTimer = null
    if (!desktopApi.isTauri || shouldSkipBoundsSave()) return

    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const window = getCurrentWindow()
    const [position, size] = await Promise.all([window.outerPosition(), window.innerSize()])
    await desktopApi.notes.update(noteId, {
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
      console.error('Unable to save note bounds', error)
    }), BOUNDS_DELAY_MS)
  }

  async function startBoundsTracking() {
    if (boundsTracking || !desktopApi.isTauri) return
    boundsTracking = true
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const window = getCurrentWindow()
    unlistenResize = await window.onResized(scheduleBoundsSave)
    unlistenMove = await window.onMoved(scheduleBoundsSave)
  }

  async function dispose() {
    clearTimeout(debounceTimer)
    clearTimeout(savedTimer)
    if (dirty) void save()
    if (boundsTimer) await saveBounds().catch(() => undefined)
    if (unlistenResize) unlistenResize()
    if (unlistenMove) unlistenMove()
    unlistenResize = null
    unlistenMove = null
    boundsTracking = false
  }

  async function close() {
    if (dirty && !await save()) return false
    if (saveInProgress) await saveInProgress.catch(() => undefined)
    if (dirty) return false
    if (boundsTimer) await saveBounds().catch(() => undefined)
    await desktopApi.window.close()
    return true
  }

  return {
    errorMessage,
    isLoading,
    note,
    saved,
    close,
    dispose,
    load,
    save,
    scheduleSave,
    startBoundsTracking,
    toggleAlwaysOnTop
  }
}
