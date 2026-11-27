<template>
  <a-space class="coil-start-picker">
    <span>可开工钢卷</span>
    <a-select
      :value="selected"
      :options="options"
      :loading="loading"
      placeholder="选择钢卷或输入卷号搜索"
      show-search
      allow-clear
      :filter-option="false"
      style="min-width: 270px"
      @search="search"
      @dropdown-visible-change="open"
      @change="choose"
      @popup-scroll="scroll"
    />
  </a-space>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { startCandidates, type StartCandidate } from './coilExecution.api';

  const props = defineProps<{ operationNumber: string; selected?: string }>();
  const emit = defineEmits<{ (event: 'choose', value: StartCandidate): void }>();
  const rows = ref<StartCandidate[]>([]);
  const loading = ref(false);
  const options = computed(() =>
    rows.value.map((row) => ({
      value: row.coilNodeId,
      label: row.coilNo + (row.status === 'WAIT_REWORK' ? '（待返工）' : ''),
    }))
  );
  let keyword = '';
  let request = 0; // 每次加载递增，防止旧关键词或旧分页响应覆盖当前候选
  let page = 0;
  let pages = 0;

  async function load(value: string, nextPage: number) {
    const token = ++request;
    loading.value = true;
    try {
      const response = await startCandidates(props.operationNumber, value, nextPage);
      if (token !== request) return;
      rows.value = nextPage === 1 ? response.records : rows.value.concat(response.records);
      page = nextPage;
      pages = response.pages;
    } finally {
      if (token === request) loading.value = false;
    }
  }

  function search(value: string) {
    keyword = value;
    void load(value, 1);
  }

  function open(visible: boolean) {
    if (visible) search('');
  }

  function scroll(event: Event) {
    const element = event.target as HTMLElement;
    if (!loading.value && page < pages && element.scrollTop + element.clientHeight >= element.scrollHeight - 12) {
      void load(keyword, page + 1);
    }
  }

  function choose(value: string) {
    const row = rows.value.find((item) => item.coilNodeId === value);
    if (row) emit('choose', row);
  }
</script>

<style scoped>
  .coil-start-picker {
    margin-bottom: 16px;
  }
</style>
