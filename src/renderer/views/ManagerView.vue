<template>
  <div class="manager-container">
    <div class="titlebar" @dblclick="toggleMaximize">
      <div class="titlebar-drag" data-tauri-drag-region>
        <svg viewBox="0 0 24 24" width="14" height="14">
          <path d="M12 2C8.5 2 6 4.5 6 7c0 2 1 3.5 2.5 4.5-.5 1.5-1.5 3-1.5 5 0 2.5 2 4 5 4s5-1.5 5-4c0-2-1-3.5-1.5-5C17 10.5 18 9 18 7c0-2.5-2.5-5-6-5z" fill="#fff"/>
          <circle cx="10" cy="8" r="1.2" fill="#ffb74d"/>
          <circle cx="14" cy="8" r="1.2" fill="#ffb74d"/>
          <circle cx="12" cy="10.5" r="1.8" fill="#ffb74d"/>
        </svg>
        <span class="titlebar-text">爪印</span>
      </div>
      <div class="titlebar-controls" @dblclick.stop>
        <button class="ctrl-btn pin" :class="{ pinned: isPinned }" @click="togglePinned" :title="isPinned ? '取消置顶' : '置顶'">
          <svg viewBox="0 0 24 24" width="11" height="11">
            <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" :fill="isPinned ? '#f5a623' : '#666'"/>
          </svg>
        </button>
        <div class="dropdown-wrap">
          <button class="ctrl-btn" @click.stop="toggleMenu" title="设置">
            <svg viewBox="0 0 24 24" width="11" height="11"><path d="M7 10l5 5 5-5z" fill="#666"/></svg>
          </button>
          <div v-if="showMenu" class="dropdown-menu" @click.stop>
            <div class="menu-section">
              <div class="menu-label">主题</div>
              <div class="menu-options">
                <button
                  v-for="option in themes"
                  :key="option.value"
                  class="menu-opt"
                  :class="{ active: theme === option.value }"
                  @click="selectTheme(option.value)"
                >{{ option.label }}</button>
              </div>
            </div>
            <div class="menu-divider"></div>
            <div class="menu-section">
              <div class="menu-label">窗口透明度</div>
              <div class="opacity-menu">
                <svg viewBox="0 0 24 24" width="12" height="12">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="#999" stroke-width="1.5"/>
                  <path d="M12 2a10 10 0 0 1 0 20z" fill="#999"/>
                </svg>
                <input
                  v-model.number="mainOpacity"
                  type="range"
                  min="0.3"
                  max="1"
                  step="0.1"
                  class="opacity-slider-menu"
                  @input="setMainOpacity"
                />
                <span class="opacity-val">{{ Math.round(mainOpacity * 100) }}%</span>
              </div>
            </div>
            <div class="menu-divider"></div>
            <div class="menu-section">
              <div class="menu-label">主题色</div>
              <div class="color-options">
                <button
                  v-for="color in colors"
                  :key="color.value"
                  class="color-btn"
                  :class="{ active: accentColor === color.value }"
                  :style="{ background: color.value }"
                  :title="color.label"
                  @click="selectAccentColor(color.value)"
                ></button>
              </div>
            </div>
          </div>
        </div>
        <button class="ctrl-btn minimize" title="最小化" @click="minimize">
          <svg viewBox="0 0 24 24" width="11" height="11"><path d="M6 12h12" stroke="#666" stroke-width="2" fill="none"/></svg>
        </button>
        <button class="ctrl-btn maximize" title="最大化" @click="toggleMaximize">
          <svg viewBox="0 0 24 24" width="11" height="11"><rect x="5" y="5" width="14" height="14" rx="1" stroke="#666" stroke-width="2" fill="none"/></svg>
        </button>
        <button class="ctrl-btn close" title="关闭" @click="closeWindow">
          <svg viewBox="0 0 24 24" width="11" height="11"><path d="M6 6l12 12M18 6L6 18" stroke="#666" stroke-width="2" fill="none"/></svg>
        </button>
      </div>
    </div>

    <div class="toolbar">
      <div class="type-tabs">
        <button
          v-for="option in noteTypes"
          :key="option.value"
          class="type-tab"
          :class="{ active: selectedType === option.value }"
          :title="option.label"
          @click="selectedType = option.value"
        >
          <svg viewBox="0 0 24 24" width="14" height="14"><path :d="option.icon" fill="currentColor"/></svg>
        </button>
      </div>
      <button class="create-btn" @click="createNote">
        <svg viewBox="0 0 24 24" width="14" height="14">
          <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill="#fff"/>
        </svg>
        新建{{ selectedTypeLabel }}
      </button>
      <button class="sort-btn" :title="sortOrder === 'desc' ? '倒序' : '正序'" @click="toggleSortOrder">
        <svg v-if="sortOrder === 'desc'" viewBox="0 0 24 24" width="14" height="14">
          <path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z" fill="#fff"/>
        </svg>
        <svg v-else viewBox="0 0 24 24" width="14" height="14">
          <path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z" fill="#fff" transform="rotate(180 12 12)"/>
        </svg>
      </button>
    </div>

    <div v-if="hasVisibleNotes" class="note-list">
      <div
        v-for="[id, note] in visibleEntries"
        :key="id"
        class="note-card"
        :class="{ pinned: note.alwaysOnTop, completed: note.completed }"
        :data-note-id="id"
      >
        <div class="card-header">
          <div v-if="note.type !== 'reminder'" class="card-check" @click="toggleComplete(id, note)">
            <svg v-if="note.completed" viewBox="0 0 24 24" width="14" height="14">
              <rect x="2" y="2" width="20" height="20" rx="4" fill="var(--accent, #66bb6a)"/>
              <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="#fff"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="14" height="14">
              <rect x="2" y="2" width="20" height="20" rx="4" fill="none" stroke="#ccc" stroke-width="2"/>
            </svg>
          </div>
          <textarea
            :value="note.content"
            class="card-content-input"
            placeholder="输入内容..."
            rows="1"
            @input="handleContentInput(id, $event)"
            @blur="handleNoteBlur(id)"
          ></textarea>
          <div class="card-actions">
            <button class="action-btn pin" :class="{ pinned: note.alwaysOnTop }" title="置顶" @click="toggleNotePin(id, note)">
              <svg viewBox="0 0 24 24" width="14" height="14">
                <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" :fill="note.alwaysOnTop ? '#f5a623' : '#999'"/>
              </svg>
            </button>
            <button class="action-btn delete" title="删除" @click="confirmDelete(id, note)">
              <svg viewBox="0 0 24 24" width="14" height="14">
                <path d="M6 19c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
              </svg>
            </button>
          </div>
        </div>
        <div v-if="note.reminderTime && note.type === 'reminder'" class="card-reminder-time">
          <svg viewBox="0 0 24 24" width="10" height="10"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" fill="#ff9800"/></svg>
          {{ formatReminderTime(note.reminderTime) }}
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <div class="empty-text">还没有{{ selectedTypeLabel }}</div>
      <div class="empty-hint">点击上方按钮或按 Ctrl+N 创建</div>
    </div>

    <div class="footer">
      <span class="note-count">{{ noteCount }} 条{{ selectedTypeLabel }}</span>
      <span v-if="errorMessage" class="error-message" :title="errorMessage">操作失败</span>
      <span v-else class="shortcut-tip">Ctrl+N 新建 | Ctrl+Shift+S 显示</span>
    </div>

    <div v-if="reminderDraft.open" class="modal-overlay" @click="closeReminder">
      <div class="reminder-modal" @click.stop>
        <div class="modal-title">设定提醒时间</div>
        <div class="modal-body">
          <label class="modal-label" for="reminder-time">提醒时间</label>
          <input id="reminder-time" v-model="reminderDraft.time" type="datetime-local" class="modal-input" />
          <label class="modal-label" for="reminder-content">提醒内容</label>
          <input id="reminder-content" v-model="reminderDraft.content" type="text" class="modal-input" placeholder="输入提醒内容..." />
        </div>
        <div class="modal-actions">
          <button class="modal-btn cancel" :disabled="reminderDraft.saving" @click="closeReminder">取消</button>
          <button class="modal-btn confirm" :disabled="!reminderDraft.time || reminderDraft.saving" @click="confirmReminder">确定</button>
        </div>
      </div>
    </div>

    <div v-if="deleteDraft.open" class="modal-overlay delete-overlay" @click.self="cancelDelete">
      <div class="confirm-modal" @click.stop>
        <div class="confirm-title">删除{{ deleteDraft.label }}？</div>
        <div class="confirm-message">确定要删除这个{{ deleteDraft.label }}吗？此操作无法撤销。</div>
        <div class="modal-actions confirm-actions">
          <button class="modal-btn cancel" @click="cancelDelete">取消</button>
          <button class="modal-btn danger" @click="removeConfirmed">删除</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ACCENT_COLOR_OPTIONS, NOTE_TYPE_OPTIONS, THEME_OPTIONS } from '../config/ui-options'
