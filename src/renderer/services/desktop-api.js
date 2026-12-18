import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const fallbackState = {
  notes: {},
  settings: {
    theme: 'light',
    accentColor: '#66bb6a',
    sortOrder: 'desc',
    mainWindowPinned: false,
    mainWindowOpacity: 1
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function subscribe(event, callback) {
  let unlisten = () => undefined
  let disposed = false

  listen(event, callback)
    .then(listener => {
      if (disposed) listener()
      else unlisten = listener
    })
    .catch(error => console.error(`Unable to listen to ${event}`, error))

  return () => {
    disposed = true
    unlisten()
  }
}

const browserFallback = {
  notes: {
    list: async () => clone(fallbackState.notes),
    save: async (noteId, data) => {
      fallbackState.notes[noteId] = { id: noteId, ...data }
      return clone(fallbackState.notes[noteId])
    },
    update: async (noteId, patch) => {
      fallbackState.notes[noteId] = { id: noteId, ...fallbackState.notes[noteId], ...patch }
      return clone(fallbackState.notes[noteId])
    },
    delete: async noteId => delete fallbackState.notes[noteId],
    open: async noteId => noteId
  },
  settings: {
    get: async () => clone(fallbackState.settings),
    set: async (key, value) => {
      fallbackState.settings[key] = value
      return value
    }
  },
  window: {
    minimize: async () => undefined,
    toggleMaximize: async () => undefined,
    close: async () => undefined,
    setAlwaysOnTop: async flag => Boolean(flag),
    setOpacity: async opacity => opacity,
    getBounds: async () => null,
    saveBounds: async () => undefined
  },
  events: {
    onNotesChanged: () => () => undefined,
    onShortcutCreateNote: () => () => undefined
  }
}

const tauriApi = {
  notes: {
    list: () => invoke('notes_list'),
    save: (noteId, data) => invoke('notes_save', { noteId, data }),
    update: (noteId, patch) => invoke('notes_update', { noteId, patch }),
    delete: noteId => invoke('notes_delete', { noteId }),
    open: (noteId, options) => invoke('notes_open', { noteId, options })
  },
  settings: {
    get: () => invoke('settings_get'),
    set: (key, value) => invoke('settings_set', { key, value })
  },
  window: {
    minimize: () => invoke('window_minimize'),
    toggleMaximize: () => invoke('window_toggle_maximize'),
    close: () => invoke('window_close'),
    setAlwaysOnTop: flag => invoke('window_set_always_on_top', { flag }),
    setOpacity: opacity => invoke('window_set_opacity', { opacity }),
    getBounds: () => invoke('window_get_bounds'),
    saveBounds: bounds => invoke('window_save_bounds', bounds)
  },
  events: {
    onNotesChanged: callback => subscribe('notes:changed', callback),
    onShortcutCreateNote: callback => subscribe('shortcut:create-note', callback)
  }
}

function getApi() {
  return isTauri ? tauriApi : browserFallback
}

export const desktopApi = Object.freeze({
  get isElectron() {
    return isTauri
  },
  get isTauri() {
    return isTauri
  },
  notes: Object.freeze({
    list: () => getApi().notes.list(),
    save: (noteId, data) => getApi().notes.save(noteId, data),
    update: (noteId, patch) => getApi().notes.update(noteId, patch),
    delete: noteId => getApi().notes.delete(noteId),
    open: (noteId, options) => getApi().notes.open(noteId, options)
  }),
  settings: Object.freeze({
    get: () => getApi().settings.get(),
    set: (key, value) => getApi().settings.set(key, value)
  }),
  window: Object.freeze({
    minimize: () => getApi().window.minimize(),
    toggleMaximize: () => getApi().window.toggleMaximize(),
    close: () => getApi().window.close(),
    setAlwaysOnTop: flag => getApi().window.setAlwaysOnTop(flag),
    setOpacity: opacity => getApi().window.setOpacity(opacity),
    getBounds: () => getApi().window.getBounds(),
    saveBounds: bounds => getApi().window.saveBounds(bounds)
  }),
  events: Object.freeze({
    onNotesChanged: callback => getApi().events.onNotesChanged(callback),
    onShortcutCreateNote: callback => getApi().events.onShortcutCreateNote(callback)
  })
})
