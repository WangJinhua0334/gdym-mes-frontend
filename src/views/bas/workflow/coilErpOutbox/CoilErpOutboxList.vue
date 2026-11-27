<template>
  <div>
    <BasicTable @register="registerTable">
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'status'">
          <a-tag :color="record.status === 'FAILED' ? 'error' : record.status === 'SUCCEEDED' ? 'success' : 'blue'">
            {{ states[record.status] }}
          </a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'bizType'">{{ types[record.bizType] }}</template>
        <template v-else-if="column.dataIndex === 'coilNos'">{{ record.coilNos.join('、') || '—' }}</template>
      </template>
      <template #action="{ record }"><TableAction :actions="actions(record)" /></template>
    </BasicTable>
    <a-modal v-model:open="logsOpen" title="投递失败及超时收回记录" :width="860" :footer="null">
      <a-list :loading="loadingLogs" :data-source="logs" :pagination="logPagination">
        <template #renderItem="{ item }">
          <a-list-item>
            <div class="log-record">
              <a-space wrap>
                <span>{{ item.createdDate }}</span>
              </a-space>
              <div>{{ item.errorMessage }}</div>
              <details v-if="item.requestJson">
                <summary>{{ item.requestJson.includes('MES_SNAPSHOT') ? 'MES请求快照' : '金蝶请求报文' }}</summary>
                <pre>{{ item.requestJson }}</pre>
              </details>
            </div>
          </a-list-item>
        </template>
      </a-list>
    </a-modal>
    <a-modal v-model:open="manualOpen" title="人工关闭" :confirm-loading="saving" @ok="submitManual">
      <a-form layout="vertical">
        <a-form-item label="已审核金蝶单号" required>
          <a-input v-model:value="billNo" :maxlength="100" />
        </a-form-item>
        <a-typography-text type="secondary">失败消息不自动重试。请先在金蝶补单并审核，系统将核对该单据覆盖本消息的全部卷号。</a-typography-text>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts" name="CoilErpOutboxList">
  import { computed, ref } from 'vue';
  import { BasicTable, TableAction } from '/@/components/Table';
  import type { BasicColumn, FormSchema } from '/@/components/Table';
  import { useListPage } from '/@/hooks/system/useListPage';
  import { useMessage } from '/@/hooks/web/useMessage';
  import { defHttp } from '/@/utils/http/axios';

  const url = '/mes/coil-erp-outbox';
  const permission = 'mes:coil_erp_outbox:';
  const states = {
    PENDING: '待投递',
    SENDING: '投递中',
    SUCCEEDED: '已完成',
    FAILED: '待人工处理',
    MANUAL_CLOSED: '人工关闭',
  };
  const types = {
    PURCHASE_RECEIPT: '采购入库',
    PICKING: '生产领料',
    IN_STOCK: '生产入库',
    RETURN_MATERIAL: '生产退料',
  };
  interface Row {
    id: string;
    status: keyof typeof states;
    bizType: keyof typeof types;
    coilNos: string[];
    version: number; // 列表读到的信箱版本，人工关闭提交此值防止处理已变化的记录
  }
  interface LogRow {
    createdDate: string;
    errorMessage: string;
    requestJson?: string;
  }
  function options(labels: Record<string, string>) {
    return Object.entries(labels).map(([value, label]) => ({
      label,
      value,
    }));
  }
  const columns: BasicColumn[] = [
    ['单据类型', 'bizType', 115],
    ['实际卷号', 'coilNos', 185],
    ['状态', 'status', 125],
    ['金蝶单号', 'billNo', 150],
    ['最近失败原因', 'lastError', 260],
    ['创建人', 'creator', 110],
    ['创建时间', 'createdDate', 185],
    ['修改时间', 'modifiedDate', 185],
  ].map(([title, dataIndex, width]) => ({
    title: String(title),
    dataIndex: String(dataIndex),
    width: Number(width),
  }));
  const schemas: FormSchema[] = [
    {
      label: '实际卷号',
      field: 'coilNo',
      component: 'Input',
    },
    {
      label: '状态',
      field: 'status',
      component: 'Select',
      componentProps: {
        options: options(states),
      },
    },
    {
      label: '单据类型',
      field: 'bizType',
      component: 'Select',
      componentProps: {
        options: options(types),
      },
    },
    {
      label: '加工ID',
      field: 'processId',
      component: 'Input',
    },
    {
      label: '开始时间',
      field: 'from',
      component: 'DatePicker',
      componentProps: {
        showTime: true,
        valueFormat: 'YYYY-MM-DD HH:mm:ss',
      },
    },
    {
      label: '结束时间',
      field: 'to',
      component: 'DatePicker',
      componentProps: {
        showTime: true,
        valueFormat: 'YYYY-MM-DD HH:mm:ss',
      },
    },
  ];
  const { tableContext } = useListPage({
    tableProps: {
      title: 'ERP推送监控',
      columns,
      api: (params) => defHttp.get({ url, params }),
      formConfig: {
        schemas,
        autoAdvancedCol: 2,
      },
      actionColumn: {
        width: 205,
      },
    },
  });
  const [registerTable, { reload }] = tableContext;
  const { createMessage } = useMessage();
  const logsOpen = ref(false);
  const loadingLogs = ref(false);
  const logs = ref<LogRow[]>([]);
  const logId = ref('');
  const logPage = ref(1);
  const logTotal = ref(0);
  let logRequest = 0;
  const logPagination = computed(() => ({
    current: logPage.value,
    pageSize: 10,
    total: logTotal.value,
    onChange: loadLogs,
  }));
  const manualOpen = ref(false);
  const manualRow = ref<Row>();
  const billNo = ref('');
  const saving = ref(false);

  function actions(row: Row) {
    return [
      {
        label: '失败记录',
        auth: permission + 'list',
        onClick: () => {
          logId.value = row.id;
          logs.value = [];
          logTotal.value = 0;
          logsOpen.value = true;
          void loadLogs(1);
        },
      },
      {
        label: '关闭',
        auth: permission + 'close',
        ifShow: row.status === 'FAILED',
        onClick: () => openManual(row),
      },
    ];
  }

  async function loadLogs(pageNo: number) {
    const request = ++logRequest;
    loadingLogs.value = true;
    try {
      const page = await defHttp.get<{ records: LogRow[]; total: number }>({
        url: url + '/' + logId.value + '/logs',
        params: {
          pageNo,
          pageSize: 10,
        },
      });
      if (request === logRequest) {
        logs.value = page.records;
        logPage.value = pageNo;
        logTotal.value = page.total;
      }
    } finally {
      if (request === logRequest) loadingLogs.value = false;
    }
  }

  function openManual(row: Row) {
    manualRow.value = row;
    billNo.value = '';
    manualOpen.value = true;
  }

  /** 按列表快照的 version 提交人工关闭；后端核对指定已审核单号覆盖全部卷号。 */
  async function submitManual() {
    const row = manualRow.value;
    if (!row || saving.value) return;
    if (!billNo.value.trim()) {
      createMessage.warning('请填写已审核金蝶单号');
      return;
    }
    saving.value = true;
    try {
      await defHttp.post({
        url: url + '/' + row.id + '/close-manual',
        params: {
          expectedVersion: row.version,
          billNo: billNo.value.trim(),
        },
      });
      manualOpen.value = false;
      await reload();
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped>
  .log-record {
    width: 100%;
    overflow-wrap: anywhere;
  }
  pre {
    max-height: 260px;
    overflow: auto;
    white-space: pre-wrap;
  }
</style>
