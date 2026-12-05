<template>
  <div class="flex flex-col gap-1.5 border-t border-border pt-2">
    <div class="grid grid-cols-[auto_1fr] items-center gap-x-2">
      <span class="text-muted-foreground">色版</span>
      <select
        v-model="channel"
        class="h-6 w-full min-w-0 rounded border border-input bg-background px-1"
        title="用哪一個色版的亮度判斷：灰色是三個色版合起來的亮度"
      >
        <option v-for="c in BLEND_IF_CHANNELS" :key="c" :value="c">{{ CHANNEL_LABELS[c] }}</option>
      </select>
    </div>
    <div v-for="side in SIDES" :key="side" class="flex flex-col gap-0.5">
      <span class="text-muted-foreground" :title="SIDE_TITLES[side]">
        {{ SIDE_LABELS[side] }}{{ mixed[side] ? `（${MIXED_TEXT}）` : '' }}
      </span>
      <BlendRangeSlider
        :range="shown.bands[channel][side]"
        :title="`${SIDE_TITLES[side]}。按住 Alt 拖三角形可以拆成兩半，兩半之間會漸變`"
        @preview="(range) => editor.previewEffectsEach(targets, setRange(side, range))"
        @commit="(range) => editor.cmdEditEffectsEach(targets, setRange(side, range))"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlendIfChannel, BlendIfEffect, BlendRange, LayerEffect } from '@shared/effects/types'
import { BLEND_IF_CHANNELS } from '@shared/effects/types'
import { blendIfOf, copyBlendIf, copyRange, fullBlendIf, withBlendIf } from '@shared/effects/blendIf'
import type { AppearanceTarget } from '@/lib/appearance'
import { MIXED_TEXT } from '@/lib/appearanceText'
import { useEditorStore } from '@/stores/editorStore'
import BlendRangeSlider from './BlendRangeSlider.vue'

const props = defineProps<{ targets: readonly AppearanceTarget[] }>()

const editor = useEditorStore()

type Side = 'self' | 'under'
const SIDES: readonly Side[] = ['self', 'under']
const SIDE_LABELS: Record<Side, string> = { self: '此圖層', under: '下面的圖層' }
const SIDE_TITLES: Record<Side, string> = {
  self: '看這個圖層自己的亮度，範圍外的地方藏起來',
  under: '看它底下的畫面的亮度，範圍外的地方藏起來',
}
const CHANNEL_LABELS: Record<BlendIfChannel, string> = { gray: '灰色', red: '紅', green: '綠', blue: '藍' }

const channel = ref<BlendIfChannel>('gray')

const present = computed(() =>
  props.targets.map((t) => blendIfOf(t.entry.effects)).filter((b): b is BlendIfEffect => b !== null),
)

const shown = computed(() => present.value[0] ?? fullBlendIf())

const mixed = computed<Record<Side, boolean>>(() => {
  const differs = (side: Side) =>
    new Set(present.value.map((b) => JSON.stringify(b.bands[channel.value][side]))).size > 1
  return { self: differs('self'), under: differs('under') }
})

/** One slider written to every node that has a Blend If, the rest of each left as it was. */
function setRange(side: Side, range: BlendRange) {
  const at = channel.value
  return (effects: readonly LayerEffect[]): LayerEffect[] => {
    const blendIf = blendIfOf(effects)
    if (blendIf === null) return [...effects]
    const next = copyBlendIf(blendIf)
    next.bands[at][side] = copyRange(range)
    return withBlendIf(effects, next)
  }
}
</script>
