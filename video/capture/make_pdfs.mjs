// Demo PDFs for the film's Files scenes, printed by Chrome from small HTML pages (no personal data).
// usage (from client/, which has Playwright installed): node ../video/capture/make_pdfs.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('playwright');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'demo-files', 'pdf');
const css = `
  @page { size: A4; margin: 22mm 20mm; }
  body { font: 11pt/1.55 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #17171c; }
  h1 { font: 600 26pt/1.1 Georgia, serif; letter-spacing: -0.01em; margin: 0 0 4mm; }
  h2 { font-size: 12pt; margin: 9mm 0 2mm; color: #15803d; text-transform: uppercase; letter-spacing: .08em; }
  .muted { color: #6b6b73; } table { width: 100%; border-collapse: collapse; margin-top: 4mm; }
  td, th { padding: 2.4mm 2mm; border-bottom: 1px solid #e4e4e7; text-align: left; } th { font-size: 9pt; color: #6b6b73; text-transform: uppercase; letter-spacing: .06em; }
  .right { text-align: right; } .total td { font-weight: 700; border-bottom: 0; } .tag { display: inline-block; padding: 1mm 3mm; border-radius: 99px; background: #dcfce7; color: #166534; font-size: 9pt; }
  .bar { height: 5mm; border-radius: 3mm; background: linear-gradient(90deg,#15803d,#4ade80); }
`;
const docs = {
	'Product roadmap 2027.pdf': `<h1>Product roadmap 2027</h1><p class="muted">YouNode · open-source personal server · draft</p>
	<h2>Q1 · Launch</h2><ul><li>v1.0 release and launch film</li><li>Hand-over restart: deploys without downtime</li><li>One-time share links for folders</li></ul>
	<h2>Q2 · Reach</h2><ul><li>Background sync for phone photos</li><li>Battery and temperature in the device brief</li></ul>
	<h2>Q3 · Agents</h2><ul><li>Scheduled agent tasks</li><li>Offline voice notes, transcribed on the device</li></ul>
	<h2>Progress</h2><table><tr><th>Track</th><th style="width:60%">Status</th></tr>
	<tr><td>Core server</td><td><div class="bar" style="width:92%"></div></td></tr><tr><td>Agent</td><td><div class="bar" style="width:70%"></div></td></tr><tr><td>Hosting</td><td><div class="bar" style="width:64%"></div></td></tr></table>`,
	'Invoice 1042.pdf': `<h1>Invoice 1042</h1><p class="muted">Issued 1 December 2026 · Due 31 December 2026 <span class="tag">Paid</span></p>
	<table><tr><th>Item</th><th class="right">Qty</th><th class="right">Amount</th></tr>
	<tr><td>Website redesign</td><td class="right">1</td><td class="right">₹45,000</td></tr><tr><td>Hosting setup</td><td class="right">1</td><td class="right">₹8,000</td></tr>
	<tr><td>Maintenance (monthly)</td><td class="right">3</td><td class="right">₹12,000</td></tr><tr class="total"><td>Total</td><td></td><td class="right">₹65,000</td></tr></table>`,
	'Lease agreement.pdf': `<h1>Lease agreement</h1><p class="muted">Sample document for the YouNode demo</p>
	<h2>1. Term</h2><p>The term begins on 1 January 2026 and runs for eleven months.</p><h2>2. Rent</h2><p>Rent is payable monthly in advance, on or before the fifth day of each month.</p>
	<h2>3. Maintenance</h2><p>Routine maintenance is the tenant's responsibility; structural repairs remain with the owner.</p>`,
	'Tax summary 2026.pdf': `<h1>Tax summary 2026</h1><p class="muted">Sample figures for the YouNode demo</p>
	<table><tr><th>Category</th><th class="right">Amount</th></tr><tr><td>Income</td><td class="right">₹14,20,000</td></tr><tr><td>Deductions</td><td class="right">₹2,10,000</td></tr>
	<tr><td>Taxable income</td><td class="right">₹12,10,000</td></tr><tr class="total"><td>Tax paid</td><td class="right">₹1,48,200</td></tr></table>`,
};
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const [name, body] of Object.entries(docs)) {
	await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`);
	await page.pdf({ path: path.join(out, name), format: 'A4', printBackground: true });
	console.log('wrote', name);
}
await browser.close();