import { useNoteManager } from '../composables/use-note-manager'
import { usePreferences } from '../composables/use-preferences'

const showMenu = ref(false)
const deleteDraft = reactive({ open: false, noteId: null, label: '便签' })
const preferencesError = ref('')
const preferences = usePreferences({
  onError: (_error, context) => { preferencesError.value = context }
})
const manager = useNoteManager({ sortOrder: preferences.sortOrder })

const {
  accentColor,
  isPinned,
  mainOpacity,
  sortOrder,
  theme,
  closeWindow,
  minimize,
  setMainOpacity,
  toggleMaximize,
  togglePinned,
  toggleSortOrder,
  startWindowBoundsTracking,
  disposeWindowBoundsTracking
} = preferences

const {
  errorMessage: noteError,
  hasVisibleNotes,
  noteCount,
  reminderDraft,
  selectedType,
  visibleEntries,
  closeReminder,
  confirmReminder,
  deleteNote,
  discardDraft,
  formatReminderTime,
  isDraft,
  isEmpty,
  patchNote,
  refresh,
  start,
  stop,
  updateField
} = manager

const noteTypes = NOTE_TYPE_OPTIONS
const themes = THEME_OPTIONS
const colors = ACCENT_COLOR_OPTIONS
const errorMessage = computed(() => noteError.value || preferencesError.value)
const selectedTypeLabel = computed(() => noteTypes.find(option => option.value === selectedType.value)?.label || '便签')

