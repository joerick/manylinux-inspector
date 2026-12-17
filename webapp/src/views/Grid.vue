<script setup lang="ts">
import Version from '@/model/Version';
import { VersionsIndex, type VersionRef } from '@/model/VersionsIndex';
import { useAsyncState } from '@vueuse/core';
import { computed, reactive, ref, shallowReactive, toRaw, watch } from 'vue';
import Header from '@/components/Header.vue';
import FixedHorizontalStickyVertical from '@/components/FixedHorizontalStickyVertical.vue';
import { prNumber, prUrl } from '@/model/pullRequest'
import { useRoute, useRouter } from 'vue-router'
import { usePullRequest } from './usePullRequest'
import ComparisonHeader from '@/components/ComparisonHeader.vue'
import ComparisonCell from '@/components/ComparisonCell.vue'
import { compareStandardNames } from '@/model/standards';
import { sortFields } from '@/model/ImageReport';


const indexLoader = useAsyncState(
  VersionsIndex.get(),
  null,
)

const router = useRouter()
const route = useRoute()
const submittedPR = computed(() => {
  const value = route.query.cibwpr
  if (value === undefined) return undefined
  return typeof value === 'string' ? value : ''
})
const { comparison, loading, error: loadError, refresh } = usePullRequest(submittedPR)

const search = ref<HTMLInputElement>()
const prMode = ref(false)
const draft = ref('')
const inputError = ref('')
const changesOnly = ref(false)

watch(submittedPR, number => {
  prMode.value = number !== undefined
  draft.value = number ? prUrl(number) : ''
  inputError.value = ''
  changesOnly.value = prMode.value
}, { immediate: true })

const input = computed({
  get: () => prMode.value ? draft.value : String(route.query.q ?? ''),
  set(value: string) {
    inputError.value = ''
    if (prMode.value || prNumber(value)) {
      prMode.value = true
      draft.value = value
    } else {
      router.replace({ query: { q: value } })
    }
  }
})

function submit() {
  if (!prMode.value) return
  const id = prNumber(draft.value, true)
  if (!id) {
    inputError.value = 'Enter a pypa/cibuildwheel pull request URL or number.'
    return
  }
  draft.value = prUrl(id)
  if (id === submittedPR.value) refresh()
  else router.push({ query: { cibwpr: id } })
}

function pastePR(event: ClipboardEvent) {
  const value = event.clipboardData?.getData('text/plain')
  if (value && prNumber(value)) {
    event.preventDefault()
    input.value = value.trim()
  }
}

function switchMode(event: Event) {
  prMode.value = (event.target as HTMLSelectElement).value === 'pr'
  inputError.value = ''
  if (!prMode.value) router.push({ query: {} })
  search.value?.focus()
}

const versionRefs = computed(() => {
  const index = indexLoader.state.value
  if (prMode.value || !index) {
    return []
  }
  const refs = index.search(input.value || 'latest')
  refs.sort((a, b) => {
    const compareNameResult = compareStandardNames(a.name, b.name)
    if (compareNameResult !== 0) {
      return compareNameResult
    }
    return b.tag.localeCompare(a.tag)
  })
  return refs
})

interface VersionLoader {
  ref: VersionRef,
  version: Version|null,
  error?: string,
  abortController: AbortController,
}
const versionCache = reactive<{[filename: string]: VersionLoader|undefined}>({})

const versionLoaders = ref<VersionLoader[]>([])
const maxVisibleVersions = ref<number>(50)
const versionsWereTruncated = computed(() => versionRefs.value.length > maxVisibleVersions.value)

watch(input, () => { maxVisibleVersions.value = 50 })

watch([versionRefs, maxVisibleVersions], ([versionRefs, maxVisibleVersions]) => {
  const newVersions: VersionLoader[] = []
  for (const versionRef of versionRefs.slice(0, maxVisibleVersions)) {
    let versionCacheItem = versionCache[versionRef.filename]
    if (!versionCacheItem) {
      // Reports are immutable. Only track the loading result, not every entry in every log.
      versionCacheItem = shallowReactive({
        ref: versionRef,
        version: null,
        abortController: new AbortController(),
      })

      Version.getWithFilename(versionRef.filename, versionCacheItem.abortController.signal)
        .then(version => { versionCacheItem!.version = version })
        .catch(error => {
          if (error.name !== 'AbortError') {
            versionCacheItem!.error = String(error)
          }
        })
    }

    versionCache[versionRef.filename] = versionCacheItem
    newVersions.push(versionCacheItem)
  }
  versionLoaders.value = newVersions
})

