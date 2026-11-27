<template>
  <a-card title="钢卷库存与产出">
    <a-space wrap>
      <a-select v-model:value="mode" :options="modes" style="width: 165px" @change="changeMode" />
      <a-date-picker
        v-if="mode !== 'CURRENT_BALANCE'"
        v-model:value="cutoff"
        show-time
        value-format="YYYY-MM-DD HH:mm:ss.SSS"
        placeholder="选择截止时间"
      />
      <a-input v-model:value="coilNo" placeholder="钢卷号" allow-clear @press-enter="search" />
      <a-input v-model:value="materialNumber" placeholder="物料编码" allow-clear @press-enter="search" />
      <a-select
        v-if="mode === 'HISTORICAL_OUTPUT'"
        v-model:value="executionKind"
        :options="kinds"
        allow-clear
        placeholder="加工性质"
        style="width: 120px"
      />
      <a-button type="primary" :loading="loading" @click="search">查询</a-button>
      <a-button v-auth="'mes:coil_inventory:export'" :disabled="!applied" @click="exportRows">导出 Excel</a-button>
    </a-space>
    <template v-if="summary">
      <div class="section">
        <strong>{{ modes.find((item) => item.value === applied?.aggregationMode)?.label }}</strong>
        <span v-if="applied?.cutoffTime"> · 截止 {{ applied.cutoffTime }}</span>
        <span> · 共 {{ summary.totalCount }} 卷</span>
      </div>
      <a-table :data-source="summary.rows" :columns="groupColumns" :pagination="false" :row-key="groupKey" size="small">
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'operationName'">{{ record.operationName || '采购收货待加工' }}</template>
        </template>
      </a-table>
      <div class="section">
        <span v-if="!summary.totalsByUnit.length">合计 0.000</span>
        <a-space v-else
          ><span v-for="item in summary.totalsByUnit" :key="item.unitId">合计 {{ item.weight }} {{ item.unitName }}</span></a-space
        >
      </div>
    </template>
    <a-table
      class="section"
      :data-source="rows"
      :columns="columns"
      row-key="coilNodeId"
      :pagination="pagination"
      :loading="loading"
      :scroll="{ x: 1150 }"
      @change="changePage"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'operationName'">{{ record.operationName || '采购收货待加工' }}</template>
        <template v-if="column.dataIndex === 'warehouseName'"
          >{{ record.warehouseName }}{{ record.warehouseKind === 'PICK_SOURCE' ? '（领料仓）' : '' }}</template
        >
        <a-button v-if="column.key === 'returns' && record.processId" type="link" @click="showReturns(record.processId, 1)">退料明细</a-button>
      </template>
    </a-table>
    <a-drawer v-model:open="drawer" title="本次加工的未加工退料" width="650">
      <a-table
        :columns="returnColumns"
        :data-source="returns"
        row-key="coilNodeId"
        :pagination="{ current: returnsPage, total: returnsCount, pageSize: 10 }"
        @change="(page) => showReturns(returnsProcess, page.current)"
      />
    </a-drawer>
  </a-card>
</template>

