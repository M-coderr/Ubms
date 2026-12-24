// Printable invoice. Always pass the saved bill, not its order: the order has
// other dates, amounts and no bill number.
window.uBMS = window.uBMS || {};

function InvoiceModal({ order, isOffice = false, onClose }) {
  // Company Settings, read fresh each time a bill is opened
  const [company, setCompany] = React.useState(null);
  const [companyError, setCompanyError] = React.useState('');
  React.useEffect(() => {
    let open = true;
    window.uBMS.api('GET', '/api/company')
      .then(c => { if (open) setCompany(c); })
      .catch(() => { if (open) setCompanyError('Could not load your company details, so this bill cannot be printed yet. Close it and try again.'); });
    return () => { open = false; };
  }, []);
  if (!order) return null;

  const co = company || {};
  const missing = company ? [['name', 'name'], ['address', 'address'], ['phone', 'phone'], ['email', 'email'], ['gstin', 'GSTIN']].filter(([k]) => !co[k]).map(([, l]) => l) : [];

  const formatCurrency = window.uBMS.formatCurrency;
  const formatDate = window.uBMS.formatDate;
  const getCustomerFacingOrderId = window.uBMS.getCustomerFacingOrderId || ((id) => id);
  const orderRefText = getCustomerFacingOrderId(order.orderId || order.customerOrderId || (order.id && !order.id.startsWith('INV-') ? order.id : ''));

  // Bills keep it in `status`
  const payStatus = ['paid', 'partial'].includes(order.status) ? order.status : order.paymentStatus;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in no-print-bg">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col">
        
        {/* Modal Controls Bar (Hidden in Print) */}
        <div className="no-print p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center space-x-2 text-xs text-slate-600">
            <span className="font-bold text-slate-900">Commercial Invoice &amp; Receipt</span>
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={handlePrint}
              disabled={!company}
              className="bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-xs px-4 py-2 rounded-xl flex items-center space-x-1.5 shadow-xs transition-colors"
            >
              <span>Print / Save as PDF</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center text-sm font-bold transition-colors"
            >
              &times;
            </button>
          </div>
        </div>

        {companyError && <div role="alert" className="no-print px-4 py-2 text-xs text-rose-700 bg-rose-50 border-b border-rose-200">{companyError}</div>}
        {isOffice && missing.length > 0 && (
          <div className="no-print px-4 py-2 text-xs text-amber-800 bg-amber-50 border-b border-amber-200">
            Not printed because it is empty in Company &amp; Rates: <b>{missing.join(', ')}</b>.
          </div>
        )}

        {/* Printable Document Sheet */}
        <div id="printable-invoice" className="p-8 sm:p-10 bg-white text-slate-900 space-y-6">
          
          {/* Invoice Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start pb-6 border-b-2 border-slate-900 gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-2xl font-black tracking-tight text-slate-900">{co.name}</span>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {co.address && <span className="block whitespace-pre-line">{co.address}</span>}
                {co.gstin && <span className="block">GSTIN: <strong>{co.gstin}</strong></span>}
                {(co.email || co.phone) && <span className="block">{[co.email, co.phone].filter(Boolean).join(' • ')}</span>}
              </p>
            </div>

            <div className="sm:text-right">
              <h2 className="text-2xl font-black uppercase text-slate-900">INVOICE</h2>
              <div className="text-sm font-bold text-slate-900 font-mono mt-1">{order.id && order.id.startsWith('INV-') ? order.id : `INV-${orderRefText || '2026'}`}</div>
              {orderRefText && (
                <div className="text-xs font-mono font-bold text-slate-700 mt-0.5">
                  Order Ref: <span className="text-slate-900 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">{orderRefText}</span>
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1">Date: {formatDate(order.issueDate || order.createdAt)}</div>
              {(order.dueDate || order.expectedDelivery) && <div className="text-xs text-slate-500">Due: {formatDate(order.dueDate || order.expectedDelivery)}</div>}
            </div>
          </div>

          {/* Client & Order Info */}
          <div className="grid grid-cols-2 gap-6 text-xs pb-4 border-b border-slate-200">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Billed To
              </span>
              <div className="font-bold text-sm text-slate-900">{order.customerName}</div>
              <div className="text-slate-700 font-medium">{order.customerCompany}</div>
              <div className="text-slate-600 mt-1">{order.customerEmail}</div>
              <div className="text-slate-600">{order.customerPhone}</div>
            </div>

            <div>
              {order.shippingAddress ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Ship To Address
                  </span>
                  <p className="text-slate-700 leading-relaxed font-medium">
                    {order.shippingAddress}
                  </p>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Manufacturing Reference
                  </span>
                  <p className="text-slate-700 leading-relaxed font-medium">
                    {orderRefText ? `Order: ${orderRefText}` : 'Direct Manufacturing Order'}
                  </p>
                </>
              )}
              <div className="mt-2 text-[11px] text-slate-500">
                <strong>Status:</strong> {['paid', 'partial', 'unpaid', 'draft'].includes(order.status) ? window.uBMS.invoiceStatusLabel(order) : window.uBMS.orderStageLabel(order)}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b-2 border-slate-300 text-slate-500 text-[10px] uppercase tracking-wider">
                <th className="py-2.5">#</th>
                <th className="py-2.5">Description of Goods / Services</th>
                <th className="py-2.5 text-center">Qty</th>
                <th className="py-2.5 text-right">Unit Rate</th>
                <th className="py-2.5 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(order.items || []).map((item, idx) => (
                <tr key={idx} className="py-2.5">
                  <td className="py-2.5 text-slate-400">{idx + 1}</td>
                  <td className="py-2.5">
                    <div className="flex items-center space-x-2.5">
                      {item.image && (
                        <img src={item.image} alt={item.type || 'Item'} className="w-8 h-8 object-cover rounded border border-slate-300" />
                      )}
                      <div>
                        <span className="font-bold text-slate-900 font-mono tracking-wide">{item.itemCode || item.name}</span>
                        {item.brandName && (
                          <div className="text-[10px] text-slate-500">
                            Brand: <strong>{item.brandName}</strong> &bull; {item.type} ({item.material})
                          </div>
                        )}
                        {(item.dori || item.plastic) && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {item.dori && <span className="mr-2">Dori: <strong>{item.dori}</strong></span>}
                            {item.plastic && <span>Plastic: <strong>{item.plastic}</strong></span>}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 text-center font-mono font-medium">{item.quantity}</td>
                  <td className="py-2.5 text-right font-mono">{formatCurrency(item.unitPrice)}</td>
                  <td className="py-2.5 text-right font-mono font-bold text-slate-900">
                    {formatCurrency(item.total || item.quantity * item.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals Calculation (NO TAXES) */}
          <div className="flex justify-between items-start pt-4 border-t-2 border-slate-300">
            <div className="text-xs text-slate-500 max-w-xs">
              <span className="font-bold text-slate-700 block mb-1">Payment Status:</span>
              <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                payStatus === 'paid' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}>
                {payStatus === 'paid' ? 'Paid in Full' : payStatus === 'partial' ? 'Partly Paid' : 'Awaiting Payment'}
              </span>
              <p className="mt-3 text-[10px] text-slate-500 leading-normal">
                Standard terms: Goods manufactured against approved order specifications. Subject to Ahmedabad jurisdiction.
              </p>
            </div>

            <div className="w-64 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(order.subtotal || order.total)}</span>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono">&minus;{formatCurrency(order.discount)}</span>
                </div>
              )}
              {order.tax > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST{Number(order.taxRate) > 0 ? ` @ ${Number(order.taxRate)}%` : ' / Tax'}</span>
                  <span className="font-mono">{formatCurrency(order.tax)}</span>
                </div>
              )}
              {order.shipping > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Shipping Charges</span>
                  <span className="font-mono">{formatCurrency(order.shipping)}</span>
                </div>
              )}
              <div style={{ display: 'none' }}>
              </div>
              <div className="flex justify-between text-sm font-black text-slate-900 pt-2 border-t-2 border-slate-900">
                <span>Total Amount</span>
                <span className="font-mono text-slate-900">{formatCurrency(order.total)}</span>
              </div>
              {String(order.id || '').startsWith('INV-') && Number(order.paidAmount) > 0 && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>Amount Received</span>
                    <span className="font-mono">{formatCurrency(order.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-bold text-slate-900">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatCurrency(order.balanceDue)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Footer Signatory */}
          <div className="pt-8 border-t border-slate-200 flex justify-between items-end text-[11px] text-slate-500">
            <div>
              Generated electronically by <strong>uBMS OMS System</strong>.
            </div>
            <div className="text-right">
              <div className="font-bold text-slate-800">For {co.name}</div>
              <div className="mt-6 text-[10px] text-slate-400">Authorized Signatory</div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

window.uBMS.InvoiceModal = InvoiceModal;
