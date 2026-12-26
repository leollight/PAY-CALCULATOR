import {
  ANNUAL_LEAVE,
  CycleComparisonItem,
  CyclePayrollSummary,
  CycleRates,
  CycleStore,
  CycleThresholds,
  OFF,
  PaymentCycle,
  TRACKED_SHIFTS,
} from '../types/payroll';
import {
  DAYS_PER_WEEK,
  formatDayMonthShort,
  gridCellDate,
  isInCycle,
  makeDateKey,
  NUMBER_OF_WEEKS,
} from './dateCycle';
import {
  colorsForShift,
  computeWeeklyHours,
  emptyRecord,
  exactNumber,
  formatCurrency,
  formatHoursOneDecimal,
  isWorkShift,
  normalizeRecord,
} from './payrollEngine';

/* ==================== MINIMAL ZERO-DEPENDENCY STORED ZIP ==================== */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files: { name: string; content: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const entries = files.map((f) => {
    const nameBytes = enc.encode(f.name);
    const dataBytes = enc.encode(f.content);
    return { nameBytes, dataBytes, crc: crc32(dataBytes), offset: 0 };
  });

  let localSize = 0;
  for (const e of entries) {
    e.offset = localSize;
    localSize += 30 + e.nameBytes.length + e.dataBytes.length;
  }

  let cdSize = 0;
  for (const e of entries) {
    cdSize += 46 + e.nameBytes.length;
  }

  const totalSize = localSize + cdSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let pos = 0;

  for (const e of entries) {
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 0x0800, true); // UTF-8
    view.setUint16(pos + 8, 0, true); // Stored (no compression)
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, 0, true);
    view.setUint32(pos + 14, e.crc, true);
    view.setUint32(pos + 18, e.dataBytes.length, true);
    view.setUint32(pos + 22, e.dataBytes.length, true);
    view.setUint16(pos + 26, e.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    out.set(e.nameBytes, pos + 30);
    out.set(e.dataBytes, pos + 30 + e.nameBytes.length);
    pos += 30 + e.nameBytes.length + e.dataBytes.length;
  }

  const cdStart = pos;
  for (const e of entries) {
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, 0x0800, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, 0, true);
    view.setUint16(pos + 14, 0, true);
    view.setUint32(pos + 16, e.crc, true);
    view.setUint32(pos + 20, e.dataBytes.length, true);
    view.setUint32(pos + 24, e.dataBytes.length, true);
    view.setUint16(pos + 28, e.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, e.offset, true);
    out.set(e.nameBytes, pos + 46);
    pos += 46 + e.nameBytes.length;
  }

  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, entries.length, true);
  view.setUint16(pos + 10, entries.length, true);
  view.setUint32(pos + 12, cdSize, true);
  view.setUint32(pos + 16, cdStart, true);
  view.setUint16(pos + 20, 0, true);

  return out;
}

/* ==================== OOXML HELPERS ==================== */

