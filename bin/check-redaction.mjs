#!/usr/bin/env node
/**
 * pdf-redaction-leak-checker
 * Zero-dependency CLI to inspect whether a "redacted" PDF still exposes
 * selectable text, dark overlay rectangles, or sensitive financial patterns.
 *
 * Online browser-local version (0 KB uploaded):
 * https://redactstatement.com/pdf-redaction-checker/
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PATTERNS = [
  { name: 'IBAN', regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g },
  { name: 'SSN / Tax ID', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { name: 'Card / Long Account Number', regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g },
  { name: 'Bank Account / Routing (8-17 digits)', regex: /\b\d{8,17}\b/g },
  { name: 'Email Address', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
];

function maskValue(raw) {
  const clean = raw.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 2)}${'*'.repeat(Math.min(clean.length - 4, 8))}${clean.slice(-2)}`;
}

function extractStreams(buf) {
  const streams = [];
  const streamToken = Buffer.from('stream');
  const endToken = Buffer.from('endstream');
  let offset = 0;

  while (offset < buf.length) {
    const startIdx = buf.indexOf(streamToken, offset);
    if (startIdx === -1) break;
    let dataStart = startIdx + streamToken.length;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a || buf[dataStart] === 0x0d) dataStart += 1;

    const endIdx = buf.indexOf(endToken, dataStart);
    if (endIdx === -1) break;

    const rawSlice = buf.subarray(dataStart, endIdx);
    const dictSlice = buf.subarray(Math.max(0, startIdx - 256), startIdx).toString('latin1');
    const isFlate = /\/FlateDecode\b/.test(dictSlice);

    if (isFlate) {
      try {
        streams.push(zlib.inflateSync(rawSlice).toString('latin1'));
      } catch {
        try {
          streams.push(zlib.inflateRawSync(rawSlice).toString('latin1'));
        } catch {
          // Skip streams with non-standard predictors or filters
        }
      }
    } else {
      streams.push(rawSlice.toString('latin1'));
    }

    offset = endIdx + endToken.length;
  }
  return streams;
}

function extractTextFromContentStream(content) {
  const chunks = [];
  const btBlocks = content.match(/BT[\s\S]*?ET/g) || [];
  for (const block of btBlocks) {
    // Match literal strings (...) including escaped parens
    const literals = block.match(/\((?:\\.|[^\\()])*\)/g) || [];
    for (const lit of literals) {
      const inner = lit
        .slice(1, -1)
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\n/g, ' ')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ');
      if (inner.trim()) chunks.push(inner);
    }
  }
  return chunks.join(' ');
}

function countDarkOverlayRects(content) {
  // Detects filled rectangles preceded by near-black fill color (0 0 0 rg or 0 g)
  const regex = /(?:0(?:\.0+)?\s+0(?:\.0+)?\s+0(?:\.0+)?\s+rg|0(?:\.0+)?\s+g)[\s\S]{0,120}?\bre\s+f\*?/g;
  const matches = content.match(regex) || [];
  return matches.length;
}

function inspectPdf(filePath) {
  const buf = fs.readFileSync(filePath);
  const header = buf.subarray(0, 8).toString('latin1');
  if (!header.startsWith('%PDF-')) {
    throw new Error(`Not a valid PDF file: ${filePath}`);
  }

  const rawText = buf.toString('latin1');
  const pageMatches = rawText.match(/\/Type\s*\/Page\b(?!s)/g) || [];
  const annotMatches = rawText.match(/\/Subtype\s*\/(?:Square|Redact|Highlight|FreeText|Ink)\b/g) || [];
  const streams = extractStreams(buf);

  let extractedText = '';
  let darkOverlayRects = 0;

  for (const s of streams) {
    extractedText += ' ' + extractTextFromContentStream(s);
    darkOverlayRects += countDarkOverlayRects(s);
  }

  const normalizedText = extractedText.replace(/\s+/g, ' ').trim();
  const selectableChars = normalizedText.length;

  const findings = [];
  for (const pat of PATTERNS) {
    const hits = normalizedText.match(pat.regex) || [];
    const uniqueHits = [...new Set(hits)];
    for (const hit of uniqueHits) {
      findings.push({ category: pat.name, masked: maskValue(hit) });
    }
  }

  let status = 'PASS';
  if (findings.length > 0 || (darkOverlayRects > 0 && selectableChars > 0)) {
    status = 'FAIL';
  } else if (selectableChars > 0 || annotMatches.length > 0) {
    status = 'WARN';
  }

  return {
    file: path.basename(filePath),
    pagesDetected: pageMatches.length || 1,
    selectableChars,
    darkOverlayRects,
    overlayAnnotations: annotMatches.length,
    findings,
    status,
  };
}

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
  console.log(`
Usage: check-pdf-redaction <file.pdf> [--json]

Inspects a PDF locally (0 bytes uploaded) for fake black-box redactions:
  - Selectable text characters still sitting inside PDF text objects (BT..ET)
  - Solid dark filled rectangles drawn over live text
  - Unmasked financial patterns (IBAN, SSN, card/account numbers, emails)

Browser-based visual checker (handles complex fonts & CMap tables):
  https://redactstatement.com/pdf-redaction-checker/
`);
  process.exit(0);
}

const jsonMode = args.includes('--json');
const targetFile = args.find((a) => !a.startsWith('-'));

if (!targetFile || !fs.existsSync(targetFile)) {
  console.error(`Error: File not found: ${targetFile ?? '(none)'}`);
  process.exit(2);
}

const report = inspectPdf(targetFile);

if (jsonMode) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`\nPDF Redaction Leak Check — ${report.file}`);
  console.log(`==================================================`);
  console.log(`Status:              ${report.status}`);
  console.log(`Pages detected:      ${report.pagesDetected}`);
  console.log(`Selectable chars:    ${report.selectableChars}`);
  console.log(`Dark overlay rects:  ${report.darkOverlayRects}`);
  console.log(`Overlay annotations: ${report.overlayAnnotations}`);
  console.log(`Sensitive patterns:  ${report.findings.length}`);
  if (report.findings.length > 0) {
    console.log(`\nExposed patterns (masked locally):`);
    for (const f of report.findings) {
      console.log(`  - [${f.category}] ${f.masked}`);
    }
  }
  if (report.status === 'FAIL') {
    console.log(
      `\nWARNING: This PDF still contains live selectable text underneath dark shapes.`
    );
    console.log(
      `To permanently burn redactions into pixels locally (0 KB uploaded): https://redactstatement.com/`
    );
  }
  console.log('');
}

process.exit(report.status === 'FAIL' ? 1 : 0);
