<template>
  <a-select
    :value="modelValue"
    :mode="multiple ? 'multiple' : undefined"
    :options="options"
    :placeholder="placeholder"
    :disabled="disabled"
    :filter-option="false"
    :loading="loading"
    :not-found-content="loading ? '加载中…' : failed ? '加载失败，请重新搜索' : '暂无工序'"
    show-search
    allow-clear
    @change="onChange"
    @search="resetQuery"
    @dropdown-visible-change="onDropdown"
    @popup-scroll="onScroll"
    @keydown.enter.stop
  />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { pageOperationOptions } from '../CoilFlowConfig.api';
  import type { OperationOption, SourceType } from '../CoilFlowConfig.api';
  import { operationLabel } from '../CoilFlowConfig.data';

  const props = withDefaults(
    defineProps<{
      modelValue?: number | number[];
      selectedOptions?: OperationOption[];
      purpose?: 'SOURCE' | 'TARGET';
      sourceType?: SourceType;
      sourceOperationId?: number;
      disabled?: boolean;
      multiple?: boolean;
      placeholder?: string;
    }>(),
    {
      selectedOptions: () => [],
      placeholder: '搜索工序编码或名称',
    }
  );
  const emit = defineEmits<{
    (event: 'update:modelValue', value: number | number[] | undefined): void;
    (event: 'optionsSelected', options: OperationOption[]): void;
  }>();

  const pageSize = 20;
  const rows = ref<OperationOption[]>([]);
  const remembered = ref<OperationOption[]>([]);
  const open = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  let page = 0;
  let total = 0;
  let keyword = '';
  let generation = 0; // 查询条件、来源或生命周期变化时递增，丢弃旧请求的迟到响应
  let timer: ReturnType<typeof setTimeout> | undefined;

  const selectedIds = computed(
    () => new Set(Array.isArray(props.modelValue) ? props.modelValue : props.modelValue == null ? [] : [props.modelValue])
  );
  const candidates = computed(() => {
    const byId = new Map<number, OperationOption>();
    [...remembered.value, ...props.selectedOptions].forEach((item) => {
      if (selectedIds.value.has(item.id)) byId.set(item.id, item);
    });
    rows.value.forEach((item) => byId.set(item.id, item));
    return byId;
  });
  const options = computed(() =>
    [...candidates.value.values()].map((item) => ({
      value: item.id,
      label: operationLabel(item),
    }))
  );

  function onChange(value: number | number[] | undefined) {
    const ids = Array.isArray(value) ? value : value == null ? [] : [value];
    remembered.value = ids.map((id) => candidates.value.get(id)).filter((item): item is OperationOption => !!item);
    emit('update:modelValue', value);
    emit('optionsSelected', remembered.value);
  }

  /** 清空当前查询页并防抖重载；已选项单独保留供跨页回显。 */
  function resetQuery(search = '', delay = 300) {
    clearTimeout(timer);
    generation += 1;
    keyword = search.trim();
    page = 0;
    total = 0;
    rows.value = [];
    failed.value = false;
    loading.value = open.value && !props.disabled;
    if (loading.value) timer = setTimeout(() => void fetchPage(1), delay);
  }

  /** 追加当前查询的下一页；仅同一代请求允许更新选项与加载状态。 */
  async function fetchPage(nextPage: number) {
    if (!open.value || props.disabled) return;
    const request = generation;
    loading.value = true;
    try {
      const result = await pageOperationOptions({
        pageNo: nextPage,
        pageSize,
        keyword: keyword || undefined,
        purpose: props.purpose,
        sourceType: props.sourceType,
        sourceOperationId: props.sourceOperationId,
      });
      if (request !== generation) return;
      rows.value = [...rows.value, ...result.records];
      page = nextPage;
      total = result.total;
    } catch {
      if (request === generation) failed.value = true;
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  function onDropdown(visible: boolean) {
    open.value = visible;
    resetQuery('', 0);
  }

  function onScroll(event: Event) {
    const el = event.target as HTMLElement;
    if (!loading.value && page > 0 && page * pageSize < total && el.scrollHeight - el.scrollTop - el.clientHeight <= 32) {
      void fetchPage(page + 1);
    }
  }

  watch(
    () => [props.purpose, props.sourceType, props.sourceOperationId, props.disabled],
    () => {
      remembered.value = [];
      resetQuery('', 0);
    }
  );
  onBeforeUnmount(() => {
    generation += 1;
    clearTimeout(timer);
  });
</script>
