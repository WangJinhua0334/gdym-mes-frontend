import QRCode from 'qrcode';

/** 先打开打印窗口再异步生成二维码，等待图片可用后打印；失败关闭空窗口并向上传递。 */
export async function printCoilLabels(rows: Array<{ coilNo: string; weight: string; labelNumber: string }>) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('请允许打开打印窗口');
  try {
    const labels = await Promise.all(rows.map(async (row) => ({ row, qr: await QRCode.toDataURL(row.coilNo) })));
    const doc = printWindow.document;
    doc.title = '钢卷标签';
    for (const { row, qr } of labels) {
      const card = doc.createElement('section');
      card.style.cssText = 'page-break-after:always;font:16px sans-serif;padding:12px';
      const image = doc.createElement('img');
      image.src = qr;
      image.width = 96;
      await image.decode();
      card.append(image);
      const info = doc.createElement('p');
      info.textContent = `${row.coilNo} · ${row.weight} · ${row.labelNumber}`;
      card.append(info);
      doc.body.append(card);
    }
    printWindow.print();
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
