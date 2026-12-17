<script setup lang="ts">
import type { Column } from '@/model/comparison'
defineProps<{ column: Column }>()
</script>

<template>
  <div class="family">{{ column.family }}</div>
  <div v-for="transition in column.transitions" class="transition">
    <small>{{ transition.archs.join(', ') }}</small>
    <template v-for="(side, i) in [transition.before, transition.after]">
      <span v-if="i"> → </span>
      <router-link v-if="side?.name" :to="{ name: 'version', params: { name: side.name, tag: side.tag } }">
        {{ side.name === column.family ? '' : side.name + ':' }}{{ side.tag }}
      </router-link>
      <span v-else>{{ side?.tag ?? (i ? 'Removed' : 'Added') }}</span>
    </template>
  </div>
  <details v-if="column.warnings.length" :open="!!column.cells.size && !column.incomplete">
    <summary>⚠ {{ !column.cells.size ? 'Unavailable' : column.incomplete ? 'Partial coverage' : 'Review pins' }}</summary>
    <div v-for="warning in column.warnings">{{ warning }}</div>
  </details>
</template>

<style scoped>
.family { font-weight: 650; }
.transition { font-weight: 400; margin-top: 4px; }
small { display: block; color: #555; }
details { color: #884600; font-size: 12px; margin-top: 6px; max-height: 22vh; overflow: auto; }
details div { overflow-wrap: anywhere; font-weight: 400; margin-top: 4px; }
summary { cursor: pointer; font-weight: 600; }
</style>