function resizeTextarea(textarea) {
  textarea.style.height = 'auto'
  textarea.style.height = `${textarea.scrollHeight}px`
}

function resizeAllTextareas() {
  document.querySelectorAll('.card-content-input').forEach(resizeTextarea)
}

function createNote() {
  const noteId = manager.createDraft()
  if (selectedType.value === 'note') {
    nextTick(() => document.querySelector(`[data-note-id="${noteId}"] .card-content-input`)?.focus())
  }
}

function handleContentInput(noteId, event) {
  resizeTextarea(event.target)
  updateField(noteId, 'content', event.target.value)
}

function handleNoteBlur(noteId) {
  if (!isDraft(noteId) || !isEmpty(manager.notes.value[noteId])) return
  setTimeout(() => {
    const card = document.querySelector(`[data-note-id="${noteId}"]`)
    if (card && !card.contains(document.activeElement)) discardDraft(noteId)
  }, 200)
}

function confirmDelete(noteId, note) {
  deleteDraft.noteId = noteId
  deleteDraft.label = note.type === 'reminder' ? '提醒' : '便签'
  deleteDraft.open = true
}

function cancelDelete() {
  deleteDraft.open = false
  deleteDraft.noteId = null
}

async function removeConfirmed() {
  const noteId = deleteDraft.noteId
  cancelDelete()
  if (noteId) await deleteNote(noteId)
}

function toggleNotePin(noteId, note) {
  void patchNote(noteId, { alwaysOnTop: !note.alwaysOnTop })
}

function toggleComplete(noteId, note) {
  void patchNote(noteId, { completed: !note.completed })
}

async function selectTheme(value) {
  await preferences.setTheme(value)
  showMenu.value = false
}

async function selectAccentColor(value) {
  await preferences.setAccentColor(value)
  showMenu.value = false
}

function toggleMenu() {
  showMenu.value = !showMenu.value
}

function closeMenu(event) {
  if (event?.type === 'click' && event.target.closest?.('.dropdown-wrap')) return
  showMenu.value = false
}

function handleKeydown(event) {
  if (event.key !== 'Escape') return
  if (deleteDraft.open) cancelDelete()
  else if (reminderDraft.open) closeReminder()
  else closeMenu()
}

async function refreshOnFocus() {
  await refresh()
  await nextTick()
  resizeAllTextareas()
}

watch(visibleEntries, () => nextTick(resizeAllTextareas), { deep: true })

onMounted(async () => {
  document.addEventListener('click', closeMenu)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('blur', closeMenu)
  window.addEventListener('focus', refreshOnFocus)
  await Promise.all([preferences.load(), start()])
  await startWindowBoundsTracking()
  await nextTick()
  resizeAllTextareas()
})

onUnmounted(() => {
  document.removeEventListener('click', closeMenu)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('blur', closeMenu)
  window.removeEventListener('focus', refreshOnFocus)
  void disposeWindowBoundsTracking()
  stop()
})
</script>

<style scoped src="../styles/manager.css"></style>