function xmlEsc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx1: number): string {
  let n = idx1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface StyleSpec {
  fontColor: string;
  fontSize?: number;
  bold?: boolean;
  bg?: string;
  border?: 'none' | 'thin' | 'thick' | 'thickThinBottom' | 'thinTopThick' | 'thinTopBottom';
  numFmt?: number; // 0 = general, 164 = £#,##0.00, 165 = 0.0%, 166 = 0.0
  wrap?: boolean;
}

class StyleRegistry {
  fonts: { color: string; size: number; bold: boolean }[] = [
    { color: 'FF000000', size: 10, bold: false },
  ];
  fills: string[] = ['none', 'gray125'];
  xfs: { fontId: number; fillId: number; borderId: number; numFmtId: number; wrap: boolean }[] = [
    { fontId: 0, fillId: 0, borderId: 0, numFmtId: 0, wrap: true },
  ];
  cache = new Map<string, number>();

  get(spec: StyleSpec): number {
    const fg = 'FF' + spec.fontColor.replace('#', '').toUpperCase();
    const bg = spec.bg ? 'FF' + spec.bg.replace('#', '').toUpperCase() : '';
    const size = spec.fontSize ?? 10;
    const bold = spec.bold ?? true;
    const borderId =
      spec.border === 'none'
        ? 0
        : spec.border === 'thin'
          ? 1
          : spec.border === 'thickThinBottom'
            ? 3
            : spec.border === 'thinTopThick'
              ? 4
              : spec.border === 'thinTopBottom'
                ? 5
                : 2;
    const numFmtId = spec.numFmt ?? 0;
    const wrap = spec.wrap ?? true;

    const key = `${fg}|${size}|${bold}|${bg}|${borderId}|${numFmtId}|${wrap}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;

    let fontId = this.fonts.findIndex((f) => f.color === fg && f.size === size && f.bold === bold);
    if (fontId === -1) {
      fontId = this.fonts.length;
      this.fonts.push({ color: fg, size, bold });
    }

    let fillId = 0;
    if (bg) {
      fillId = this.fills.indexOf(bg);
      if (fillId === -1) {
        fillId = this.fills.length;
        this.fills.push(bg);
      }
    }

    const id = this.xfs.length;
    this.xfs.push({ fontId, fillId, borderId, numFmtId, wrap });
    this.cache.set(key, id);
    return id;
  }

  toXml(): string {
    const fontsXml = this.fonts
      .map(
        (f) =>
          `<font>${f.bold ? '<b/>' : ''}<sz val="${f.size}"/><color rgb="${f.color}"/><name val="Arial"/></font>`
      )
      .join('');
    const fillsXml = this.fills
      .map((bg) => {
        if (bg === 'none') return `<fill><patternFill patternType="none"/></fill>`;
        if (bg === 'gray125') return `<fill><patternFill patternType="gray125"/></fill>`;
        return `<fill><patternFill patternType="solid"><fgColor rgb="${bg}"/><bgColor indexed="64"/></patternFill></fill>`;
      })
      .join('');
    const bordersXml = [
      `<border><left/><right/><top/><bottom/><diagonal/></border>`,
      `<border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>`,
      `<border><left style="medium"><color rgb="FF000000"/></left><right style="medium"><color rgb="FF000000"/></right><top style="medium"><color rgb="FF000000"/></top><bottom style="medium"><color rgb="FF000000"/></bottom><diagonal/></border>`,
      `<border><left style="medium"><color rgb="FF000000"/></left><right style="medium"><color rgb="FF000000"/></right><top style="medium"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>`,
      `<border><left style="medium"><color rgb="FF000000"/></left><right style="medium"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="medium"><color rgb="FF000000"/></bottom><diagonal/></border>`,
      `<border><left style="medium"><color rgb="FF000000"/></left><right style="medium"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>`,
    ].join('');
    const xfsXml = this.xfs
      .map(
        (x) =>
          `<xf numFmtId="${x.numFmtId}" fontId="${x.fontId}" fillId="${x.fillId}" borderId="${x.borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="center" vertical="center" wrapText="${x.wrap ? '1' : '0'}"/></xf>`
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="&quot;£&quot;#,##0.00"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="0.0"/>
  </numFmts>
  <fonts count="${this.fonts.length}">${fontsXml}</fonts>
  <fills count="${this.fills.length}">${fillsXml}</fills>
  <borders count="6">${bordersXml}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${this.xfs.length}">${xfsXml}</cellXfs>
</styleSheet>`;
  }
}

interface CellDef {
  col: number;
  style: number;
  type: 's' | 'n' | 'f' | 'blank';
  v?: string | number;
  f?: string;
}

interface RowEntry {
  height?: number;
  cells: Map<number, CellDef>;
}

function buildWorksheetXml(opts: {
  cols: { width: number; hidden?: boolean }[];
  rows: Map<number, RowEntry>;
  merges: string[];
  freezeRows?: number;
}): string {
  const colsXml = opts.cols
    .map(
      (c, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"${c.hidden ? ' hidden="1"' : ''}/>`
    )
    .join('');

  const sortedRowNums = Array.from(opts.rows.keys()).sort((a, b) => a - b);
  const rowsXml = sortedRowNums
    .map((rNum) => {
      const rObj = opts.rows.get(rNum)!;
      const cells = Array.from(rObj.cells.values()).sort((a, b) => a.col - b.col);
      const cellsXml = cells
        .map((c) => {
          const ref = `${colLetter(c.col)}${rNum}`;
          if (c.type === 'blank') {
            return `<c r="${ref}" s="${c.style}"/>`;
          }
          if (c.type === 'n') {
            return `<c r="${ref}" s="${c.style}"><v>${c.v ?? 0}</v></c>`;
          }
          if (c.type === 'f') {
            return `<c r="${ref}" s="${c.style}"><f>${xmlEsc(c.f || '')}</f><v>${c.v ?? 0}</v></c>`;
          }
          return `<c r="${ref}" s="${c.style}" t="inlineStr"><is><t>${xmlEsc(String(c.v ?? ''))}</t></is></c>`;
        })
        .join('');
      const ht = rObj.height ? ` ht="${rObj.height}" customHeight="1"` : '';
      return `<row r="${rNum}"${ht}>${cellsXml}</row>`;
    })
    .join('');

  const mergesXml = opts.merges.length
    ? `<mergeCells count="${opts.merges.length}">${opts.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
    : '';

  const paneXml = opts.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${opts.freezeRows}" topLeftCell="A${opts.freezeRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${paneXml}
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
  ${mergesXml}
</worksheet>`;
}

export function generateStyledWorkbookXlsx(params: {
  cycle: PaymentCycle;
  store: CycleStore;
  rates: CycleRates;
  thresholds: CycleThresholds;
  payroll: CyclePayrollSummary;
  comparison: CycleComparisonItem[];
}): Uint8Array {
  const { cycle, store, rates, thresholds, payroll, comparison } = params;
  const styles = new StyleRegistry();

  const sTitleGreen = styles.get({ fontColor: '#ffffff', fontSize: 15, bg: '#00a933', border: 'thick' });
  const sDateBanner = styles.get({ fontColor: '#ffffff', fontSize: 11, bg: '#00a933', border: 'thick' });
  const sBlueHeader = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#0a53a8', border: 'thick' });
  const sNavyHeader = styles.get({ fontColor: '#ffffff', fontSize: 13, bg: '#1f4e78', border: 'thick' });
  const sNavySub = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#1f4e78', border: 'thick' });
  const sWeeklyHdr = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#c0c0c0', border: 'thick' });
  const sDateMint = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#b7e1cd', border: 'thick' });
  const sGrossCur = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#158466', numFmt: 164, border: 'thick' });
  const sGrossTxt = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#158466', border: 'thick' });
  const sDedCur = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#ff0000', numFmt: 164, border: 'thick' });
  const sDedPct = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#ff0000', numFmt: 165, border: 'thick' });
  const sDedTxt = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#ff0000', border: 'thick' });
  const sNetCur = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#00a933', numFmt: 164, border: 'thick' });
  const sNetPct = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#00a933', numFmt: 165, border: 'thick' });
  const sNetTxt = styles.get({ fontColor: '#ffffff', fontSize: 10, bg: '#00a933', border: 'thick' });
  const sPlainTxt = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#ffffff', border: 'thick' });
  const sPlainCur = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#ffffff', numFmt: 164, border: 'thick' });
  const sPlainPct = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#ffffff', numFmt: 165, border: 'thick' });
  const sWeeklyBody = styles.get({ fontColor: '#000000', fontSize: 12, bg: '#ffffff', border: 'thick', bold: true });
  const sTotalGrey = styles.get({ fontColor: '#000000', fontSize: 11, bg: '#cccccc', border: 'thick' });
  const sOffGrey = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#e6e6e6', border: 'thick' });
  const sOutCycle = styles.get({ fontColor: '#cc0000', fontSize: 22, bg: '#cccccc', border: 'thick' });
  const sBlankMerged = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#ffffff', border: 'thick' });
  const sSpacerMerged = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#eef2f6', border: 'thick' });

  const setCell = (
    map: Map<number, RowEntry>,
    row: number,
    cell: CellDef,
    height?: number
  ) => {
    let entry = map.get(row);
    if (!entry) {
      entry = { height, cells: new Map() };
      map.set(row, entry);
    } else if (height && !entry.height) {
      entry.height = height;
    }
    entry.cells.set(cell.col, cell);
  };

  // Populates EVERY cell inside a merged region so Excel & Google Sheets preserve 100% of thick borders
  const fillMergedRegion = (
    map: Map<number, RowEntry>,
    merges: string[],
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    style: number,
    topLeft?: { type: 's' | 'n' | 'f' | 'blank'; v?: string | number; f?: string },
    rowHeight?: number
  ) => {
    if (r1 !== r2 || c1 !== c2) {
      merges.push(`${colLetter(c1)}${r1}:${colLetter(c2)}${r2}`);
    }
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (r === r1 && c === c1 && topLeft) {
          setCell(map, r, { col: c, style, ...topLeft }, rowHeight);
        } else {
          setCell(map, r, { col: c, style, type: 'blank' }, rowHeight);
        }
      }
    }
  };

  /* ==================== SHEET 1: PAY CALCULATOR ==================== */
  const s1Rows = new Map<number, RowEntry>();
  const s1Merges: string[] = [];

  const dataRowCount = Math.max(12, payroll.calculatorRows.length + 1);
  const lastInputRow = 3 + dataRowCount;
  const totalRow = lastInputRow + 1;

  // Merged top banners
  fillMergedRegion(s1Rows, s1Merges, 1, 1, 2, 13, sTitleGreen, { type: 's', v: cycle.title }, 22);
  fillMergedRegion(s1Rows, s1Merges, 1, 15, 2, 17, sDateBanner, { type: 's', v: cycle.dateRangeLabel }, 22);

  // Merged blank spacer column N across entire height with intact thick borders
  fillMergedRegion(s1Rows, s1Merges, 1, 14, totalRow, 14, sSpacerMerged);

  // Row 3 Column Headers
  const s1LeftMidHeaders = [
    'Date', 'Shift', 'Hours', 'Rate', 'Amount',
    'Gross pay', 'Pension amount', 'Pension Relief', 'Pension Deduction',
    'Employer Contribution', 'Tax', 'National Insurance', 'Net Pay',
  ];
  s1LeftMidHeaders.forEach((h, i) => {
    setCell(s1Rows, 3, { col: i + 1, style: sBlueHeader, type: 's', v: h }, 24);
  });
  fillMergedRegion(s1Rows, s1Merges, 3, 15, 3, 16, sBlueHeader, { type: 's', v: 'SUMMARY' }, 24);
  setCell(s1Rows, 3, { col: 17, style: sBlueHeader, type: 's', v: 'Percent %' }, 24);

  // Dynamic input rows A4:E{lastInputRow}
  for (let i = 0; i < dataRowCount; i++) {
    const r = 4 + i;
    const cr = payroll.calculatorRows[i];
    if (cr) {
      const prevCr = i > 0 ? payroll.calculatorRows[i - 1] : null;
      const nextCr = payroll.calculatorRows[i + 1] || null;
      const samePrev = !!(prevCr && prevCr.dateKey === cr.dateKey);
      const sameNext = !!(nextCr && nextCr.dateKey === cr.dateKey);
      const rowBorder: StyleSpec['border'] =
        samePrev && sameNext
          ? 'thinTopBottom'
          : sameNext
            ? 'thickThinBottom'
            : samePrev
              ? 'thinTopThick'
              : 'thick';

      const th = colorsForShift(cr.shift);
      const sRowDate = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#b7e1cd', border: rowBorder });
      const sShift = styles.get({ fontColor: th.font, bg: th.background, border: rowBorder });
      const sHrs = styles.get({ fontColor: th.hoursFont, bg: th.background, numFmt: cr.hours !== null ? 166 : 0, border: rowBorder });
      const sRowCur = styles.get({ fontColor: '#000000', fontSize: 10, bg: '#ffffff', numFmt: 164, border: rowBorder });
      setCell(s1Rows, r, { col: 1, style: sRowDate, type: 's', v: cr.dateLabel }, 20);
      setCell(s1Rows, r, { col: 2, style: sShift, type: 's', v: cr.shift });
      if (cr.hours !== null) {
        setCell(s1Rows, r, { col: 3, style: sHrs, type: 'n', v: cr.hours });
      } else {
        setCell(s1Rows, r, { col: 3, style: sHrs, type: 's', v: '-' });
      }
      setCell(s1Rows, r, { col: 4, style: sRowCur, type: 'n', v: cr.rate });
      setCell(s1Rows, r, {
        col: 5,
        style: sRowCur,
        type: cr.hours !== null ? 'f' : 'n',
        f: cr.hours !== null ? `C${r}*D${r}` : undefined,
        v: cr.amount,
      });
    } else {
      for (let c = 1; c <= 5; c++) {
        setCell(s1Rows, r, { col: c, style: sPlainTxt, type: 'blank' }, 20);
      }
    }
  }

  // Row 4 Payroll Formula Breakdown (F4:M4)
  setCell(s1Rows, 4, { col: 6, style: sGrossCur, type: 'f', f: `SUM(E4:E${lastInputRow})`, v: payroll.grossPay });
  setCell(s1Rows, 4, { col: 7, style: sPlainCur, type: 'f', f: `MAX(F4-Settings!$B$11,0)*5%`, v: payroll.pensionContribution });
  setCell(s1Rows, 4, { col: 8, style: sPlainCur, type: 'f', f: `G4*20%`, v: payroll.pensionTaxRelief });
  setCell(s1Rows, 4, { col: 9, style: sPlainCur, type: 'f', f: `G4-H4`, v: payroll.pensionDeduction });
  setCell(s1Rows, 4, { col: 10, style: sPlainCur, type: 'f', f: `MAX(F4-Settings!$B$11,0)*3%`, v: payroll.employerContribution });
  setCell(s1Rows, 4, { col: 11, style: sPlainCur, type: 'f', f: `MAX(F4-Settings!$B$10,0)*20%`, v: payroll.incomeTax });
  setCell(s1Rows, 4, { col: 12, style: sPlainCur, type: 'f', f: `MAX(F4-Settings!$B$10,0)*8%`, v: payroll.nationalInsurance });
  setCell(s1Rows, 4, { col: 13, style: sNetCur, type: 'f', f: `F4-I4-K4-L4`, v: payroll.netPay });

  // Merged blank Pie Chart space F5:M{totalRow} with intact thick borders
  fillMergedRegion(s1Rows, s1Merges, 5, 6, totalRow, 13, sBlankMerged);

  // O4:Q9 Summary Table
  const s1Summary: { r: number; label: string; fVal: string; vVal: number; fPct?: string; vPct?: number | string; stLbl: number; stVal: number; stPct: number }[] = [
    { r: 4, label: 'Gross Pay', fVal: 'F4', vVal: payroll.grossPay, vPct: '-', stLbl: sGrossTxt, stVal: sGrossCur, stPct: sGrossTxt },
    { r: 5, label: 'Pension Deduction', fVal: 'I4', vVal: payroll.pensionDeduction, fPct: 'IF(F4>0,P5/F4,0)', vPct: payroll.grossPay > 0 ? payroll.pensionDeduction / payroll.grossPay : 0, stLbl: sPlainTxt, stVal: sPlainCur, stPct: sPlainPct },
    { r: 6, label: 'Tax', fVal: 'K4', vVal: payroll.incomeTax, fPct: 'IF(F4>0,P6/F4,0)', vPct: payroll.grossPay > 0 ? payroll.incomeTax / payroll.grossPay : 0, stLbl: sPlainTxt, stVal: sPlainCur, stPct: sPlainPct },
    { r: 7, label: 'National Insurance', fVal: 'L4', vVal: payroll.nationalInsurance, fPct: 'IF(F4>0,P7/F4,0)', vPct: payroll.grossPay > 0 ? payroll.nationalInsurance / payroll.grossPay : 0, stLbl: sPlainTxt, stVal: sPlainCur, stPct: sPlainPct },
    { r: 8, label: 'Total Deductions', fVal: 'SUM(P5:P7)', vVal: payroll.totalDeductions, fPct: 'IF(F4>0,P8/F4,0)', vPct: payroll.grossPay > 0 ? payroll.totalDeductions / payroll.grossPay : 0, stLbl: sDedTxt, stVal: sDedCur, stPct: sDedPct },
    { r: 9, label: 'Net Pay', fVal: 'M4', vVal: payroll.netPay, fPct: 'IF(F4>0,P9/F4,0)', vPct: payroll.grossPay > 0 ? payroll.netPay / payroll.grossPay : 0, stLbl: sNetTxt, stVal: sNetCur, stPct: sNetPct },
  ];
  for (const sr of s1Summary) {
    setCell(s1Rows, sr.r, { col: 15, style: sr.stLbl, type: 's', v: sr.label });
    setCell(s1Rows, sr.r, { col: 16, style: sr.stVal, type: 'f', f: sr.fVal, v: sr.vVal });
    if (sr.fPct) {
      setCell(s1Rows, sr.r, { col: 17, style: sr.stPct, type: 'f', f: sr.fPct, v: Number(sr.vPct) });
    } else {
      setCell(s1Rows, sr.r, { col: 17, style: sr.stPct, type: 's', v: String(sr.vPct) });
    }
  }

  // Merged blank Bar Chart space O10:Q{totalRow} with intact thick borders
  fillMergedRegion(s1Rows, s1Merges, 10, 15, totalRow, 17, sBlankMerged);

  // Total Row A{totalRow}:D{totalRow} + E{totalRow}
  fillMergedRegion(
    s1Rows,
    s1Merges,
    totalRow,
    1,
    totalRow,
    4,
    sTotalGrey,
    { type: 's', v: `TOTAL: ${exactNumber(payroll.totalHours)} HOURS` },
    24
  );
  setCell(s1Rows, totalRow, { col: 5, style: sGrossCur, type: 'f', f: `SUM(E4:E${lastInputRow})`, v: payroll.grossPay }, 24);

  const sheet1Xml = buildWorksheetXml({
    cols: [
      { width: 16 }, { width: 20 }, { width: 9 }, { width: 11 }, { width: 13 },
      { width: 13 }, { width: 14, hidden: true }, { width: 14, hidden: true }, { width: 16 },
      { width: 17, hidden: true }, { width: 12 }, { width: 17 }, { width: 13 },
      { width: 3 }, { width: 20 }, { width: 14 }, { width: 11 },
    ],
    rows: s1Rows,
    merges: s1Merges,
    freezeRows: 3,
  });

  /* ==================== SHEET 2: CALENDAR ==================== */
  const s2Rows = new Map<number, RowEntry>();
  const s2Merges: string[] = [];

  // Merged top banners
  fillMergedRegion(s2Rows, s2Merges, 1, 1, 1, 8, sTitleGreen, { type: 's', v: cycle.title }, 28);
  fillMergedRegion(s2Rows, s2Merges, 1, 10, 1, 13, sDateBanner, { type: 's', v: cycle.dateRangeLabel }, 28);

  // Merged blank spacer column I1:I27 with intact thick borders
  fillMergedRegion(s2Rows, s2Merges, 1, 9, 27, 9, sSpacerMerged);

  // Row 2 Headers
  const s2Headers = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Weekly Hours'];
  s2Headers.forEach((h, i) => {
    setCell(s2Rows, 2, { col: i + 1, style: i === 7 ? sWeeklyHdr : sBlueHeader, type: 's', v: h }, 24);
  });
  const s2RightHeaders = ['SHIFTS', 'DAYS', 'HOURS', 'AMOUNT'];
  s2RightHeaders.forEach((h, i) => {
    setCell(s2Rows, 2, { col: 10 + i, style: sBlueHeader, type: 's', v: h }, 24);
  });

  for (let w = 0; w < NUMBER_OF_WEEKS; w++) {
    const baseR = 3 + w * 5;
    const weekly = computeWeeklyHours(store, cycle, w);
    const sleepText = weekly.sleeps === 0 ? '0 Sleep' : weekly.sleeps === 1 ? '1 Sleep' : `${weekly.sleeps} Sleeps`;
    const hrText = `${exactNumber(weekly.hours)} ${weekly.hours === 1 ? 'Hour' : 'Hours'}\n+\n${sleepText}`;
    fillMergedRegion(s2Rows, s2Merges, baseR, 8, baseR + 4, 8, sWeeklyBody, { type: 's', v: hrText }, 20);

    for (let d = 0; d < DAYS_PER_WEEK; d++) {
      const col = d + 1;
      const dt = gridCellDate(cycle, w, d);
      if (!isInCycle(dt, cycle)) {
        fillMergedRegion(s2Rows, s2Merges, baseR, col, baseR + 4, col, sOutCycle, { type: 's', v: 'X' }, 20);
        continue;
      }
      const key = makeDateKey(dt);
      const rec = store[key] ? normalizeRecord(store[key]) : emptyRecord();
      const isOffDay = !isWorkShift(rec.s1) && !isWorkShift(rec.s2);
      const s1Th = colorsForShift(rec.s1);
      const s2Th = colorsForShift(rec.s2);

      setCell(s2Rows, baseR, { col, style: sDateMint, type: 's', v: formatDayMonthShort(dt) }, 20);
      setCell(s2Rows, baseR + 1, {
        col,
        style: styles.get({ fontColor: s1Th.font, bg: s1Th.background, border: 'thick' }),
        type: 's',
        v: isOffDay ? OFF : rec.s1,
      }, 20);
      setCell(s2Rows, baseR + 2, {
        col,
        style: isWorkShift(rec.s1) ? styles.get({ fontColor: s1Th.hoursFont, bg: s1Th.background, border: 'thick' }) : sPlainTxt,
        type: isWorkShift(rec.s1) ? 's' : 'blank',
        v: rec.s1 === ANNUAL_LEAVE ? '-' : isWorkShift(rec.s1) ? `${formatHoursOneDecimal(rec.h1)} Hrs` : '',
      }, 20);
      setCell(s2Rows, baseR + 3, {
        col,
        style: rec.s2 ? styles.get({ fontColor: s2Th.font, bg: s2Th.background, border: 'thick' }) : sPlainTxt,
        type: isOffDay || rec.s2 ? 's' : 'blank',
        v: isOffDay ? OFF : rec.s2,
      }, 20);
      setCell(s2Rows, baseR + 4, {
        col,
        style: isWorkShift(rec.s2) ? styles.get({ fontColor: s2Th.hoursFont, bg: s2Th.background, border: 'thick' }) : sPlainTxt,
        type: isWorkShift(rec.s2) ? 's' : 'blank',
        v: isWorkShift(rec.s2) ? `${formatHoursOneDecimal(rec.h2)} Hrs` : '',
      }, 20);
    }
  }

  TRACKED_SHIFTS.forEach((sh, i) => {
    const r = 3 + i;
    setCell(s2Rows, r, { col: 10, style: sPlainTxt, type: 's', v: sh });
    setCell(s2Rows, r, { col: 11, style: sPlainTxt, type: 'n', v: payroll.counts[sh] || 0 });
    setCell(s2Rows, r, { col: 12, style: sPlainTxt, type: 'n', v: Number(exactNumber(payroll.hours[sh] || 0)) });
    setCell(s2Rows, r, { col: 13, style: sPlainCur, type: 'n', v: payroll.amounts[sh] || 0 });
  });

  fillMergedRegion(s2Rows, s2Merges, 9, 10, 9, 11, sPlainTxt, { type: 's', v: `Off: ${payroll.dayOffCount}` });
  fillMergedRegion(s2Rows, s2Merges, 9, 12, 9, 13, sPlainTxt, { type: 's', v: `Worked: ${payroll.workedDays}` });

  const s2MergedTotals: [number, number, string][] = [
    [10, sTotalGrey, `Total Hours: ${exactNumber(payroll.totalHours)}`],
    [11, sGrossTxt, `Grosspay: ${formatCurrency(payroll.grossPay)}`],
    [12, sDedTxt, `Deductions: ${formatCurrency(payroll.totalDeductions)}`],
    [13, sNetTxt, `Netpay: ${formatCurrency(payroll.netPay)}`],
  ];
  for (const [r, st, txt] of s2MergedTotals) {
    fillMergedRegion(s2Rows, s2Merges, r, 10, r, 13, st, { type: 's', v: txt });
  }

  // Merged blank Bar Chart area J14:M27 with intact thick borders
  fillMergedRegion(s2Rows, s2Merges, 14, 10, 27, 13, sBlankMerged);

  const sheet2Xml = buildWorksheetXml({
    cols: [
      { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 },
      { width: 15 }, { width: 3 }, { width: 20 }, { width: 8 }, { width: 9 }, { width: 14 },
    ],
    rows: s2Rows,
    merges: s2Merges,
    freezeRows: 2,
  });

  /* ==================== SHEET 3: SETTINGS ==================== */
  const s3Rows = new Map<number, RowEntry>();
  const s3Merges: string[] = [];

  // Title banner A1:H2 + blank merged spacer A3:H3
  fillMergedRegion(s3Rows, s3Merges, 1, 1, 2, 8, sNavyHeader, { type: 's', v: cycle.title }, 22);
  fillMergedRegion(s3Rows, s3Merges, 3, 1, 3, 8, sBlankMerged, undefined, 16);

  // RATES header A4:B4 + blank center box C4:E19 + right cycle headers F4:H4
  fillMergedRegion(s3Rows, s3Merges, 4, 1, 4, 2, sNavySub, { type: 's', v: 'RATES' }, 22);
  fillMergedRegion(s3Rows, s3Merges, 4, 3, 19, 5, sBlankMerged);
  setCell(s3Rows, 4, { col: 6, style: sNavySub, type: 's', v: 'PAYMENT CYCLE' }, 22);
  setCell(s3Rows, 4, { col: 7, style: sNavySub, type: 's', v: 'NET PAY' }, 22);
  setCell(s3Rows, 4, { col: 8, style: sNavySub, type: 's', v: 'DEDUCTIONS' }, 22);

  const rateEntries: [number, string, number][] = [
    [5, 'Day Rate', rates.day],
    [6, 'Sleep-In Rate', rates.sleep],
    [7, 'Bank Holiday Rate', rates.bh],
  ];
  for (const [r, label, val] of rateEntries) {
    setCell(s3Rows, r, { col: 1, style: sPlainTxt, type: 's', v: label }, 22);
    setCell(s3Rows, r, { col: 2, style: sPlainCur, type: 'n', v: val });
  }

  comparison.slice(0, 3).forEach((item, idx) => {
    const r = 5 + idx;
    setCell(s3Rows, r, { col: 6, style: item.isCurrent ? sDateMint : sPlainTxt, type: 's', v: item.label });
    setCell(s3Rows, r, { col: 7, style: item.isCurrent ? sNetCur : sPlainCur, type: 'n', v: item.netPay });
    setCell(s3Rows, r, { col: 8, style: item.isCurrent ? sDedCur : sPlainCur, type: 'n', v: item.deductions });
  });

  // Blank merged spacer A8:B8 + Blank merged right box F8:H19
  fillMergedRegion(s3Rows, s3Merges, 8, 1, 8, 2, sBlankMerged, undefined, 16);
  fillMergedRegion(s3Rows, s3Merges, 8, 6, 19, 8, sBlankMerged);

  // FORMULA USED header A9:B9
  fillMergedRegion(s3Rows, s3Merges, 9, 1, 9, 2, sNavySub, { type: 's', v: 'FORMULA USED' }, 22);

  setCell(s3Rows, 10, { col: 1, style: sPlainTxt, type: 's', v: 'Tax-free Threshold' }, 22);
  setCell(s3Rows, 10, { col: 2, style: sPlainCur, type: 'n', v: thresholds.tf });
  setCell(s3Rows, 11, { col: 1, style: sPlainTxt, type: 's', v: 'Pension Threshold' }, 22);
  setCell(s3Rows, 11, { col: 2, style: sPlainCur, type: 'n', v: thresholds.pt });

  const formulaTextRows: [string, string][] = [
    ['Pension Contribution', '(Gross Pay − Pension Threshold) × 5%'],
    ['Pension Tax Relief', '20% × Pension Contribution'],
    ['Pension Deduction', 'Pension Contribution − Pension Tax Relief'],
    ['Employer Contribution', '(Gross Pay − Pension Threshold) × 3%'],
    ['Taxable Income', 'Gross Pay − Tax-free Threshold'],
    ['Income Tax', 'Taxable Income × 20%'],
    ['National Insurance', 'Taxable Income × 8%'],
    ['Net Pay', 'Gross Pay − (Pension Deduction + Income Tax + National Insurance)'],
  ];
  formulaTextRows.forEach(([lbl, expr], idx) => {
    const r = 12 + idx;
    setCell(s3Rows, r, { col: 1, style: sPlainTxt, type: 's', v: lbl }, 24);
    setCell(s3Rows, r, { col: 2, style: sPlainTxt, type: 's', v: expr });
  });

  // Footer banner A20:H20
  fillMergedRegion(s3Rows, s3Merges, 20, 1, 20, 8, sNavySub, undefined, 20);

  const sheet3Xml = buildWorksheetXml({
    cols: [
      { width: 32 }, { width: 32 }, { width: 10 }, { width: 10 }, { width: 10 },
      { width: 18 }, { width: 16 }, { width: 16 },
    ],
    rows: s3Rows,
    merges: s3Merges,
  });

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Pay Calculator" sheetId="1" r:id="rId1"/>
    <sheet name="Calendar" sheetId="2" r:id="rId2"/>
    <sheet name="Settings" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildStoredZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
    { name: 'xl/styles.xml', content: styles.toXml() },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
    { name: 'xl/worksheets/sheet3.xml', content: sheet3Xml },
  ]);
}
