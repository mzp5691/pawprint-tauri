export const NOTE_TYPE_OPTIONS = Object.freeze([
  {
    label: '便签',
    value: 'note',
    icon: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z'
  },
  {
    label: '提醒',
    value: 'reminder',
    icon: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z'
  }
])

export const THEME_OPTIONS = Object.freeze([
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' }
])

export const ACCENT_COLOR_OPTIONS = Object.freeze([
  { label: '绿色', value: '#66bb6a' },
  { label: '蓝色', value: '#42a5f5' },
  { label: '紫色', value: '#ab47bc' },
  { label: '橙色', value: '#ffa726' },
  { label: '红色', value: '#ef5350' },
  { label: '粉色', value: '#ec407a' }
])
