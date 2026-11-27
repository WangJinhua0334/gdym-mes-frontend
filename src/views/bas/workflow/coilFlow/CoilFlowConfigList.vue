<template>
  <div>
    <BasicTable :immediate="false" @register="registerTable">
      <template #form-targetOperation="{ model, field }">
        <CoilFlowOperationSelect v-model="model[field]" />
      </template>
      <template #tableTitle>
        <a-button v-auth="permissions.add" type="primary" preIcon="ant-design:plus-outlined" @click="openModal(true, { mode: 'create' })">
          新增来源配置
        </a-button>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'sourceType'">{{ record.sourceType === 'RECEIPT' ? '采购收货' : '工序' }}</template>
        <template v-else-if="column.dataIndex === 'sourceOperationName'">
          <a-tag v-if="!record.sourceAvailable" color="error">来源不可用</a-tag>
          <span v-else>{{ [record.sourceOperationNumber, record.sourceOperationName].filter(Boolean).join(' ') }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'enabledTargets'">
          <a-space v-if="record.enabledTargets.length" wrap :size="[4, 4]">
            <a-tag v-for="target in record.enabledTargets" :key="target.id" :color="target.available ? 'blue' : 'error'" class="flow-tag">
              {{ operationLabel(targetOption(target)) }}
            </a-tag>
          </a-space>
          <a-typography-text v-else type="secondary">暂无有效路径</a-typography-text>
        </template>
        <template v-else-if="column.dataIndex === 'hasEnabledTarget'">
          <a-badge :status="record.hasEnabledTarget ? 'success' : 'default'" :text="record.hasEnabledTarget ? '有有效路径' : '无有效路径'" />
        </template>
        <template v-else-if="column.dataIndex === 'modifier' || column.dataIndex === 'modifiedDate'">{{ record[column.dataIndex] || '—' }}</template>
      </template>
      <template #action="{ record }">
        <TableAction :actions="actions(record.id)" />
      </template>
    </BasicTable>
    <CoilFlowConfigModal @register="registerModal" @success="reload()" />
  </div>
</template>

<script setup lang="ts" name="CoilFlowConfigList">
  import { nextTick, onMounted } from 'vue';
  import { BasicTable, TableAction } from '/@/components/Table';
  import { useModal } from '/@/components/Modal';
  import { useListPage } from '/@/hooks/system/useListPage';
  import CoilFlowConfigModal from './components/CoilFlowConfigModal.vue';
  import CoilFlowOperationSelect from './components/CoilFlowOperationSelect.vue';
  import { pageConfigs } from './CoilFlowConfig.api';
  import { columns, operationLabel, permissions, searchFormSchema, targetOption } from './CoilFlowConfig.data';

  const [registerModal, { openModal }] = useModal();
  const { tableContext } = useListPage({
    tableProps: {
      title: '工序流转配置',
      api: pageConfigs,
      columns,
      canResize: false,
      clickToRowSelect: false,
      formConfig: {
        schemas: searchFormSchema,
        autoSubmitOnEnter: true,
        showAdvancedButton: true,
        autoAdvancedCol: 2,
        baseColProps: {
          xs: 24,
          sm: 12,
          md: 8,
          lg: 8,
          xl: 8,
          xxl: 8,
        },
        actionColOptions: {
          xs: 24,
          sm: 24,
          md: 8,
          lg: 8,
          xl: 8,
          xxl: 8,
          style: {
            textAlign: 'right',
          },
        },
      },
      actionColumn: {
        width: 130,
      },
      beforeFetch(params) {
        if (params.hasEnabledTarget != null && params.hasEnabledTarget !== '') {
          params.hasEnabledTarget = params.hasEnabledTarget === 'true' || params.hasEnabledTarget === true;
        } else {
          delete params.hasEnabledTarget;
        }
      },
    },
  });
  const [registerTable, { reload }] = tableContext;

  onMounted(async () => {
    await nextTick();
    await reload();
  });

  function actions(id: string) {
    return [
      {
        label: '编辑',
        auth: permissions.edit,
        onClick: () =>
          openModal(true, {
            mode: 'edit',
            id,
          }),
      },
      {
        label: '详情',
        auth: permissions.list,
        onClick: () =>
          openModal(true, {
            mode: 'detail',
            id,
          }),
      },
    ];
  }
</script>

<style scoped>
  .flow-tag {
    margin-inline-end: 0;
  }
</style>
