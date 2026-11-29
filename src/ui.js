import { reactive } from 'vue'

export const ui = reactive({ toast: '' })
let timer = null

export function toast(text, ms = 2600) {
  ui.toast = text
  clearTimeout(timer)
  timer = setTimeout(() => (ui.toast = ''), ms)
}
