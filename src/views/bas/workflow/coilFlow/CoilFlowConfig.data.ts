import type { BasicColumn, FormSchema } from '/@/components/Table';
import type { FlowTarget, OperationOption } from './CoilFlowConfig.api';

export const permissions = {
  list: 'mes:coil_flow_config:list',
  add: 'mes:coil_flow_config:add',
  edit: 'mes:coil_flow_config:edit',
};

export const sourceOptions = [
  {
    label: '工序',
    value: 'OPERATION',
  },
  {
    label: '采购收货',
    value: 'RECEIPT',
  },
];

export function operationLabel(operation: OperationOption) {
  return [operation.operationNumber, operation.operationName].filter(Boolean).join(' ');
}

export function targetOption(target: FlowTarget): OperationOption {
  return {
    id: target.targetOperationId,
    operationNumber: target.targetOperationNumber,
    operationName: target.available ? target.targetOperationName || '' : '工序不可用',
  };
}

export const columns: BasicColumn[] = [
  {
    title: '来源类型',
    dataIndex: 'sourceType',
    width: 100,
  },
  {
    title: '来源工序',
    dataIndex: 'sourceOperationName',
    width: 180,
  },
  {
    title: '允许进入工序',
    dataIndex: 'enabledTargets',
    align: 'left',
  },
  {
    title: '有效路径数',
    dataIndex: 'enabledTargetCount',
    width: 110,
  },
  {
    title: '路径状态',
    dataIndex: 'hasEnabledTarget',
    width: 135,
  },
  {
    title: '最后修改人',
    dataIndex: 'modifier',
    width: 130,
  },
  {
    title: '最后修改时间',
    dataIndex: 'modifiedDate',
    width: 195,
  },
  {
    title: '创建人',
    dataIndex: 'creator',
    width: 120,
    defaultHidden: true,
  },
  {
    title: '创建时间',
    dataIndex: 'createdDate',
    width: 195,
    defaultHidden: true,
  },
];

export const searchFormSchema: FormSchema[] = [
  {
    label: '来源工序',
    field: 'sourceKeyword',
    component: 'Input',
    componentProps: {
      allowClear: true,
      maxlength: 100,
      placeholder: '输入工序编码或名称',
    },
  },
  {
    label: '允许进入工序',
    field: 'targetOperationId',
    component: 'Select',
    slot: 'targetOperation',
  },
  {
    label: '来源类型',
    field: 'sourceType',
    component: 'Select',
    componentProps: {
      allowClear: true,
      placeholder: '全部',
      options: sourceOptions,
    },
  },
  {
    label: '路径状态',
    field: 'hasEnabledTarget',
    component: 'Select',
    componentProps: {
      allowClear: true,
      placeholder: '全部',
      options: [
        {
          label: '有有效路径',
          value: 'true',
        },
        {
          label: '无有效路径',
          value: 'false',
        },
      ],
    },
  },
];

export const modalFormSchema: FormSchema[] = [
  {
    label: '配置来源',
    field: 'source',
    component: 'Input',
    slot: 'source',
  },
  {
    label: '允许进入工序',
    field: 'targets',
    component: 'Select',
    slot: 'targets',
  },
];
