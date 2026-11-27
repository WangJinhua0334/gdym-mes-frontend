<template>
  <a-card :title="`${label}完工`">
    <a-space wrap>
      <a-select
        show-search
        placeholder="搜索并选择在制钢卷"
        style="min-width: 270px"
        :value="selected?.processId"
        :filter-option="false"
        :options="candidates.map((row) => ({ value: row.processId, label: row.coilNo }))"
        @search="loadCandidates"
        @dropdown-visible-change="(open) => open && loadCandidates('')"
        @change="selectProcess"
      />
      <a-button :disabled="!selected" :loading="loading" @click="refresh">刷新进度</a-button>
    </a-space>
    <template v-if="selected && progress">
      <a-descriptions bordered size="small" :column="{ xs: 1, sm: 2, lg: 3 }" class="progress">
        <a-descriptions-item label="投入卷">{{ selected.coilNo }}</a-descriptions-item>
        <a-descriptions-item label="物料">{{ selected.materialName }} {{ selected.modelNumber }}</a-descriptions-item>
        <a-descriptions-item label="开工重量">{{ progress.sourceWeight }}</a-descriptions-item>
        <a-descriptions-item label="已结转">{{ progress.submittedWeight }}</a-descriptions-item>
        <a-descriptions-item label="剩余重量">{{ progress.remainingWeight }}</a-descriptions-item>
        <a-descriptions-item label="状态">{{ progress.completed ? '最终完工' : '加工中' }}</a-descriptions-item>
      </a-descriptions>
      <a-alert v-if="operationNumber === '40' && !progress.completed" type="info" show-icon message="可分批提交，累计达到开工重量时结束本次加工。" />
      <div v-if="!progress.completed">
        <a-space class="progress">
          <span>完工时间</span>
          <a-date-picker v-model:value="endTime" show-time value-format="YYYY-MM-DD HH:mm:ss" />
          <span v-if="operationNumber === '40' && pendingRemaining">本批提交后剩余 {{ pendingRemaining }}</span>
        </a-space>
        <a-card v-for="(row, index) in items" :key="row.id" size="small" class="output" :title="`产出 ${index + 1}`">
          <template #extra><a-button type="link" danger @click="items.splice(index, 1)">删除</a-button></template>
          <a-form layout="vertical">
            <a-row :gutter="12">
              <a-col :xs="24" :md="8">
                <a-form-item label="完工类型" required>
                  <a-select v-model:value="row.completionType" :options="types" @change="resetDestination(row)" />
                </a-form-item>
              </a-col>
              <a-col :xs="24" :md="8">
                <a-form-item label="重量" required>
                  <a-input v-model:value="row.weight" inputmode="decimal" @blur="row.weight = truncateWeight(row.weight)" />
                </a-form-item>
              </a-col>
              <a-col v-if="row.completionType !== 'RETURN_UNPROCESSED'" :xs="24" :md="8">
                <a-form-item label="产出物料" required>
                  <a-select v-model:value="row.materialId" show-search :filter-option="false" :options="materials" @search="loadMaterials" />
                </a-form-item>
              </a-col>
              <a-col v-if="row.completionType === 'REWORK'" :xs="24" :md="8">
                <a-form-item label="返工工序">
                  <a-select v-model:value="row.reworkOperationId" :options="operations" allow-clear placeholder="默认当前工序" />
                </a-form-item>
              </a-col>
              <a-col v-if="row.completionType === 'REWORK'" :xs="24" :md="8">
                <a-form-item label="返工仓库">
                  <a-select
                    v-model:value="row.targetWarehouseId"
                    :options="warehouseOptions"
                    allow-clear
                    placeholder="默认领料仓"
                    @change="changeWarehouse(row)"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="row.completionType !== 'RETURN_UNPROCESSED' && warehouseFor(row)?.isOpenLocation === 'Y'" :xs="24" :md="8">
                <a-form-item label="目标仓位" required>
                  <a-select v-model:value="row.targetWarehouseAreaId" :options="areas[warehouseFor(row)!.id] || []" />
                </a-form-item>
              </a-col>
              <a-col v-if="row.completionType !== 'RETURN_UNPROCESSED'" :xs="24" :md="8">
                <a-form-item label="客户代码"><a-input v-model:value="row.customerCode" :maxlength="100" /></a-form-item>
              </a-col>
              <a-col v-if="row.completionType !== 'RETURN_UNPROCESSED'" :xs="24" :md="16">
                <a-form-item label="生产数据"><a-input v-model:value="row.qualityReport" /></a-form-item>
              </a-col>
            </a-row>
          </a-form>
        </a-card>
        <a-space class="actions">
          <a-button @click="addLine">添加产出</a-button>
          <a-button type="primary" :loading="saving" :disabled="!items.length || loading" @click="submit">提交完工</a-button>
        </a-space>
      </div>
      <a-table :data-source="progress.submittedProducts" :columns="columns" row-key="coilNodeId" size="small" :pagination="false" class="progress" />
      <a-button v-if="printable.length" @click="printLabels">打印本批标签</a-button>
    </template>
  </a-card>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue';
  import dayjs from 'dayjs';
  import { printCoilLabels } from './printCoilLabels';
  import { defHttp } from '/@/utils/http/axios';
  import { useMessage } from '/@/hooks/web/useMessage';
  import {
    endCandidates,
    endProgress,
    submitEnd,
    truncateWeight,
    type EndCandidate,
    type EndProgress,
    type Output,
    type OutputItem,
  } from './coilExecution.api';

  const props = defineProps<{ operationNumber: string; label: string }>();
  const { createMessage } = useMessage();
  const candidates = ref<EndCandidate[]>([]);
  const selected = ref<EndCandidate>();
  const progress = ref<EndProgress>();
  const items = ref<Array<OutputItem & { id: number }>>([]);
  const printable = ref<Output[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const warehouses = ref<Array<{ id: string; name: string; isOpenLocation: string }>>([]);
  const warehouseOptions = computed(() => warehouses.value.map((item) => ({ value: item.id, label: item.name })));
  const operations = ref<Array<{ value: number; label: string }>>([]);
  const materials = ref<Array<{ value: string; label: string }>>([]);
  const areas = ref<Record<string, Array<{ value: string; label: string }>>>({});
  const inStock = ref('');
  const endTime = ref<string>();
  // 仅预览本批输入扣减后的余额；最终结算及酸洗损耗折算由后端按工序执行。
  const pendingRemaining = computed(() => {
    if (!progress.value || !items.value.length) return '';
    const toMills = (value: string) => {
      const [integer, decimals = ''] = value.split('.');
      return BigInt(integer + decimals.padEnd(3, '0'));
    };
    let amount = toMills(progress.value.remainingWeight);
    for (const row of items.value) {
      const weight = truncateWeight(row.weight);
      if (!/^\d+(\.\d{1,3})?$/.test(weight)) return '';
      amount -= toMills(weight);
    }
    const sign = amount < BigInt(0) ? '-' : '';
    const unsigned = (amount < BigInt(0) ? -amount : amount).toString().padStart(4, '0');
    return sign + unsigned.slice(0, -3) + '.' + unsigned.slice(-3);
  });
  let line = 0;
  let searchToken = 0;
  let materialToken = 0;
  const types = [
    { label: '正常入库', value: 'IN_STOCK' },
    { label: '待返工', value: 'REWORK' },
    { label: '未加工退料', value: 'RETURN_UNPROCESSED' },
  ];
  const columns = [
    { title: '新钢卷号', dataIndex: 'coilNo' },
    { title: '标签号', dataIndex: 'labelNumber' },
    { title: '重量', dataIndex: 'weight' },
    { title: '完工类型', dataIndex: 'completionType', customRender: ({ text }) => types.find((item) => item.value === text)?.label || text },
    { title: '提交人', dataIndex: 'creator' },
    { title: '记账时间', dataIndex: 'postedAt' },
  ];

  async function loadCandidates(keyword: string) {
    const token = ++searchToken;
    const response = await endCandidates(props.operationNumber, keyword);
    if (token === searchToken) candidates.value = response.records;
  }

  async function selectProcess(id: string) {
    if (saving.value) return;
    selected.value = candidates.value.find((row) => row.processId === id);
    progress.value = undefined;
    printable.value = [];
    items.value = [];
    endTime.value = dayjs().format('YYYY-MM-DD HH:mm:ss');
    await Promise.all([refresh(), loadMaterials('')]);
    if (progress.value && !progress.value.completed) addLine();
  }

  async function refresh() {
    const processId = selected.value?.processId;
    if (!processId) return;
    loading.value = true;
    try {
      const response = await endProgress(processId);
      if (selected.value?.processId === processId) progress.value = response;
    } finally {
      if (selected.value?.processId === processId) loading.value = false;
    }
  }

  async function loadMaterials(keyword: string) {
    if (!selected.value) return;
    const token = ++materialToken;
    const response = await defHttp.get<{ records: Array<{ newMaterialId: string; newMaterialNumber: string; newMaterialName: string }> }>({
      url: '/mes/production/materials',
      params: { oldMaterialNumber: selected.value.materialNumber, keyword },
    });
    if (token !== materialToken) return;
    materials.value = response.records.map((item) => ({ value: item.newMaterialId, label: item.newMaterialNumber + ' ' + item.newMaterialName }));
  }

  /** 正常入库使用员工配置仓；返工默认领料来源仓，允许改选；退料恢复来源仓。 */
  function warehouseFor(row: OutputItem) {
    const id = row.completionType === 'IN_STOCK' ? inStock.value : row.targetWarehouseId || selected.value?.sourceWarehouseId;
    return warehouses.value.find((item) => item.id === id);
  }

  async function changeWarehouse(row: OutputItem) {
    row.targetWarehouseAreaId = undefined;
    const warehouse = warehouseFor(row);
    if (warehouse?.isOpenLocation === 'Y' && !areas.value[warehouse.id]) {
      const response = await defHttp.get<Array<{ id: string; name: string }>>({
        url: '/mes/production/warehouse-areas',
        params: { warehouseId: warehouse.id },
      });
      areas.value[warehouse.id] = response.map((item) => ({ value: item.id, label: item.name }));
    }
  }

  function resetDestination(row: OutputItem) {
    row.targetWarehouseId = undefined;
    row.reworkOperationId = undefined;
    if (row.completionType === 'RETURN_UNPROCESSED') row.materialId = undefined;
    void changeWarehouse(row);
  }

  function addLine() {
    const row = { id: ++line, completionType: 'IN_STOCK' as const, weight: '' };
    items.value.push(row);
    void changeWarehouse(row);
  }

  /** 每次提交一批明细；成功后以最新进度版本继续下一批，打印仅使用本次返回的产出。 */
  async function submit() {
    if (!selected.value || !progress.value || saving.value) return;
    // 1. 移除页面行 ID，退料只发送类型和重量，关联资料由服务端继承。
    const rows = items.value.map(({ id: _id, ...row }) => {
      const weight = truncateWeight(row.weight);
      if (row.completionType === 'RETURN_UNPROCESSED') return { completionType: row.completionType, weight };
      return { ...row, weight };
    });
    if (
      rows.some(
        (row) =>
          !/^\d+(\.\d{1,3})?$/.test(row.weight) || !/[1-9]/.test(row.weight) || (row.completionType !== 'RETURN_UNPROCESSED' && !row.materialId)
      )
    ) {
      createMessage.warning('请检查每行重量及产出物料');
      return;
    }
    saving.value = true;
    try {
      // 2. 携带当前投入台账版本提交，稳定 UUID 及未知结果重试由 API 层处理。
      const response = await submitEnd(selected.value.processId, rows, endTime.value);
      // 3. 保存本批可打印节点并刷新累计进度，未结束时初始化下一批输入。
      printable.value = response.outputs;
      items.value = [];
      createMessage.success('本批已提交，ERP 同步由信箱处理');
      await refresh();
      if (!progress.value.completed) {
        endTime.value = dayjs().format('YYYY-MM-DD HH:mm:ss');
        addLine();
      }
    } catch (error) {
      createMessage.error(error instanceof Error ? error.message : '完工提交失败');
    } finally {
      saving.value = false;
    }
  }

  async function printLabels() {
    try {
      await printCoilLabels(printable.value);
    } catch (error) {
      createMessage.error(error instanceof Error ? error.message : '标签生成失败，请重试');
    }
  }

  onMounted(async () => {
    const [warehouseRows, operationRows, stock] = await Promise.all([
      defHttp.get<typeof warehouses.value>({ url: '/mes/production/warehouses' }),
      defHttp.get<Array<{ id: number; operationNumber: string; operationName: string }>>({ url: '/mes/production/rework-operations' }),
      defHttp.get<string>({ url: '/mes/production/in-stock-warehouse' }),
    ]);
    warehouses.value = warehouseRows;
    operations.value = operationRows.map((row) => ({ value: row.id, label: row.operationNumber + ' ' + row.operationName }));
    inStock.value = stock;
  });
</script>

<style scoped>
  .progress,
  .actions,
  .output {
    margin: 16px 0;
  }
</style>
