import { defHttp } from '/@/utils/http/axios';

const baseUrl = '/mes/coil-flow-config';

export type SourceType = 'RECEIPT' | 'OPERATION';

export interface PageResult<T> {
  records: T[];
  total: number;
}

export interface OperationOption {
  id: number;
  operationNumber?: string;
  operationName: string;
}

export interface FlowTarget {
  id: string;
  targetOperationId: number;
  targetOperationNumber?: string;
  targetOperationName?: string;
  enabled: boolean;
  available: boolean;
}

/** 来源配置及其全部目标；enabledTargets 是当前启用关系，available 表示主数据可用性。 */
export interface FlowConfig {
  id: string;
  sourceType: SourceType;
  sourceOperationId: number; // RECEIPT 来源固定为 0，OPERATION 来源为同组织工序 ID
  sourceOperationNumber?: string;
  sourceOperationName: string;
  sourceAvailable: boolean;
  targets: FlowTarget[];
  enabledTargets: FlowTarget[];
  enabledTargetCount: number;
  hasEnabledTarget: boolean;
  creator: string;
  createdDate: string;
  modifier?: string;
  modifiedDate?: string;
}

interface ConfigQuery {
  pageNo?: number;
  pageSize?: number;
  sourceKeyword?: string;
  targetOperationId?: number;
  sourceType?: SourceType;
  hasEnabledTarget?: boolean;
}

interface OptionQuery {
  pageNo: number;
  pageSize: number;
  keyword?: string;
  purpose?: 'SOURCE' | 'TARGET';
  sourceType?: SourceType;
  sourceOperationId?: number;
}

interface CreateConfig {
  sourceType: SourceType;
  sourceOperationId: number;
  enabledTargetOperationIds: number[];
}

/** 提交完整有效目标集合；空数组表示停用该来源的全部路径。 */
interface SaveConfig {
  enabledTargetOperationIds: number[];
}

export function pageConfigs(params: ConfigQuery) {
  const { pageNo, pageSize, sourceKeyword, targetOperationId, sourceType, hasEnabledTarget } = params;
  return defHttp.get<PageResult<FlowConfig>>({
    url: baseUrl,
    params: {
      pageNo,
      pageSize,
      sourceKeyword: sourceKeyword?.trim() || undefined,
      targetOperationId,
      sourceType,
      hasEnabledTarget,
    },
  });
}

export function getConfig(id: string) {
  return defHttp.get<FlowConfig>({
    url: baseUrl + '/' + encodeURIComponent(id),
  });
}

export function createConfig(params: CreateConfig) {
  return defHttp.post<FlowConfig>({
    url: baseUrl,
    params,
  });
}

/** 整体保存有效目标集合；两人同时保存时后保存的覆盖先保存的。 */
export function saveConfig(id: string, params: SaveConfig) {
  return defHttp.put<FlowConfig>({
    url: baseUrl + '/' + encodeURIComponent(id),
    params,
  });
}

export function pageOperationOptions(params: OptionQuery) {
  return defHttp.get<PageResult<OperationOption>>({
    url: baseUrl + '/operation-options',
    params,
  });
}
