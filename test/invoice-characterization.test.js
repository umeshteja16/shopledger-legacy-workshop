'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function orderFrom(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 42,
    date: '2026-11-29',
    customer: 'Test Customer',
    paymentMode: 'cash',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice uses the HSN GST slab used for order pricing', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 }];
  var order = orderFrom(items);
  var ledgerFigures = pricing.computeTotals(items, '');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerFigures.taxable, 100);
  assert.equal(ledgerFigures.tax, 5);
  assert.equal(ledgerFigures.total, 105);
  assert.equal(invoiceFigures.tax, 5);
  assert.equal(invoiceFigures.total, 105);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
});

test('invoice GST line uses the same decimal gstRate interpretation as order pricing', function () {
  var items = [{ id: 2, name: 'Rice', hsn: '1006', price: 100, qty: 1, gstRate: 0.05 }];
  var order = orderFrom(items);
  var ledgerFigures = pricing.computeTotals(items, '');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerFigures.tax, 5);
  assert.equal(invoiceFigures.tax, 5);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
});

test('invoice applies percentage coupon discount and post-discount GST like order pricing', function () {
  var items = [{ id: 3, name: 'Rice', hsn: '1006', price: 1000, qty: 1 }];
  var order = orderFrom(items, 'WELCOME');
  var ledgerFigures = pricing.computeTotals(items, 'WELCOME');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerFigures.discount, 50);
  assert.equal(ledgerFigures.tax, 47.5);
  assert.equal(ledgerFigures.total, 997.5);
  assert.equal(invoiceFigures.discount, 50);
  assert.equal(invoiceFigures.tax, 47.5);
  assert.equal(invoiceFigures.total, 997.5);
});

test('invoice retains gross line amounts and calculates tax on the apportioned discount', function () {
  var items = [{ id: 4, name: 'Item', hsn: '1006', price: 100, qty: 2 }];
  var order = orderFrom(items, 'WELCOME');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(invoiceFigures.subtotal, 200);
  assert.equal(invoiceFigures.discount, 10);
  assert.equal(invoiceFigures.rows[0].line, 200);
  assert.equal(invoiceFigures.rows[0].lineTax, 9.5);
  assert.equal(invoiceFigures.total, 199.5);
});

test('rendered invoice agrees with the persisted billed total without a reconciliation warning', function () {
  var items = [{ id: 5, name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var order = orderFrom(items);
  var html = invoice.render(order);

  assert.match(html, /Invoice Total<\/td><td class="r">[^<]*105\.00/);
  assert.doesNotMatch(html, /differs from Order Ledger recorded total/);
});

test('GST reconciliation marks the order totals as matched', function () {
  var order = orderFrom([{ id: 6, name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 42,
    date: '2026-11-29',
    customer: 'Test Customer',
    coupon: '',
    ledgerSubtotal: 100,
    ledgerDiscount: 0,
    ledgerTax: 5,
    ledgerTotal: 105,
    invoiceDiscount: 0,
    invoiceTax: 5,
    invoiceTotal: 105,
    delta: 0,
    matched: true
  });
});

test('invoice figures match billed totals and GST split for HSN-based order pricing', function () {
  var order = orderFrom([{ id: 7, name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, order.subtotal);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.cgst, 2.5);
  assert.equal(figures.sgst, 2.5);
  assert.equal(figures.total, order.total);
  assert.equal(figures.rows[0].gstPercent, 5);
});

