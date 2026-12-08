// Gera ebook.pdf (A4, português) a partir de content.md, com pdfkit.
// Capa desenhada apenas com formas e texto (sem capa.jpg).
const fs = require('fs');
const PDFDocument = require('pdfkit');

const GREEN = '#0E2A20';
const GOLD = '#B8862F';
const CREAM = '#F2E8D5';
const INK = '#232323';
const MUTED = '#5b6b64';
const OUT = 'ebook.pdf';

const doc = new PDFDocument({
  size: 'A4',
  margins: { top: 50, bottom: 50, left: 50, right: 50 },
  bufferPages: true,
  info: {
    Title: 'Do Vermelho ao Zero',
    Author: 'Do Vermelho ao Zero',
    Subject: 'O guia de 90 dias para sair das dívidas, organizar o dinheiro e voltar a respirar.',
    Keywords: 'dívidas, orçamento, negociação, finanças pessoais',
  },
});
doc.pipe(fs.createWriteStream(OUT));

const W = doc.page.width;
const H = doc.page.height;
const LEFT = 50;
const RIGHT = W - 50;
const CW = RIGHT - LEFT;
const BOTTOM = H - 50;

// ---------------- CAPA ----------------
doc.rect(0, 0, W, H).fill(GREEN);
doc.save().lineWidth(1).strokeColor(GOLD).rect(34, 34, W - 68, H - 68).stroke().restore();

doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9.5)
  .text('GUIA PRÁTICO  ·  90 DIAS', LEFT, 176, { width: CW, characterSpacing: 2.2 });

doc.fillColor('#FFFFFF').font('Times-Bold').fontSize(46)
  .text('Do Vermelho\nao Zero', LEFT, 226, { width: CW, lineGap: 6 });

doc.save().lineWidth(2.5).strokeColor(GOLD).moveTo(LEFT, 392).lineTo(LEFT + 90, 392).stroke().restore();

doc.fillColor(CREAM).font('Helvetica').fontSize(13)
  .text('O guia de 90 dias para sair das dívidas,', LEFT, 420, { width: CW - 30 });
doc.text('organizar o dinheiro e voltar a respirar.', LEFT, 438, { width: CW - 30 });

doc.save().lineWidth(0.8).strokeColor('#2c4a3d').moveTo(LEFT, H - 150).lineTo(RIGHT, H - 150).stroke().restore();
doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(10)
  .text('DO VERMELHO AO ZERO', LEFT, H - 130, { width: CW, characterSpacing: 2 });
doc.fillColor('#9fb3aa').font('Helvetica').fontSize(9)
  .text('Material educativo. Não substitui orientação financeira individual.', LEFT, H - 108, { width: CW });

// ---------------- HELPERS ----------------
const newPage = () => doc.addPage();
const ensureSpace = (need) => {
  if (doc.y + need > BOTTOM) newPage();
};

function richText(text) {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ t: text.slice(last, m.index), s: 'r' });
    const raw = m[0];
    parts.push({ t: raw.startsWith('**') ? raw.slice(2, -2) : raw.slice(1, -1), s: raw.startsWith('**') ? 'b' : 'i' });
    last = m.index + raw.length;
  }
  if (last < text.length) parts.push({ t: text.slice(last), s: 'r' });
  return parts;
}

const fontFor = (s) => (s === 'b' ? 'Helvetica-Bold' : s === 'i' ? 'Helvetica-Oblique' : 'Helvetica');

function writePara(text, opts = {}) {
  const size = opts.size || 11;
  const color = opts.color || INK;
  const x = opts.x === undefined ? LEFT : opts.x;
  const width = opts.width || CW - (x - LEFT);
  const spaceAfter = opts.spaceAfter === undefined ? 5.5 : opts.spaceAfter;
  const lineGap = opts.lineGap === undefined ? 2.9 : opts.lineGap;

  const parts = richText(text);
  if (!parts.length) return;

  const y = doc.y;
  parts.forEach((p, idx) => {
    const cont = idx < parts.length - 1;
    const f = fontFor(p.s);
    if (idx === 0) {
      doc.font(f).fontSize(size).fillColor(color).text(p.t, x, y, { width, lineGap, continued: cont });
    } else {
      doc.font(f).fontSize(size).fillColor(color).text(p.t, { width, lineGap, continued: cont });
    }
  });
  doc.y += spaceAfter;
}