<script setup lang="ts">
  import { computed, onMounted, reactive, ref } from 'vue';
  import { defHttp } from '/@/utils/http/axios';
  import { useMessage } from '/@/hooks/web/useMessage';
  import { downloadByData } from '/@/utils/file/download';

  const { createMessage } = useMessage();
  const modes = [
    { value: 'CURRENT_BALANCE', label: '当前台账' },
    { value: 'AS_OF_BALANCE', label: '截止时点库存' },
    { value: 'HISTORICAL_OUTPUT', label: '历史实际产出' },
  ];
  const kinds = [
    { value: 'NORMAL', label: '正常加工' },
    { value: 'REWORK', label: '返工加工' },
  ];
  const mode = ref('CURRENT_BALANCE');
  const cutoff = ref<string>();
  const coilNo = ref('');
  const materialNumber = ref('');
  const executionKind = ref<string>();
  // 已执行的查询快照；分页、汇总、退料展开和导出复用，避免使用尚未查询的新输入。
  const applied = ref<Record<string, string | undefined>>();
  const rows = ref<any[]>([]);
  const summary = ref<{ rows: any[]; totalsByUnit: any[]; totalCount: number }>();
  const loading = ref(false);
  const drawer = ref(false);
  const returns = ref<any[]>([]);
  const returnsPage = ref(1);
  const returnsCount = ref(0);
  const returnsProcess = ref('');
  const pagination = reactive({ current: 1, pageSize: 10, total: 0, showSizeChanger: true });
  const groupColumns = [
    { title: '工序', dataIndex: 'operationName' },
    { title: '卷数', dataIndex: 'coilCount' },
    { title: '重量', dataIndex: 'weight' },
    { title: '单位', dataIndex: 'unitName' },
  ];
  const groupKey = (row) => (row.operationId ?? 'receipt') + ':' + row.unitId;
  const baseColumns = [
    { title: '钢卷号', dataIndex: 'coilNo' },
    { title: '物料', dataIndex: 'materialName' },
    { title: '规格', dataIndex: 'modelNumber' },
    { title: '工序', dataIndex: 'operationName' },
    { title: '重量', dataIndex: 'weight' },
    { title: '单位', dataIndex: 'unitName' },
    { title: '仓库', dataIndex: 'warehouseName' },
    { title: '仓位', dataIndex: 'warehouseAreaName' },
    { title: '记账时间', dataIndex: 'postedAt' },
  ];
  const columns = computed(() =>
    applied.value?.aggregationMode === 'HISTORICAL_OUTPUT'
      ? [...baseColumns, { title: '完工类型', dataIndex: 'completionType' }, { title: '操作', key: 'returns' }]
      : [...baseColumns, { title: '台账状态', dataIndex: 'status' }]
  );
  const returnColumns = [
    { title: '钢卷号', dataIndex: 'coilNo' },
    { title: '退料重量', dataIndex: 'weight' },
    { title: '提交人', dataIndex: 'creator' },
    { title: '记账时间', dataIndex: 'postedAt' },
  ];

  /** 统计口径变化时清除不兼容条件；截止余额需等待用户选择截止时间。 */
  function changeMode() {
    cutoff.value = undefined;
    executionKind.value = undefined;
    if (mode.value !== 'AS_OF_BALANCE') void search();
  }

  async function search() {
    if (mode.value === 'AS_OF_BALANCE' && !cutoff.value) {
      createMessage.warning('请选择截止时间');
      return;
    }
    applied.value = {
      aggregationMode: mode.value,
      cutoffTime: mode.value === 'CURRENT_BALANCE' ? undefined : cutoff.value,
      coilNo: coilNo.value.trim() || undefined,
      materialNumber: materialNumber.value.trim() || undefined,
      executionKind: mode.value === 'HISTORICAL_OUTPUT' ? executionKind.value : undefined,
    };
    pagination.current = 1;
    await load(true);
  }

  async function load(withSummary: boolean) {
    const filters = applied.value;
    if (!filters) return;
    loading.value = true;
    try {
      const data = await defHttp.get<{ records: any[]; total: number; cutoffTime?: string }>({
        url: '/mes/report/coil-inventory/page',
        params: { ...filters, pageNo: pagination.current, pageSize: pagination.pageSize },
      });
      if (filters !== applied.value) return;
      rows.value = data.records;
      pagination.total = data.total;
      // 固定服务端实际采用的截止时间，使历史产出的后续汇总、翻页及导出口径一致。
      filters.cutoffTime = data.cutoffTime || undefined;
      if (withSummary) {
        const value = await defHttp.get<typeof summary.value>({ url: '/mes/report/coil-inventory/summary', params: { ...filters } });
        if (filters === applied.value) summary.value = value;
      }
    } finally {
      if (filters === applied.value) loading.value = false;
    }
  }

  function changePage(page) {
    pagination.current = page.current;
    pagination.pageSize = page.pageSize;
    return load(false);
  }

  async function showReturns(processId: string, pageNo: number) {
    const data = await defHttp.get<{ records: any[]; total: number }>({
      url: '/mes/report/coil-inventory/returns',
      params: { processId, pageNo, cutoffTime: applied.value?.cutoffTime },
    });
    returns.value = data.records;
    returnsCount.value = data.total;
    returnsProcess.value = processId;
    returnsPage.value = pageNo;
    drawer.value = true;
  }

  async function exportRows() {
    const data = await defHttp.get<Blob>(
      { url: '/mes/report/coil-inventory/export', params: { ...applied.value }, responseType: 'blob' },
      { isTransformResponse: false }
    );
    if (data.type.includes('json')) {
      createMessage.error('导出失败，请检查导出权限');
      return;
    }
    downloadByData(data, '钢卷库存与产出.xls');
  }

  onMounted(search);
</script>

<style scoped>
  .section {
    margin-top: 16px;
    margin-bottom: 12px;
  }
</style>
