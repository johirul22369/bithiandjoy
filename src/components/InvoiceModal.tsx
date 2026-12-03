import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { formatBDT, formatDateTime } from '../lib/formatters';
import type { Order } from '../types/ecommerce';

interface InvoiceModalProps {
  order: Order;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ order, onClose }) => {
  const handleDownloadHtml = () => {
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Invoice ${order.orderNumber} - JOY & BITHI</title>
<style>
  body { font-family: Arial, sans-serif; color: #141414; max-width: 780px; margin: 40px auto; padding: 24px; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #C6A25A; padding-bottom: 16px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th, td { border-bottom: 1px solid #e5dec9; padding: 10px 8px; text-align: left; font-size: 13px; }
  .num { text-align: right; }
  .totals { width: 280px; margin-left: auto; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 5px 0; }
  .grand { font-weight: bold; font-size: 16px; border-top: 2px solid #141414; margin-top: 6px; padding-top: 8px; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1 style="margin:0;letter-spacing:2px;">JOY &amp; BITHI</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#7A6332;">A Brand Made With Love · joyandbithi.com</p>
    </div>
    <div style="text-align:right;font-size:12px;">
      <strong>INVOICE #${order.orderNumber}</strong><br/>
      Date: ${formatDateTime(order.createdAt)}<br/>
      Status: ${order.status}<br/>
      Payment: ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})${
        order.gatewayTransactionId ? `<br/>TrxID: ${order.gatewayTransactionId}` : ''
      }
    </div>
  </div>
  <div style="font-size:13px;margin-bottom:20px;">
    <strong>Billed &amp; Shipped To:</strong><br/>
    ${order.customerName} · ${order.mobile}<br/>
    ${order.address}, ${order.upazila}, ${order.district}, Bangladesh
  </div>
  <table>
    <thead><tr><th>Item</th><th>Variant</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>
    <tbody>
      ${order.items
        .map(
          (i) =>
            `<tr><td>${i.title} (${i.sku})</td><td>${i.size} / ${i.color}</td><td class="num">${i.quantity}</td><td class="num">${formatBDT(i.unitPrice)}</td><td class="num">${formatBDT(i.unitPrice * i.quantity)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>${formatBDT(order.subtotal)}</span></div>
    <div><span>Discount</span><span>-${formatBDT(order.discountAmount)}</span></div>
    <div><span>Delivery (${order.district})</span><span>${formatBDT(order.deliveryCharge)}</span></div>
    <div class="grand"><span>Total Payable (BDT)</span><span>${formatBDT(order.totalAmount)}</span></div>
  </div>
  <p style="margin-top:36px;font-size:11px;color:#666;">Support: WhatsApp +8801334643732 · Telegram @BDT588 · Email asjoy22369@gmail.com</p>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Invoice-${order.orderNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 overflow-y-auto">
      <div className="bg-white rounded-xl max-w-3xl w-full border border-[#E5DEC9] shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 bg-[#FAF8F4] border-b border-[#E5DEC9] flex items-center justify-between no-print">
          <h3 className="font-display text-xl font-semibold text-[#141414]">
            Tax &amp; Order Invoice · {order.orderNumber}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E5DEC9] rounded-lg hover:border-[#141414]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#141414] text-white rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 text-[#525252] hover:text-[#141414]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6 text-sm text-[#141414]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E5DEC9]">
            <BrandLogo variant="light" />
            <div className="sm:text-right text-xs space-y-1">
              <p className="font-mono font-semibold text-sm">{order.orderNumber}</p>
              <p className="text-[#6B665C]">Issued: {formatDateTime(order.createdAt)}</p>
              <p className="text-[#6B665C]">Order Status: {order.status}</p>
              <p className="text-[#6B665C]">
                Payment: {order.paymentMethod.toUpperCase()} ({order.paymentStatus})
              </p>
              {order.gatewayTransactionId && (
                <p className="text-[#6B665C] font-mono">TrxID: {order.gatewayTransactionId}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div>
              <p className="uppercase tracking-wider text-[#7A6332] font-semibold mb-1">Customer &amp; Delivery</p>
              <p className="font-semibold text-sm">{order.customerName}</p>
              <p className="text-[#4A463E] mt-0.5 tabular-nums">{order.mobile}</p>
              {order.email && <p className="text-[#4A463E]">{order.email}</p>}
              <p className="text-[#4A463E] mt-1">
                {order.address}, {order.upazila}, {order.district}, Bangladesh
              </p>
            </div>
            <div className="sm:text-right">
              <p className="uppercase tracking-wider text-[#7A6332] font-semibold mb-1">Merchant Details</p>
              <p className="font-semibold">JOY &amp; BITHI</p>
              <p className="text-[#4A463E]">Dhaka, Bangladesh · joyandbithi.com</p>
              <p className="text-[#4A463E]">WhatsApp: +8801334643732 · Telegram: @BDT588</p>
              <p className="text-[#4A463E]">asjoy22369@gmail.com</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-y border-[#E5DEC9] text-[#7A6332]">
                  <th className="py-2.5 text-left">Item</th>
                  <th className="py-2.5 text-left">Variant</th>
                  <th className="py-2.5 text-right">Qty</th>
                  <th className="py-2.5 text-right">Unit</th>
                  <th className="py-2.5 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EDE2]">
                {order.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="py-3">
                      <p className="font-medium text-[#141414]">{item.title}</p>
                      <p className="text-[11px] text-[#6B665C] font-mono">{item.sku}</p>
                    </td>
                    <td className="py-3 text-[#4A463E]">
                      {item.size} / {item.color}
                    </td>
                    <td className="py-3 text-right">{item.quantity}</td>
                    <td className="py-3 text-right">{formatBDT(item.unitPrice)}</td>
                    <td className="py-3 text-right font-medium">{formatBDT(item.unitPrice * item.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-full sm:w-72 space-y-2 text-xs tabular-nums">
              <div className="flex justify-between text-[#4A463E]">
                <span>Subtotal</span>
                <span>{formatBDT(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-[#166534]">
                  <span>Coupon ({order.couponCode || 'Discount'})</span>
                  <span>-{formatBDT(order.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#4A463E]">
                <span>Delivery ({order.district})</span>
                <span>{order.deliveryCharge === 0 ? 'Free' : formatBDT(order.deliveryCharge)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold pt-2 border-t border-[#141414]">
                <span>Total (BDT)</span>
                <span>{formatBDT(order.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
