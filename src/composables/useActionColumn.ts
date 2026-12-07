import { ref } from 'vue'

/** What the column beside the canvas shows: what can be done to the page, or the fonts to give the selection. */
export type ActionColumnView = 'actions' | 'font'

const shown = ref<ActionColumnView>('actions')

export function useActionColumn() {
  return {
    shown,
    show(view: ActionColumnView) {
      shown.value = view
    },
  }
}
