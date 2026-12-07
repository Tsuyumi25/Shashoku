import { ref } from 'vue'

/**
 * What the left column shows: the chapter's text, or the materials to give it.
 * Which of them is open is asked for from the canvas as often as from the
 * column itself, so the answer lives here rather than in either.
 */
export type ColumnView = 'text' | 'materials'

const shown = ref<ColumnView>('text')

export function useLeftColumn() {
  return {
    shown,
    show(view: ColumnView) {
      shown.value = view
    },
  }
}
