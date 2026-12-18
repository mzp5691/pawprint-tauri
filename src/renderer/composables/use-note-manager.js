import { computed, reactive, ref } from 'vue'
import {
  createNoteDraft,
  createNoteId,
  defaultReminderLocalValue,
  formatReminderDistance,
  isNoteEmpty,
  localDateTimeToIso,
  normalizeNotes,
  sortNoteEntries
} from '../domain/note.mjs'
import { desktopApi } from '../services/desktop-api'

const UPDATE_DELAY_MS = 450

export function useNoteManager({ sortOrder }) {
  const notes = ref({})
  const selectedType = ref('note')
  const draftNoteId = ref(null)
  const errorMessage = ref('')
  const currentTime = ref(Date.now())
  const reminderDraft = reactive({
    open: false,
    noteId: null,
    time: '',
    content: '',
    saving: false
  })

  const updateTimers = new Map()
  const pendingSaves = new Map()
  const unsubscribers = []
  let clockTimer = null

  const visibleEntries = computed(() => sortNoteEntries(notes.value, selectedType.value, sortOrder.value))
  const hasVisibleNotes = computed(() => visibleEntries.value.length > 0)
  const noteCount = computed(() => visibleEntries.value.length)

  function setError(error, fallbackMessage) {
    errorMessage.value = error instanceof Error && error.message ? error.message : fallbackMessage
    console.error(fallbackMessage, error)
  }

  function clearError() {
    errorMessage.value = ''
  }

  function setLocalNote(noteId, note) {
    notes.value = { ...notes.value, [noteId]: note }
  }

  function removeLocalNote(noteId) {
    const nextNotes = { ...notes.value }
    delete nextNotes[noteId]
    notes.value = nextNotes
  }

  function dirtyNoteIds() {
    return new Set([...updateTimers.keys()].map(key => key.split(':')[0]))
  }

  function mergeSavedWithDirtyFields(noteId, savedNote) {
    const localNote = notes.value[noteId]
    if (!localNote) return savedNote
    const dirtyFields = [...updateTimers.keys()]
      .filter(key => key.startsWith(`${noteId}:`))
      .map(key => key.slice(noteId.length + 1))
    return Object.fromEntries(
      Object.entries({ ...savedNote, ...Object.fromEntries(dirtyFields.map(field => [field, localNote[field]])) })
    )
  }

  async function refresh() {
    try {
      const remoteNotes = normalizeNotes(await desktopApi.notes.list())
      const preservedIds = dirtyNoteIds()
      if (draftNoteId.value) preservedIds.add(draftNoteId.value)
      for (const noteId of preservedIds) {
        if (notes.value[noteId]) remoteNotes[noteId] = notes.value[noteId]
      }
      notes.value = remoteNotes
      clearError()
    } catch (error) {
      setError(error, '无法读取便签')
    }
  }

  function discardEmptyDraft() {
    if (draftNoteId.value && isNoteEmpty(notes.value[draftNoteId.value])) {
      removeLocalNote(draftNoteId.value)
      draftNoteId.value = null
    }
  }

  function createDraft() {
    discardEmptyDraft()
    const noteId = createNoteId()
    if (selectedType.value === 'reminder') {
      reminderDraft.open = true
      reminderDraft.noteId = noteId
      reminderDraft.time = defaultReminderLocalValue()
      reminderDraft.content = ''
      return noteId
    }

    setLocalNote(noteId, createNoteDraft(noteId, 'note'))
    draftNoteId.value = noteId
    return noteId
  }

  async function persistDraft(noteId) {
    const draft = notes.value[noteId]
    if (!draft || draftNoteId.value !== noteId) return draft
    draftNoteId.value = null

    const operation = desktopApi.notes.save(noteId, draft)
    pendingSaves.set(noteId, operation)
    try {
      const saved = await operation
      setLocalNote(noteId, saved)
      clearError()
      return saved
    } catch (error) {
      draftNoteId.value = noteId
      setError(error, '无法保存新便签')
      throw error
    } finally {
      pendingSaves.delete(noteId)
    }
  }

  function discardDraft(noteId) {
    if (draftNoteId.value !== noteId) return
    removeLocalNote(noteId)
    draftNoteId.value = null
  }

  async function confirmReminder() {
    if (!reminderDraft.noteId || reminderDraft.saving) return null
    reminderDraft.saving = true
    try {
      const reminderTime = localDateTimeToIso(reminderDraft.time)
      if (new Date(reminderTime).getTime() <= Date.now()) {
        throw new TypeError('提醒时间必须晚于当前时间')
      }
      const note = {
        ...createNoteDraft(reminderDraft.noteId, 'reminder'),
        content: reminderDraft.content.trim(),
        reminderTime
      }
      const saved = await desktopApi.notes.save(note.id, note)
      setLocalNote(note.id, saved)
      resetReminder()
      clearError()
      return saved.id
    } catch (error) {
      setError(error, '无法创建提醒')
      return null
    } finally {
      reminderDraft.saving = false
    }
  }

  function closeReminder() {
    if (reminderDraft.saving) return
    resetReminder()
  }

  function resetReminder() {
    reminderDraft.open = false
    reminderDraft.noteId = null
    reminderDraft.time = ''
    reminderDraft.content = ''
  }

  async function updateRemote(noteId, patch, previousNote, { rollbackOnFailure = true } = {}) {
    try {
      const pendingSave = pendingSaves.get(noteId)
      if (pendingSave) await pendingSave
      const saved = await desktopApi.notes.update(noteId, patch)
      setLocalNote(noteId, mergeSavedWithDirtyFields(noteId, saved))
      clearError()
      return saved
    } catch (error) {
      if (rollbackOnFailure && previousNote) setLocalNote(noteId, previousNote)
      setError(error, '无法更新便签')
      return null
    }
  }

  function scheduleFieldUpdate(noteId, field, value, previousNote) {
    const key = `${noteId}:${field}`
    const currentTimer = updateTimers.get(key)
    if (currentTimer) clearTimeout(currentTimer)
    updateTimers.set(key, setTimeout(async () => {
      updateTimers.delete(key)
      await updateRemote(noteId, { [field]: value }, previousNote, { rollbackOnFailure: false })
    }, UPDATE_DELAY_MS))
  }

  function updateField(noteId, field, value) {
    const current = notes.value[noteId]
    if (!current || !['title', 'content'].includes(field)) return
    const previousNote = { ...current }
    setLocalNote(noteId, { ...current, [field]: value })

    if (draftNoteId.value === noteId) {
      if (String(value).trim()) void persistDraft(noteId).catch(() => undefined)
      return
    }
    scheduleFieldUpdate(noteId, field, value, previousNote)
  }

  async function patchNote(noteId, patch) {
    const current = notes.value[noteId]
    if (!current) return null
    const next = { ...current, ...patch }
    setLocalNote(noteId, next)
    if (draftNoteId.value === noteId) return next
    return updateRemote(noteId, patch, current)
  }

  async function deleteNote(noteId) {
    const previous = notes.value[noteId]
    if (!previous) return
    removeLocalNote(noteId)
    try {
      await desktopApi.notes.delete(noteId)
      clearError()
    } catch (error) {
      setLocalNote(noteId, previous)
      setError(error, '无法删除便签')
    }
  }

  function start() {
    unsubscribers.push(desktopApi.events.onNotesChanged(() => void refresh()))
    unsubscribers.push(desktopApi.events.onShortcutCreateNote(() => createDraft()))
    clockTimer = setInterval(() => { currentTime.value = Date.now() }, 30000)
    return refresh()
  }

  function stop() {
    unsubscribers.splice(0).forEach(unsubscribe => unsubscribe())
    for (const timer of updateTimers.values()) clearTimeout(timer)
    updateTimers.clear()
    if (clockTimer) clearInterval(clockTimer)
    clockTimer = null
  }

  return {
    draftNoteId,
    errorMessage,
    hasVisibleNotes,
    noteCount,
    notes,
    reminderDraft,
    selectedType,
    visibleEntries,
    closeReminder,
    confirmReminder,
    createDraft,
    deleteNote,
    discardDraft,
    formatReminderTime: value => formatReminderDistance(value, currentTime.value),
    isDraft: noteId => draftNoteId.value === noteId,
    isEmpty: isNoteEmpty,
    patchNote,
    persistDraft,
    refresh,
    start,
    stop,
    updateField
  }
}
