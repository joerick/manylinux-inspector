<script setup lang="ts">
import type { Group } from '@/model/comparison'
defineProps<{ groups?: Group[], incomplete: boolean }>()
function display(value: Group['before']) {
  return value === undefined ? '—' : value ?? 'None'
}
</script>

<template>
  <span v-if="!groups && !incomplete" class="absent">—</span>
  <div v-for="group in groups">
    <small v-if="incomplete || groups!.length > 1">{{ group.archs.join(', ') }} </small>
    <template v-if="group.before === group.after">
      <span :class="{ absent: group.before === undefined }">{{ display(group.before) }}</span>
    </template>
    <template v-else>
      <span :class="group.before === undefined ? 'absent' : 'old'">{{ display(group.before) }}</span>
      →
      <span :class="group.after === undefined ? 'absent' : 'new'">{{ display(group.after) }}</span>
    </template>
  </div>
</template>

<style scoped>
small { display: block; font-weight: 600; color: #505055; }
div + div { margin-top: 5px; }
.old { color: #b12029; }
.new { color: #087337; }
.absent { color: #777; }
</style>
