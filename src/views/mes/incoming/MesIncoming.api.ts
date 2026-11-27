import { defHttp } from '/@/utils/http/axios';

// 来料单接口
enum Api {
  save = '/etl/receiptMaterial/exportPurchaseReceiptBillAfterInsertDb',
  edit = '/incoming/mesIncoming/edit',
}

/**
 * 保存或更新普通收货；新增接口接收 MaterialReceiptBatchCommand。
 * 新增成功仅表示本地单据及钢卷节点已登记，ERP 采购入库通过信箱异步处理。
 */
export const saveOrUpdate = (params, isUpdate) => {
  const url = isUpdate ? Api.edit : Api.save;
  return defHttp.post<ReceiptResult>({ url, data: params });
};

/** 本批收货的本地登记结果；明细按原请求顺序返回。 */
export interface ReceiptResult {
  receiptBillId: string;
  postedAt: string; // 系统记账时间，区别于用户填写的收货业务日期
  items: Array<{
    receiptDetailId: string;
    coilNodeId: string;
    flowCardId: string;
    originalCoilNumber: string;
    internalCoilNumber: string;
    labelNumber: string;
    weight: string; // 十进制重量字符串，单位由本行 unitId 指定
    unitId: string;
  }>;
  // PENDING 是消息入队状态，后续进展需查询 ERP 信箱。
  erpMessages: Array<{ outboxId: string; bizType: 'PURCHASE_RECEIPT'; status: 'PENDING' }>;
}
