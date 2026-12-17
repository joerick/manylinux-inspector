<script setup lang="ts">
import { VersionsIndex } from '@/model/VersionsIndex';
import { standards } from '@/model/standards';
import { useAsyncState } from '@vueuse/core';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import NotFound from './NotFound.vue';
import VersionCard from '@/components/VersionCard.vue';
import Header from '@/components/Header.vue';

const route = useRoute()
const standardName = computed(() => route.params.name as string)

const { state: index, error } = useAsyncState(VersionsIndex.get(), null)
const description = computed(() => standards.find(s => s.name === standardName.value)?.description)
const versions = computed(() => index.value?.allVersionRefs
  .filter(ref => ref.name === standardName.value)
  .sort((a, b) => b.tag.localeCompare(a.tag))
)

</script>

<template>
  <div v-if="error" role="alert">{{ error }}</div>
  <div v-else-if="!versions" role="status">Loading…</div>
  <NotFound v-else-if="!versions.length" />
  <div v-else class="standard">
    <Header page="standards" />

    <div class="spacer" style="height: 60px;"></div>

    <div class="margins">
      <h2>
        {{ standardName }}
      </h2>
      <p v-if="description">{{ description }}</p>
      <div class="spacer" style="height: 5px"></div>

      <div class="cards">
        <VersionCard v-for="version in versions"
                     :version="version"
                     :latest-info="index?.latestInfo(version)" />
      </div>
      <div class="spacer" style="height: 10px"></div>
      <RouterLink :to="{ name: 'grid', query: { q: standardName } }" >
        View in grid >
      </RouterLink>
    </div>

    <div class="spacer" style="height: 60px;"></div>
  </div>
</template>

<style lang="scss" scoped>
.cards {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