watch(versionLoaders, (newState, oldState) => {
  newState = toRaw(newState)
  oldState = toRaw(oldState)
  for (const versionCacheItem of oldState) {
    if (!newState.includes(versionCacheItem)) {
      if (versionCacheItem.version == null) {
        versionCacheItem.abortController.abort()
        delete versionCache[versionCacheItem.ref.filename]
      }
    }
  }
})

const expandedFieldIds = reactive(new Set<string>())
const moreInfoFieldIds = reactive(new Set<string>())
const INITIALLY_HIDDEN_BEHIND_MORE_IDS = /^python\.\S*\.(?!build|pip|setuptools|wheel).*$/

const changedRows = computed(() => {
  const rows = new Set(comparison.value?.changed)
  for (const id of rows) {
    const parent = getParentId(id)
    if (parent) rows.add(parent)
  }
  return rows
})

watch(comparison, data => {
  expandedFieldIds.clear()
  moreInfoFieldIds.clear()
  if (!data) return
  for (const id of changedRows.value) {
    const parent = getParentId(id)
    if (!parent) continue
    expandedFieldIds.add(parent)
    if (INITIALLY_HIDDEN_BEHIND_MORE_IDS.test(id)) moreInfoFieldIds.add(parent)
  }
})

interface FieldDescriptor {
  id: string
  label: string
  hasParent: boolean
  hasChildren: boolean
  isExpanded: boolean
  isVisible: boolean
  hasMoreButton: boolean
  moreInfoVisible: boolean
  level: number
}
const fieldsById = computed(() => {
  const result = new Map<string, FieldDescriptor>()

  function addField(field: { id: string, label: string }) {
    if (comparison.value && changesOnly.value && !changedRows.value.has(field.id)) return
    if (result.has(field.id)) return
    result.set(field.id, {
      id: field.id,
      label: field.label,
      hasParent: false,
      hasChildren: false,
      isExpanded: expandedFieldIds.has(field.id),
      isVisible: true,
      hasMoreButton: false,
      moreInfoVisible: moreInfoFieldIds.has(field.id),
      level: 0,
    })
  }
  if (comparison.value) comparison.value.fields.forEach(addField)
  else for (const loader of versionLoaders.value) loader.version?.fields.forEach(addField)

  for (const fieldDescriptor of Array.from(result.values())) {
    let parent = result.get(getParentId(fieldDescriptor.id) ?? '')
    const initiallyHiddenBehindMore = !changesOnly.value && INITIALLY_HIDDEN_BEHIND_MORE_IDS.test(fieldDescriptor.id)
    if (!parent) continue

    fieldDescriptor.hasParent = true

    if (initiallyHiddenBehindMore) {
      if (!parent.hasMoreButton) {
        // hasMoreButton just ensures that we only add one 'more' button
        parent.hasMoreButton = true

        parent.moreInfoVisible = moreInfoFieldIds.has(parent.id)
        const moreInfoFieldId = `${parent.id}.~moreInfo`
        result.set(moreInfoFieldId, {
          id: moreInfoFieldId,
          label: parent.moreInfoVisible ? 'less' : 'more',
          hasParent: true,
          hasChildren: false,
          isExpanded: false,
          isVisible: parent.isExpanded,
          hasMoreButton: false,
          moreInfoVisible: false,
          level: parent.level + 1,
        })
      }
    }
    if (!parent.moreInfoVisible && initiallyHiddenBehindMore) {
      fieldDescriptor.isVisible = false
    }

    while (parent) {
      fieldDescriptor.level += 1

      parent.hasChildren = true
      if (!parent.isExpanded) {
        fieldDescriptor.isVisible = false
      }
      parent = result.get(getParentId(parent.id) ?? '')
    }
  }

  return result
})

