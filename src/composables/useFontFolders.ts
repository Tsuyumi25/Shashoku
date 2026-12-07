import { computed, ref } from 'vue'
import { useToast } from 'vue-toastification'
import { catalog, loadFontCatalog } from '@/lib/fontCatalog'
import { familiesBySource } from '@/lib/fontSources'
import { usePreferencesStore } from '@/stores/preferencesStore'

/** Module-level so the sidebar's rows and the list's folder card show the same scan. */
const scanning = ref(false)

/** The folders the font library reads beyond the platform's own, and what each of them brought in. */
export function useFontFolders() {
  const preferences = usePreferencesStore()
  const toast = useToast()

  const bySource = computed(() => familiesBySource(catalog.value, preferences.prefs.fontFolders))

  async function rescan(fresh = false) {
    scanning.value = true
    try {
      await loadFontCatalog(preferences.prefs.fontFolders, fresh)
    } catch (err) {
      toast.error(`字體枚舉失敗：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      scanning.value = false
    }
  }

  async function add(): Promise<string | null> {
    const chosen = await window.api.pickFontFolder()
    if (chosen === null || !preferences.addFontFolder(chosen)) return null
    await rescan()
    return chosen
  }

  async function remove(path: string) {
    preferences.removeFontFolder(path)
    await rescan()
  }

  async function reveal(path: string) {
    const reason = await window.api.openProjectFolder(path)
    if (reason) toast.error(`開不了資料夾：${reason}`)
  }

  return { scanning, bySource, rescan, add, remove, reveal }
}
