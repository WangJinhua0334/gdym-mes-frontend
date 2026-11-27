<template>
  <a-card title="钢卷生产追溯">
    <a-space>
      <a-input v-model:value="coilNo" placeholder="输入完整钢卷号" @press-enter="search" />
      <a-button type="primary" :loading="loading" @click="search">查询</a-button>
      <a-button v-auth="'mes:coil_trace:export'" :disabled="!result" @click="exportRows">导出 Excel</a-button>
    </a-space>
    <a-table v-if="result" class="trace-table" :data-source="rows" :columns="columns" :pagination="false" :row-key="rowKey" :scroll="{ x: 1050 }">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'stage'">{{ stage(record) }}</template>
        <template v-if="column.key === 'executionKind'">{{
          record.executionKind === 'REWORK' ? '返工' : record.executionKind === 'NORMAL' ? '正常加工' : '—'
        }}</template>
        <a-button v-if="column.key === 'action' && record.nodeType !== 'PROCESSING'" type="link" @click="showChildren(record)">下游产出</a-button>
      </template>
    </a-table>
    <a-drawer v-model:open="drawer" title="下游产出" width="680">
      <a-table :data-source="children" :columns="childColumns" :pagination="false" :row-key="rowKey">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'stage'">{{ stage(record) }}</template>
          <a-button v-if="column.key === 'action'" type="link" @click="openNode(record)">查询追溯</a-button>
        </template>
      </a-table>
    </a-drawer>
  </a-card>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { defHttp } from '/@/utils/http/axios';
  import { useMessage } from '/@/hooks/web/useMessage';
  import { downloadByData } from '/@/utils/file/download';

  interface TraceRow {
    coilNodeId: string;
    coilNo: string;
    nodeType: string;
    processId?: string;
    operationName?: string;
    completionType?: string;
  }
  const { createMessage } = useMessage();
  const coilNo = ref('');
  const loading = ref(false);
  const drawer = ref(false);
  const result = ref<{ coilNodeId: string; rows: TraceRow[]; active?: TraceRow }>();
  const children = ref<TraceRow[]>([]);
  const rows = computed(() => (result.value ? [...result.value.rows, ...(result.value.active ? [result.value.active] : [])] : []));
  const columns = [
    { title: '钢卷号', dataIndex: 'coilNo' },
    { title: '投入卷号', dataIndex: 'inputCoilNo' },
    { title: '工序与动作', key: 'stage' },
    { title: '加工性质', key: 'executionKind' },
    { title: '重量', dataIndex: 'weight' },
    { title: '开工人', dataIndex: 'startOperator' },
    { title: '本批提交人', dataIndex: 'creator' },
    { title: '记账时间', dataIndex: 'postedAt' },
    { title: '操作', key: 'action' },
  ];
  const childColumns = [columns[0], columns[2], columns[4], columns[8]];
  function stage(row: TraceRow) {
    if (row.nodeType === 'RECEIPT') return '采购收货';
    const operation = row.operationName || '工序';
    if (row.nodeType === 'PROCESSING') return operation + '加工中';
    if (row.completionType === 'RETURN_UNPROCESSED') return operation + '领料后未加工退料';
    return operation + (row.completionType === 'REWORK' ? '待返工产出' : '完工入库');
  }

  // 同一卷节点可能同时展示节点事实与当前加工，组合键区分两类行。
  const rowKey = (row: TraceRow) => row.coilNodeId + ':' + (row.processId || row.nodeType);
  async function load(params: { coilNo?: string; nodeId?: string }) {
    loading.value = true;
    try {
      result.value = await defHttp.get({ url: '/mes/report/coil-trace/detail', params });
    } finally {
      loading.value = false;
    }
  }

  function search() {
    const number = coilNo.value.trim();
    if (!number) {
      createMessage.warning('请输入钢卷号');
      return;
    }
    return load({ coilNo: number });
  }

  /** 仅展开当前节点的直接子卷；切换节点后由详情接口重新加载其来源主链。 */
  async function showChildren(row: TraceRow) {
    children.value = await defHttp.get({ url: '/mes/report/coil-trace/children', params: { nodeId: row.coilNodeId } });
    drawer.value = true;
  }

  async function openNode(row: TraceRow) {
    drawer.value = false;
    coilNo.value = row.coilNo;
    await load({ nodeId: row.coilNodeId });
  }

  async function exportRows() {
    const data = await defHttp.get<Blob>(
      { url: '/mes/report/coil-trace/export', params: { nodeId: result.value?.coilNodeId }, responseType: 'blob' },
      { isTransformResponse: false }
    );
    if (data.type.includes('json')) {
      createMessage.error('导出失败，请检查导出权限');
      return;
    }
    downloadByData(data, '钢卷生产追溯.xls');
  }
</script>

<style scoped>
  .trace-table {
    margin-top: 16px;
  }
</style>
