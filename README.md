# pdf-redaction-leak-checker

A zero-dependency Node.js CLI to verify whether a "redacted" PDF (such as a bank statement, pay stub, or contract) still leaks selectable account numbers, routing codes, or text layers underneath black overlay rectangles.

> **Prefer a browser tool with full PDF.js CMap/font decoding and visual overlay inspection?**
> Try the free, 100% browser-local checker (0 KB uploaded, works offline):
> **[redactstatement.com/pdf-redaction-checker/](https://redactstatement.com/pdf-redaction-checker/)**

![RedactStatement 45-second local PDF redaction leak check and true pixel burn-in demo](assets/demo.gif)

*45-second walkthrough (MP4): [Download 16:9 HD demo video](https://github.com/yy987y/pdf-redaction-leak-checker/releases/download/v1.0.0/redactstatement-demo-16x9.mp4) · All data shown is fictional sample data.*

---

## Why This Matters

A surprisingly common privacy mistake when sharing bank statements with landlords, mortgage pre-qualification brokers, accountants, or AI assistants is drawing black rectangles over account numbers using a basic PDF annotator or preview tool.

Visually, the number looks blacked out. Inside the PDF file, however, the original `BT ... ET` text stream is still intact—anyone can press `Cmd+A` / `Ctrl+C` or run `pdftotext` to extract the full account number, routing code, and email address.

## Quick Start (Zero Dependencies)

Requires Node.js 18+. No `npm install` needed.

### 1. Reproduce the Fake Black-Box Leak Locally

```bash
git clone https://github.com/yy987y/pdf-redaction-leak-checker.git
cd pdf-redaction-leak-checker
npm run demo
```

This generates a synthetic `demo-leaky-statement.pdf` with a solid `#000000` rectangle drawn directly over a fake account number, then runs the checker:

```text
PDF Redaction Leak Check — demo-leaky-statement.pdf
==================================================
Status:              FAIL
Pages detected:      1
Selectable chars:    152
Dark overlay rects:  1
Overlay annotations: 0
Sensitive patterns:  3

Exposed patterns (masked locally):
  - [Card / Long Account Number] 45********40
  - [Bank Account / Routing (8-17 digits)] 02*****21
  - [Email Address] ja********om
```

### 2. Audit Any Local PDF File

```bash
node bin/check-redaction.mjs path/to/statement.pdf
```

For CI pipelines or scripts (outputs structured JSON and exits with code `1` on `FAIL`):

```bash
node bin/check-redaction.mjs path/to/statement.pdf --json
```

## How True Pixel Burn-In Fixes It

Instead of floating black annotation shapes over live text, true redaction rasterizes the page with solid `#000000` masks burned directly into the page pixels and rebuilds a fresh PDF with `0` selectable characters in the redacted output.

If you need a fast browser-local redactor built specifically for bank statements (0 KB uploaded, 0 third-party scripts, works offline):

- **Free Redaction Leak Checker (unlimited pages):** [https://redactstatement.com/pdf-redaction-checker/](https://redactstatement.com/pdf-redaction-checker/)
- **Browser-Local Pixel Burn-In Redactor:** [https://redactstatement.com/](https://redactstatement.com/)

## Limitations of the Zero-Dependency CLI

This CLI parses raw uncompressed and `FlateDecode` PDF content streams directly using Node's built-in `zlib` module. PDFs using complex CID/ToUnicode CMap font encodings or object streams (`ObjStm`) may require a full PDF parser such as `pdfjs-dist` (used by the free browser checker linked above).

## License

MIT