const fields = computed(() => {
  return sortFields(Array.from(fieldsById.value.values()))
})

function getParentId(fieldId: string): string | null {
  const lastDotI = fieldId.lastIndexOf('.')
  if (lastDotI < 0) {
    return null
  }

  return fieldId.slice(0, lastDotI)
}

function getFieldValue(fieldId: string, version: Version) {
  return version.fields.find(f => f.id == fieldId)?.value
}

function rowClicked(event: MouseEvent, field: FieldDescriptor) {
  if (field.hasChildren) {
    event.preventDefault()
    event.stopPropagation()

    if (expandedFieldIds.has(field.id)) {
      expandedFieldIds.delete(field.id)
    } else {
      expandedFieldIds.add(field.id)
    }
  }

  if (field.id.endsWith('.~moreInfo')) {
    event.preventDefault()
    event.stopPropagation()

    const parentId = getParentId(field.id)!
    if (moreInfoFieldIds.has(parentId)) {
      moreInfoFieldIds.delete(parentId)
    } else {
      moreInfoFieldIds.add(parentId)
    }
  }
}

</script>

<template>
  <Header page="grid" />

  <div class="grid">
    <fixed-horizontal-sticky-vertical :height="35" :z-index="10" :sticky-top="0">
      <form class="search-bar" @submit.prevent="submit">
        <label class="mode">
          <img class="icon" src="@/assets/search-menu-icon.svg" alt="" />
          <span v-if="prMode">cibuildwheel PR</span>
          <select aria-label="Search mode" :value="prMode ? 'pr' : 'query'" @change="switchMode">
            <option value="query">Query</option>
            <option value="pr">cibuildwheel PR</option>
          </select>
        </label>
        <input ref="search" type="text" :placeholder="prMode ? 'PR URL or number' : 'latest'"
               v-model="input" @paste="pastePR" spellcheck="false" aria-label="Query or PR URL" />
        <button v-if="prMode" type="submit">Load</button>
      </form>
    </fixed-horizontal-sticky-vertical>
    <div v-if="!prMode && indexLoader.error.value" role="alert">{{ indexLoader.error.value }}</div>
    <section v-if="prMode" class="summary">
      <div v-if="comparison" class="title">
        <a :href="prUrl(comparison.number)">
          #{{ comparison.number }} {{ comparison.title }}
        </a>
        <button @click="refresh" :disabled="loading">Refresh</button>
        <code :title="comparison.base + ' → ' + comparison.head">
          {{ comparison.base.slice(0, 8) }} → {{ comparison.head.slice(0, 8) }}
        </code>
        <label v-if="comparison.columns.length"><input type="checkbox" v-model="changesOnly" /> Changes only</label>
      </div>
      <div v-if="loading" role="status">Loading comparison…</div>
      <div v-if="inputError" role="alert">{{ inputError }}</div>
      <div v-if="loadError" role="alert">{{ loadError }}</div>
      <div v-for="warning in comparison?.warnings" class="warning">⚠ {{ warning }}</div>
      <div v-if="comparison && !comparison.columns.length">No image pin changes</div>
      <div v-else-if="comparison && changesOnly && !comparison.changed.size">No changes in comparable fields</div>
    </section>
    <table cellspacing="0" :class="{ comparing: comparison }">
      <thead>
        <tr>
          <th></th>
          <th v-for="column in comparison?.columns" :key="column.family">
            <ComparisonHeader :column="column" />
          </th>
          <th v-for="version in versionLoaders" :key="version.ref.filename">
            <router-link :to="{
              name: 'version',
              params: {name: version.ref.name, tag: version.ref.tag}
            }">
              {{ version.ref.name }}:<br>
              {{ version.ref.tag }}
            </router-link>
            <div v-if="version.error" role="alert">{{ version.error }}</div>
          </th>
          <th v-if="versionsWereTruncated">
            +{{ versionRefs.length - maxVisibleVersions }} more...<br>
            <button @click.prevent="maxVisibleVersions += 50">
              Show more
            </button>&nbsp;&nbsp;&nbsp;&nbsp;
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="field in fields" :key="field.id"
            :class="{parent: field.hasChildren,
                     expanded: field.isExpanded,
                     hidden: !field.isVisible,
                     [`level-${field.level}`]: true,
                     'is-more-button': field.id.endsWith('.~moreInfo')}"
            @click="rowClicked($event, field)">
          <td>
            <span class="name" v-html="field.label"></span>
          </td>
          <td v-for="column in comparison?.columns" :key="column.family">
            <ComparisonCell v-if="field.id !== 'global-tools' && !field.id.endsWith('.~moreInfo')"
              :groups="column.cells.get(field.id)" :incomplete="column.incomplete" />
          </td>
          <td v-for="version in versionLoaders" :key="version.ref.filename">
            {{ version.version ? getFieldValue(field.id, version.version) : '' }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style lang="scss" scoped>
.grid {
  font-size: 14px;
}
table.comparing {
  th:not(:first-child), td:not(:first-child) {
    min-width: 242px;
    max-width: 300px;
    white-space: normal;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
}
.summary {
  position: sticky;
  left: 0;
  width: min(100vw, 1100px);
  padding: 10px 20px;
  overflow-wrap: anywhere;
  .title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
  .title a { font-weight: 600; }
  code { color: #666; }
  .warning { color: #884600; }
}
[role=alert] { color: #b12029; white-space: pre-wrap; overflow-wrap: anywhere; }
.grid button { cursor: pointer; }
.search-bar {
  align-items: center;
  .mode {
    position: relative;
    display: flex;
    gap: 8px;
    color: white;
    font-size: 12px;
    select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
    &:focus-within { outline: 1px solid white; }
  }
  background-color: black;
  padding: 0 36px;

  display: flex;
  gap: 10px;
  height: 35px;

  .icon {
    width: 21px;
    height: auto;
  }
  input[type="text"] {
    flex: 1;
    min-width: 0;

    border: none;
    background: none;
    line-height: 35px;

    color: white;
    font-size: 14px;
    text-align: left;
    padding: 0;
    outline: none;
  }
}
table {
  padding: 0;
  text-align: left;
}
tbody {
  vertical-align: top;
}
th, td {
  margin: 0;
  padding: 2px;
  background: white;
  max-width: 230px;
}
th {
  white-space: nowrap;
  font-weight: 500;
  position: sticky;
  top: 35px;
  z-index: 1;
  background: white;
  border-bottom: 2px solid #DBDBDB;
  // box-shadow: 0 2px 2px -1px rgba(0, 0, 0, 0.4);

  font-weight: 600;
  padding: 9px 8px;

  a:link, a:visited {
    color: inherit;
  }
}
td:first-child, th:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  background: white;
  white-space: nowrap;
}
th:first-child {
  z-index: 2;
}
tr.hidden {
  visibility: collapse;
}

:global(body.is-safari .grid table tr.hidden) {
  // Safari doesn't support visibility: collapse, so we hide the row
  display: none;
}
tr.parent {
  td {
    border-top: 1px solid #DBDBDB;
  }
  position: relative;

  td {
    padding: 16px 8px;
  }

  td:first-child {
    padding-left: 27px;
    :deep(.variant) {
      font-size: 9px;
      font-weight: bold;
      font-style: italic;
    }
  }

  td:first-child::after {
    content: '';
    display: inline-block;
    width: 13px;
    height: 13px;
    background-image: url(@/assets/disclosure-triangle.svg);
    background-position: center;
    background-repeat: no-repeat;
    position: absolute;
    left: 9px;
    top: 18px;
  }
  &.expanded td:first-child::after {
    transform: rotate(90deg);
  }

  td .name {
    font-weight: 600;
  }
  &:hover {
    td {
      background: #f1f2f3;
      cursor: pointer;
    }
  }
}
tr:not(.parent) {
  td {
    padding: 5px 8px;
  }
}
tr.level-1 {
  td:first-child {
    padding-left: 36px;
  }
}
tr:last-child {
  border-bottom: 1px solid #DBDBDB;
}
tr.is-more-button {
  td {
    cursor: pointer;
    text-decoration: underline;
  }
}
</style>
