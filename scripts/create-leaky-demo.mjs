#!/usr/bin/env node
/**
 * Generates a synthetic bank statement PDF that looks "redacted" visually
 * (solid black rectangle drawn on top) while still leaking the full account
 * number and email in the underlying PDF text stream.
 */

import fs from 'node:fs';

const contentStream = [
  'BT',
  '/F1 14 Tf',
  '50 750 Td',
  '(DEMO BANK - MONTHLY STATEMENT) Tj',
  '0 -30 Td',
  '/F1 11 Tf',
  '(Account Holder: Jane Doe) Tj',
  '0 -20 Td',
  '(Account Number: 4532-0199-8821-7740) Tj',
  '0 -20 Td',
  '(Routing Number: 021000021) Tj',
  '0 -20 Td',
  '(Email: jane.doe@example.com) Tj',
  '0 -20 Td',
  '(Ending Balance: $12,480.55) Tj',
  'ET',
  // Draw a solid black box directly over the account number line (fake redaction!)
  'q',
  '0 0 0 rg',
  '140 695 160 16 re f',
  'Q',
].join('\n');

const objects = [
  '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
  '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
  '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
  '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'latin1')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
];

let pdf = '%PDF-1.4\n';
const offsets = [0];
for (const obj of objects) {
  offsets.push(Buffer.byteLength(pdf, 'latin1'));
  pdf += obj;
}

const xrefStart = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${objects.length + 1}\n`;
pdf += '0000000000 65535 f \n';
for (let i = 1; i < offsets.length; i++) {
  pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
}
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

fs.writeFileSync('demo-leaky-statement.pdf', pdf, 'latin1');
console.log('Generated demo-leaky-statement.pdf (contains a black box over live selectable text).');
