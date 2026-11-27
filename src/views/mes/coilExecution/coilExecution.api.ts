import { defHttp } from '/@/utils/http/axios';

/** 可开工节点；节点身份用于提交，卷号仅用于展示及扫码。 */
export interface StartCandidate {
  coilNodeId: string;
  coilNo: string;
  flowCardId: string;
  materialId: string;
  materialNumber: string;
  materialName: string;
  modelNumber: string;
  weight: string;
  status: 'READY' | 'WAIT_REWORK';
  qualityReport?: string;
  lastPostedAt: string;
}

/** 可继续提交产出的加工候选；剩余重量以服务端最新进度为准。 */
export interface EndCandidate {
  processId: string;
  coilNo: string;
  materialNumber: string;
  materialName: string;
  modelNumber: string;
  sourceWeight: string;
  remainingWeight: string;
  sourceWarehouseId: string;
  sourceWarehouseAreaId?: string;
}

/** 本批完工明细；未加工退料的物料及落仓由服务端从投入快照继承。 */
export interface OutputItem {
  completionType: 'IN_STOCK' | 'REWORK' | 'RETURN_UNPROCESSED';
  weight: string;
  materialId?: string;
  targetWarehouseId?: string;
  targetWarehouseAreaId?: string;
  reworkOperationId?: number;
  customerCode?: string;
  qualityReport?: string;
}

export interface Output extends OutputItem {
  coilNodeId: string;
  coilNo: string;
  labelNumber: string;
  creator: string;
  postedAt: string;
}

/** 本地记账成功结果；返回不表示 ERP 信箱已投递成功。 */
export interface ExecutionResult {
  processId: string;
  completed: boolean;
  submittedWeight: string;
  remainingWeight: string;
  outputs: Output[];
}

/** 同一次加工的累计进度，submittedProducts 包含此前各批已提交产出。 */
export interface EndProgress extends Omit<ExecutionResult, 'outputs'> {
  sourceWeight: string;
  submittedProducts: Output[];
}

const base = '/mes/production';
export const startCandidates = (operationNumber: string, coilNo = '', pageNo = 1) =>
  defHttp.get<{ records: StartCandidate[]; pages: number }>({ url: base + '/start-candidates', params: { operationNumber, coilNo, pageNo } });

export const scanStart = (operationNumber: string, coilNo: string) =>
  defHttp.get<StartCandidate | null>({ url: base + '/start-candidates/by-coil-no', params: { operationNumber, coilNo } });

export const endCandidates = (operationNumber: string, coilNo = '', pageNo = 1) =>
  defHttp.get<{ records: EndCandidate[]; pages: number }>({ url: base + '/end-candidates', params: { operationNumber, coilNo, pageNo } });

export const endProgress = (processId: string) => defHttp.get<EndProgress>({ url: base + '/end-progress', params: { processId } });

/** 截去小数点后三位以后的输入；不做浮点运算，合法性由提交校验处理。 */
export function truncateWeight(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/^(\d+\.\d{3})\d+$/, '$1');
}

/** 提交开工或完工；不生成提交号，重复提交由操作员核对。 */
async function submit(kind: 'start' | 'end', command: Record<string, unknown>) {
  const response = await defHttp.post<{ success: boolean; message?: string; result?: ExecutionResult }>(
    { url: base + '/' + kind, data: command },
    { isTransformResponse: false }
  );
  if (!response?.success || !response.result) throw new Error(response?.message || '提交失败');
  return response.result;
}

export const submitStart = (
  operationNumber: string,
  candidate: StartCandidate,
  values: { weight: unknown; startTime: string; equipmentId?: string }
) =>
  submit('start', {
    operationNumber,
    coilNodeId: candidate.coilNodeId,
    weight: truncateWeight(values.weight),
    startTime: values.startTime,
    equipmentId: values.equipmentId,
  });

export const submitEnd = (processId: string, items: OutputItem[], endTime?: string) =>
  submit('end', {
    processId,
    endTime,
    items: items.map((item) => ({ ...item, weight: truncateWeight(item.weight) })),
  });
