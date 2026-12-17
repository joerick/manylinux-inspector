import { ref, shallowReadonly, shallowRef, watch, type Ref } from 'vue'
import { loadPR } from '@/model/pullRequest'

export function usePullRequest(number: Readonly<Ref<string | undefined>>) {
  const comparison = shallowRef<Awaited<ReturnType<typeof loadPR>>>()
  const loading = ref(false)
  const error = ref('')

  let controller: AbortController | undefined
  async function refresh() {
    if (typeof number.value !== 'string' || !/^[1-9]\d*$/.test(number.value)) {
      error.value = 'Expected a positive cibuildwheel PR number'
      return
    }
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    loading.value = true
    error.value = ''
    try {
      const data = await loadPR(number.value, signal)
      if (!signal.aborted) comparison.value = data
    } catch (e) {
      if (!signal.aborted) error.value = (comparison.value ? 'Refresh failed · ' : '') + String(e)
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  watch(number, (value, _, onCleanup) => {
    onCleanup(() => controller?.abort())
    comparison.value = undefined
    loading.value = false
    error.value = ''
    if (value !== undefined) refresh()
  }, { immediate: true })

  return {
    comparison: shallowReadonly(comparison),
    loading: shallowReadonly(loading),
    error: shallowReadonly(error),
    refresh,
  }
}
