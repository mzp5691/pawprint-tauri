<template>
  <div v-if="isNoteWindow" class="note-container">
    <NoteDetail :note-id="noteId" />
  </div>
  <ManagerView v-else />
</template>

<script setup>
import NoteDetail from './components/NoteDetail.vue'
import ManagerView from './views/ManagerView.vue'
import { NOTE_ID_PATTERN } from './domain/note.mjs'

const query = new URLSearchParams(window.location.search)
const pageType = query.get('type') || 'manager'
const noteId = query.get('id') || ''
const isNoteWindow = ['note', 'view'].includes(pageType) && NOTE_ID_PATTERN.test(noteId)
</script>

<style scoped>
.note-container {
  width: 100%;
  height: 100vh;
}
</style>
