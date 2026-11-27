<template>
  <BasicModal
    @register="registerModal"
    :title="title"
    :width="720"
    :loading="loading"
    :confirm-loading="saving"
    :show-ok-btn="mode !== 'detail' && canWrite"
    :ok-button-props="okButtonProps"
    :cancel-text="mode === 'detail' ? '关闭' : '取消'"
    :close-func="canClose"
    :mask-closable="false"
    destroy-on-close
    ok-text="保存"
    @open-change="onOpenChange"
    @ok="handleSubmit"
  >
    <a-alert v-if="loadFailed" type="error" show-icon message="配置详情加载失败" class="flow-section">
      <template #action><a-button size="small" @click="handleReload">重新加载</a-button></template>
    </a-alert>
    <template v-if="mode === 'detail' && config">
      <a-descriptions bordered size="small" :column="2" class="flow-section">
        <a-descriptions-item label="配置来源" :span="2">{{ sourceLabel }}</a-descriptions-item>
        <a-descriptions-item label="创建人">{{ config.creator }}</a-descriptions-item>
        <a-descriptions-item label="创建时间">{{ config.createdDate }}</a-descriptions-item>
        <a-descriptions-item label="最后修改人">{{ config.modifier || '—' }}</a-descriptions-item>
        <a-descriptions-item label="最后修改时间">{{ config.modifiedDate || '—' }}</a-descriptions-item>
      </a-descriptions>
      <div class="flow-section-title">目标工序</div>
      <a-list :data-source="config.targets" size="small" bordered>
        <template #renderItem="{ item }">
          <a-list-item>
            {{ operationLabel(targetOption(item)) }}
            <template #actions>
              <a-tag v-if="!item.available" color="error">不可用</a-tag>
              <a-tag :color="item.enabled ? 'success' : 'default'">{{ item.enabled ? '启用' : '停用' }}</a-tag>
            </template>
          </a-list-item>
        </template>
        <template #empty><a-empty description="尚未配置目标工序" /></template>
      </a-list>
    </template>

    <template v-if="mode === 'create' || (mode === 'edit' && config)">
      <a-alert v-if="invalidReferences" class="flow-section" type="warning" show-icon message="来源或目标工序不可用，请核对工序定义后重新加载。" />
      <BasicForm @register="registerForm">
        <template #source>
          <div v-if="mode === 'create'" class="flow-source">
            <a-select :value="sourceType" :options="availableSourceTypes" :disabled="saving" @change="changeSourceType" />
            <CoilFlowOperationSelect
              v-if="sourceType === 'OPERATION'"
              :model-value="sourceOperationId"
              purpose="SOURCE"
              :disabled="saving"
              placeholder="搜索尚未配置的来源工序"
              @update:model-value="changeSourceOperation"
            />
            <a-typography-text v-if="receiptState === 'configured'" type="secondary">采购收货已配置，可在列表中编辑。</a-typography-text>
            <a-typography-text v-else-if="receiptState === 'error'" type="secondary">
              采购收货状态读取失败。
              <a-button type="link" size="small" :disabled="saving" @click="checkReceipt">重新查询</a-button>
            </a-typography-text>
          </div>
          <a-space v-else>
            <span>{{ sourceLabel }}</span>
            <a-button type="link" size="small" :disabled="saving || loading" @click="handleReload">重新加载</a-button>
          </a-space>
        </template>
        <template #targets>
          <CoilFlowOperationSelect
            :model-value="targetIds"
            :selected-options="selectedTargets"
            :source-type="sourceType"
            :source-operation-id="sourceOperationId"
            :disabled="sourceOperationId == null || saving || invalidReferences"
            purpose="TARGET"
            multiple
            placeholder="搜索并选择允许进入的工序"
            @update:model-value="changeTargets"
            @options-selected="selectedTargets = $event"
          />
          <a-typography-text type="secondary">可选多个目标，留空表示没有有效路径。</a-typography-text>
        </template>
      </BasicForm>

      <div v-if="added.length || disabledTargets.length" class="flow-review">
        <div class="flow-section-title">本次变更</div>
        <div v-if="added.length">新增或恢复 · {{ added.join('、') }}</div>
        <div v-if="disabledTargets.length">停用 · {{ disabledTargets.join('、') }}</div>
      </div>
    </template>
  </BasicModal>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { BasicForm, useForm } from '/@/components/Form';
  import { BasicModal, useModalInner } from '/@/components/Modal';
  import { useMessage } from '/@/hooks/web/useMessage';
  import { usePermission } from '/@/hooks/web/usePermission';
  import { createConfig, getConfig, pageConfigs, saveConfig } from '../CoilFlowConfig.api';
  import type { FlowConfig, OperationOption, SourceType } from '../CoilFlowConfig.api';
  import { modalFormSchema, operationLabel, permissions, sourceOptions, targetOption } from '../CoilFlowConfig.data';
  import CoilFlowOperationSelect from './CoilFlowOperationSelect.vue';

  type Mode = 'create' | 'edit' | 'detail';

  const emit = defineEmits(['register', 'success']);
  const { createConfirmSync, createMessage } = useMessage();
  const { hasPermission } = usePermission();
  const mode = ref<Mode>('create');
  const configId = ref<string>();
  const config = ref<FlowConfig>();
  const sourceType = ref<SourceType>('OPERATION');
  const sourceOperationId = ref<number>();
  const targetIds = ref<number[]>([]);
  const selectedTargets = ref<OperationOption[]>([]);
  const receiptState = ref<'loading' | 'configured' | 'available' | 'error'>('loading');
  const saving = ref(false);
  const loading = ref(false);
  const loadFailed = ref(false);
  let generation = 0; // 弹窗重开、关闭或重新加载后，使此前异步响应失效

  const title = computed(() => {
    if (mode.value === 'create') return '新增来源配置';
    return mode.value === 'edit' ? '编辑工序流转配置' : '工序流转配置详情';
  });
  const canWrite = computed(() => hasPermission(mode.value === 'create' ? permissions.add : permissions.edit));
  const invalidReferences = computed(
    () => !!config.value && (!config.value.sourceAvailable || config.value.targets.some((target) => !target.available))
  );
  const okButtonProps = computed(() => ({
    disabled: loading.value || loadFailed.value || invalidReferences.value,
  }));
  const sourceLabel = computed(() => {
    if (!config.value?.sourceAvailable) return '来源工序不可用';
    return [config.value.sourceOperationNumber, config.value.sourceOperationName].filter(Boolean).join(' ');
  });
  const availableSourceTypes = computed(() =>
    sourceOptions.map((option) => ({
      ...option,
      disabled: option.value === 'RECEIPT' && receiptState.value !== 'available',
    }))
  );
  const originalTargets = computed(() => config.value?.enabledTargets.map(targetOption) || []);
  const originalIds = computed(() => new Set(originalTargets.value.map((option) => option.id)));
  const added = computed(() =>
    selectedTargets.value.filter((option) => targetIds.value.includes(option.id) && !originalIds.value.has(option.id)).map(operationLabel)
  );
  const disabledTargets = computed(() => originalTargets.value.filter((option) => !targetIds.value.includes(option.id)).map(operationLabel));
  const dirty = computed(() => {
    if (mode.value === 'detail') return false;
    if (mode.value === 'create') return sourceType.value !== 'OPERATION' || sourceOperationId.value != null || targetIds.value.length > 0;
    return targetIds.value.length !== originalIds.value.size || targetIds.value.some((id) => !originalIds.value.has(id));
  });

  const [registerForm] = useForm({
    labelWidth: 112,
    schemas: modalFormSchema,
    showActionButtonGroup: false,
    baseColProps: {
      span: 24,
    },
  });
  const [registerModal, { closeModal }] = useModalInner(async (data: { mode: Mode; id?: string }) => {
    generation += 1;
    mode.value = data.mode;
    configId.value = data.id;
    config.value = undefined;
    sourceType.value = 'OPERATION';
    sourceOperationId.value = undefined;
    clearTargets();
    loading.value = false;
    loadFailed.value = false;
    if (mode.value === 'create') {
      await checkReceipt();
    } else {
      await loadDetails();
    }
  });

  function onOpenChange(visible: boolean) {
    if (!visible) generation += 1;
  }

  async function checkReceipt() {
    const request = generation;
    receiptState.value = 'loading';
    try {
      const result = await pageConfigs({
        sourceType: 'RECEIPT',
        pageNo: 1,
        pageSize: 1,
      });
      if (request === generation) receiptState.value = result.total > 0 ? 'configured' : 'available';
    } catch {
      if (request === generation) receiptState.value = 'error';
    }
  }

  /** 以服务端详情重建原目标集合，迟到响应不覆盖其他次打开的弹窗。 */
  async function loadDetails() {
    if (!configId.value) return;
    const request = ++generation;
    loading.value = true;
    loadFailed.value = false;
    try {
      const detail = await getConfig(configId.value);
      if (request !== generation) return;
      config.value = detail;
      sourceType.value = detail.sourceType;
      sourceOperationId.value = detail.sourceOperationId;
      targetIds.value = detail.enabledTargets.map((target) => target.targetOperationId);
      selectedTargets.value = detail.enabledTargets.map(targetOption);
    } catch {
      if (request === generation) loadFailed.value = true;
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  function changeTargets(value: number | number[] | undefined) {
    targetIds.value = Array.isArray(value) ? value : [];
  }

  function clearTargets() {
    targetIds.value = [];
    selectedTargets.value = [];
  }

  /** 来源身份变化后清除旧目标，避免把上一来源的选择提交到新来源。 */
  function changeSourceType(value: SourceType) {
    sourceType.value = value;
    sourceOperationId.value = value === 'RECEIPT' ? 0 : undefined;
    clearTargets();
  }

  function changeSourceOperation(value: number | number[] | undefined) {
    sourceOperationId.value = typeof value === 'number' ? value : undefined;
    clearTargets();
  }

  async function confirmDiscard() {
    if (!dirty.value) return true;
    return (
      (await createConfirmSync({
        title: '放弃未保存的修改？',
        content: '当前选择尚未保存。',
        okText: '放弃修改',
        cancelText: '继续编辑',
      })) === true
    );
  }

  async function canClose() {
    return !saving.value && (await confirmDiscard());
  }

  async function handleReload() {
    if (!saving.value && !loading.value && (await confirmDiscard())) await loadDetails();
  }

  /** 保存完整有效目标集合；清空原有效路径前确认，失败时保留选择。 */
  async function handleSubmit() {
    if (mode.value === 'detail' || !canWrite.value || saving.value || okButtonProps.value.disabled) return;
    const sourceId = sourceOperationId.value;
    if (sourceId == null) {
      createMessage.warning('请选择来源工序');
      return;
    }

    saving.value = true;
    try {
      const enabledTargetOperationIds = [...targetIds.value];
      if (originalIds.value.size > 0 && enabledTargetOperationIds.length === 0) {
        const confirmed = await createConfirmSync({
          title: '停用全部有效路径？',
          content: '该来源的普通钢卷将暂无后续开工资格。',
          okText: '停用并保存',
          cancelText: '继续编辑',
        });
        if (!confirmed) return;
      }
      if (mode.value === 'create') {
        await createConfig({
          sourceType: sourceType.value,
          sourceOperationId: sourceId,
          enabledTargetOperationIds,
        });
      } else if (config.value) {
        await saveConfig(config.value.id, {
          enabledTargetOperationIds,
        });
      }
      createMessage.success('工序流转配置已保存');
      closeModal();
      emit('success');
    } catch {
      // 请求层显示错误，保留选择供用户核对。
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped>
  .flow-section {
    margin-bottom: 16px;
  }

  .flow-source {
    display: grid;
    gap: 8px;
  }

  .flow-section-title {
    margin-bottom: 8px;
    font-weight: 600;
  }

  .flow-review {
    padding: 12px 16px;
    border: 1px solid var(--flow-review-border, #d9d9d9);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }
</style>
