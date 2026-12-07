<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex h-7 shrink-0 items-center border-b border-border pl-2 pr-1 text-xs select-none">
      <span class="font-medium text-foreground">外觀</span>
      <button
        type="button"
        class="ml-auto h-5 rounded border px-2 transition-colors"
        :class="
          effectsOpen
            ? 'border-primary text-foreground'
            : 'border-input text-muted-foreground hover:border-primary hover:text-foreground'
        "
        :aria-pressed="effectsOpen"
        title="光暈、網點這些特效，放在可以拖到任何地方的浮動面板裡"
        @click="toggleEffects"
      >
        特效
      </button>
    </div>
    <AppearancePanel class="min-h-0 flex-1" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useWindowSize } from '@vueuse/core'
import AppearancePanel from '@/components/AppearancePanel.vue'
import { firstEffectsPanelPlace } from '@/lib/effectsPanel'
import { usePreferencesStore } from '@/stores/preferencesStore'

/** What the selection looks like. The effects a label only sometimes wants float in a panel of their own, opened from the heading. */
const preferences = usePreferencesStore()
const { width: windowW } = useWindowSize()

const effectsOpen = computed(() => preferences.prefs.effectsPanel?.open === true)

function toggleEffects() {
  preferences.setEffectsPanelOpen(!effectsOpen.value, firstEffectsPanelPlace(windowW.value))
}
</script>