function drawTable(rows) {
  const ncol = rows[0].length;
  const cw = CW / ncol;
  ensureSpace(60);
  const startY = doc.y;
  let y = startY;
  rows.forEach((row, ri) => {
    const isHead = ri === 0;
    doc.font(isHead ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    let maxH = 0;
    row.forEach((cell) => {
      const h = doc.heightOfString(cell, { width: cw - 10 });
      if (h > maxH) maxH = h;
    });
    const rowH = maxH + 9;
    if (y + rowH > BOTTOM) {
      newPage();
      y = doc.y;
    }
    if (isHead) doc.rect(LEFT, y, CW, rowH).fill(GREEN);
    else if (ri % 2 === 0) doc.rect(LEFT, y, CW, rowH).fill('#F3F5F2');
    row.forEach((cell, ci) => {
      doc.fillColor(isHead ? '#FFFFFF' : INK)
        .text(cell, LEFT + ci * cw + 5, y + 4.5, { width: cw - 10 });
    });
    y += rowH;
  });
  doc.strokeColor('#DDD').lineWidth(0.5).moveTo(LEFT, startY).lineTo(RIGHT, startY).stroke();
  doc.y = y + 12;
}

// ---------------- CONTEÚDO ----------------
newPage(); // a capa ocupa a página 1

const lines = fs.readFileSync('content.md', 'utf8').split('\n');
let started = false;
let firstChapter = true;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();

  if (!started) {
    if (line === '---') started = true;
    continue;
  }
  if (line === '' || line === '---') continue;
  if (line.startsWith('# ')) continue; // o título já está na capa

  // --- Capítulo (H2) ---
  if (line.startsWith('## ')) {
    const t = line.slice(3).trim();
    if (!firstChapter) ensureSpace(190);
    firstChapter = false;

    const m = t.match(/^Capítulo\s+(\d+)\s+—\s+(.*)$/);
    const label = m ? `CAPÍTULO ${m[1]}` : 'DO VERMELHO AO ZERO';
    const title = m ? m[2] : t;

    if (firstChapter || doc.y < 96) doc.y = Math.max(doc.y, 96);
    doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9)
      .text(label, LEFT, doc.y, { width: CW, characterSpacing: 2 });
    doc.moveDown(0.55);
    doc.fillColor(GREEN).font('Times-Bold').fontSize(23)
      .text(title, LEFT, doc.y, { width: CW, lineGap: 2 });
    doc.moveDown(0.5);
    doc.save().lineWidth(1.8).strokeColor(GOLD).moveTo(LEFT, doc.y).lineTo(LEFT + 64, doc.y).stroke().restore();
    doc.moveDown(1.1);
    continue;
  }

  // --- Subtítulo (H3) ---
  if (line.startsWith('### ')) {
    ensureSpace(70);
    doc.moveDown(0.45);
    doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(12.5)
      .text(line.slice(4), LEFT, doc.y, { width: CW, lineGap: 2 });
    doc.moveDown(0.45);
    continue;
  }

  // --- Tabela ---
  if (line.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      const r = lines[i].trim();
      if (!/^\|[\s\-:|]+\|$/.test(r)) {
        rows.push(r.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
      }
      i++;
    }
    i--;
    drawTable(rows);
    continue;
  }

  // --- Citação / bloco destacado ---
  if (line.startsWith('> ')) {
    const block = [];
    while (i < lines.length && lines[i].trim().startsWith('>')) {
      block.push(lines[i].trim().replace(/^>\s?/, ''));
      i++;
    }
    i--;
    ensureSpace(90);
    const y0 = doc.y;
    block.forEach((b) => {
      if (b.trim() === '') return;
      writePara(b, { x: LEFT + 16, width: CW - 24, size: 10.5, color: '#334740', spaceAfter: 5 });
    });
    const y1 = doc.y - 5;
    doc.save().rect(LEFT + 2, y0 - 2, 3, Math.max(6, y1 - y0 + 2)).fill(GOLD).restore();
    doc.y = y1 + 8;
    continue;
  }

  // --- Lista com marcadores ---
  if (/^- /.test(line)) {
    ensureSpace(34);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(10.2).fillColor(GOLD)
      .text('•', LEFT, y, { width: 12, lineBreak: false });
    doc.y = y;
    writePara(line.slice(2), { x: LEFT + 16, width: CW - 16, size: 10.2, spaceAfter: 4.5 });
    continue;
  }

  // --- Lista numerada ---
  const num = line.match(/^(\d+)\.\s+(.*)$/);
  if (num) {
    ensureSpace(34);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(10.2).fillColor(GOLD)
      .text(`${num[1]}.`, LEFT, y, { width: 20, lineBreak: false });
    doc.y = y;
    writePara(num[2], { x: LEFT + 20, width: CW - 20, size: 10.2, spaceAfter: 4.5 });
    continue;
  }

  // --- Parágrafo ---
  ensureSpace(30);
  writePara(line, { size: 10.2 });
}

// ---------------- ÚLTIMA PÁGINA ----------------
newPage();
doc.rect(0, 0, W, H).fill(GREEN);
doc.save().lineWidth(1).strokeColor(GOLD).rect(34, 34, W - 68, H - 68).stroke().restore();
doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9.5)
  .text('FERRAMENTA GRATUITA', LEFT, 250, { width: CW, characterSpacing: 2 });
doc.fillColor('#FFFFFF').font('Times-Bold').fontSize(27)
  .text('Calculadora do Vermelho ao Zero', LEFT, 285, { width: CW - 20, lineGap: 3 });
doc.save().lineWidth(2.5).strokeColor(GOLD).moveTo(LEFT, 375).lineTo(LEFT + 90, 375).stroke().restore();
doc.fillColor(CREAM).font('Helvetica').fontSize(12)
  .text('Coloque suas dívidas e veja em quantos meses você sai — e quanto está pagando só de juros.', LEFT, 402, { width: CW - 40, lineGap: 4 });
doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(12.5)
  .text('castielzynzx.github.io/calculadora-vermelho-ao-zero', LEFT, 462, { width: CW - 20 });
doc.fillColor('#9fb3aa').font('Helvetica').fontSize(9)
  .text('Material educativo. Não substitui orientação financeira, contábil ou jurídica individual.', LEFT, H - 120, { width: CW - 40, lineGap: 2 });

// ---------------- NUMERAÇÃO ----------------
const range = doc.bufferedPageRange();
for (let p = range.start; p < range.start + range.count; p++) {
  if (p === range.start || p === range.start + range.count - 1) continue;
  doc.switchToPage(p);
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.fillColor(MUTED).font('Helvetica').fontSize(8)
    .text(String(p), LEFT, H - 48, { width: CW, align: 'center', lineBreak: false });
  doc.fillColor(GOLD).font('Helvetica').fontSize(7.5)
    .text('DO VERMELHO AO ZERO', LEFT, 36, { width: CW, align: 'right', lineBreak: false });
  doc.page.margins.bottom = bottom;
}

doc.end();
console.log(`gerado ${OUT} com ${range.count} páginas`);
