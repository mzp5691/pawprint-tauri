export const NOTE_ID_PATTERN = /^note-\d+(?:-[a-z0-9]+)?$/i

export function createNoteId(now = Date.now(), random = Math.random()) {
  const suffix = Math.floor(random * 1679616).toString(36).padStart(4, '0')
  return `note-${now}-${suffix}`
}

export function createNoteDraft(noteId, type = 'note') {
  if (!NOTE_ID_PATTERN.test(noteId)) throw new TypeError('Invalid note id')
  return {
    id: noteId,
    type: type === 'reminder' ? 'reminder' : 'note',
    title: '',
    content: '',
    reminderTime: null,
    opacity: 0.95,
    alwaysOnTop: false,
    completed: false
  }
}

export function normalizeNotes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value)
      .filter(([noteId, note]) => NOTE_ID_PATTERN.test(noteId) && note && typeof note === 'object')
      .map(([noteId, note]) => [noteId, {
        ...createNoteDraft(noteId, note.type),
        ...note,
        id: noteId
      }])
  )
}

export function isNoteEmpty(note) {
  if (note?.type === 'reminder' && note.reminderTime) return false
  return !note || (!String(note.title || '').trim() && !String(note.content || '').trim())
}

export function noteTimestamp(noteId) {
  const match = NOTE_ID_PATTERN.exec(noteId)
  return match ? Number(noteId.split('-')[1]) || 0 : 0
}

export function sortNoteEntries(notes, selectedType, sortOrder) {
  const direction = sortOrder === 'asc' ? 1 : -1
  const groupRank = note => note.completed ? 2 : note.alwaysOnTop ? 0 : 1

  return Object.entries(normalizeNotes(notes))
    .filter(([, note]) => (note.type || 'note') === selectedType)
    .sort((left, right) => {
      const groupDifference = groupRank(left[1]) - groupRank(right[1])
      if (groupDifference !== 0) return groupDifference
      return direction * (noteTimestamp(left[0]) - noteTimestamp(right[0]))
    })
}

export function defaultReminderLocalValue(now = new Date()) {
  const reminder = new Date(now)
  reminder.setDate(reminder.getDate() + 1)
  reminder.setHours(9, 0, 0, 0)
  const pad = value => String(value).padStart(2, '0')
  return `${reminder.getFullYear()}-${pad(reminder.getMonth() + 1)}-${pad(reminder.getDate())}T${pad(reminder.getHours())}:${pad(reminder.getMinutes())}`
}

export function localDateTimeToIso(value) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) throw new TypeError('请选择有效的提醒时间')
  return date.toISOString()
}

export function formatReminderDistance(value, now = Date.now()) {
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return '时间无效'
  const difference = timestamp - now
  if (difference <= 0) return '已过期'

  const minutes = Math.ceil(difference / 60000)
  if (minutes < 60) return `${minutes}分后提醒`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (hours < 24) return remainingMinutes
    ? `${hours}小时${remainingMinutes}分后提醒`
    : `${hours}小时后提醒`
  return `${Math.ceil(hours / 24)}天后提醒`
}
