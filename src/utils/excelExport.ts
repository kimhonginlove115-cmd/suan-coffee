import type ExcelJS from 'exceljs';
import type { AppLang, FinanceEntry, Order } from '../types';
import { CAFE_ASSETS, resolveAssetUrl } from './cafeUtils';

// ---- Shop Logo PNG Base64 Loader (Canvas-normalized rounded emblem for ExcelJS) ----
function renderImageToEmblemDataUrl(src: string, timeoutMs = 2800): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (dataUrl: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(dataUrl);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        const pad = 6;
        const box = size - pad * 2;
        const radius = 32;

        // Crisp white rounded emblem backing so logo pops cleanly on dark emerald header
        ctx.save();
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(pad, pad, box, box, radius);
        } else {
          ctx.rect(pad, pad, box, box);
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#A7F3D0';
        ctx.stroke();
        ctx.clip();

        const imgW = img.naturalWidth || img.width || size;
        const imgH = img.naturalHeight || img.height || size;
        const scale = Math.max(box / imgW, box / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const dx = (size - drawW) / 2;
        const dy = (size - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
        ctx.restore();

        finish(canvas.toDataURL('image/png'));
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function loadShopLogoBase64(logoImg?: string): Promise<string | undefined> {
  const primary = resolveAssetUrl(logoImg, CAFE_ASSETS.logoEmblem);
  const dataUrl = await renderImageToEmblemDataUrl(primary);
  if (dataUrl) return dataUrl;
  if (primary !== CAFE_ASSETS.logoEmblem) {
    const fallbackUrl = await renderImageToEmblemDataUrl(CAFE_ASSETS.logoEmblem);
    if (fallbackUrl) return fallbackUrl;
  }
  return undefined;
}

// ---- Sheet Spec & Style Definitions ----
const STYLE = {
  DEFAULT: 0,
  BANNER_TITLE: 1,
  BANNER_SUBTITLE: 2,
  SECTION_HEADER: 3,
  TABLE_HEADER: 4,
  TABLE_HEADER_RIGHT: 5,
  TABLE_HEADER_CENTER: 6,
  CELL_TEXT: 7,
  CELL_TEXT_ALT: 8,
  CELL_TEXT_MUTED: 9,
  CELL_CENTER: 10,
  CELL_CENTER_ALT: 11,
  CELL_USD: 12,
  CELL_USD_ALT: 13,
  CELL_INCOME_USD: 14,
  CELL_INCOME_USD_ALT: 15,
  CELL_EXPENSE_USD: 16,
  CELL_EXPENSE_USD_ALT: 17,
  CELL_KHR: 18,
  CELL_KHR_ALT: 19,
  CELL_PERCENT: 20,
  CELL_PERCENT_ALT: 21,
  CELL_INT: 22,
  CELL_INT_ALT: 23,
  STATUS_INCOME: 24,
  STATUS_EXPENSE: 25,
  STATUS_PAID: 26,
  STATUS_UNPAID: 27,
  STATUS_NEUTRAL: 28,
  TOTAL_LABEL: 29,
  TOTAL_CENTER: 30,
  TOTAL_INT: 31,
  TOTAL_USD: 32,
  TOTAL_EXPENSE_USD: 33,
  TOTAL_KHR: 34,
  TOTAL_EXPENSE_KHR: 35,
  TOTAL_PERCENT: 36,
  NET_PROFIT: 37,
  NET_PROFIT_KHR: 38,
  NET_LOSS: 39,
  NET_LOSS_KHR: 40,
  KPI_LABEL_INCOME: 41,
  KPI_LABEL_EXPENSE: 42,
  KPI_LABEL_NET: 43,
  KPI_LABEL_MARGIN: 44,
  KPI_VAL_INCOME: 45,
  KPI_VAL_EXPENSE: 46,
  KPI_VAL_PROFIT: 47,
  KPI_VAL_LOSS: 48,
  KPI_VAL_MARGIN: 49,
  KPI_VAL_INT: 50,
  KPI_SUB_KHR: 51,
  KPI_SUB_TEXT: 52,
  LOGO_BOX: 53,
  CELL_TEXT_MUTED_ALT: 54,
} as const;

type StyleId = (typeof STYLE)[keyof typeof STYLE];

interface CellSpec {
  v?: string | number | null;
  f?: string;
  s?: StyleId;
  colSpan?: number;
  rowSpan?: number;
}

interface RowSpec {
  cells: CellSpec[];
  height?: number;
}

interface SheetSpec {
  name: string;
  rows: RowSpec[];
  colWidths?: number[];
  freezeRow?: number;
  autoFilterRef?: string;
  showGridLines?: boolean;
  logoColSpan?: number;
}

const FMT_USD = '"$"#,##0.00;"-$"#,##0.00;"$0.00"';
const FMT_KHR = '#,##0" ៛";-#,##0" ៛";"0 ៛"';
const FMT_PCT = '0.0%';
const FMT_INT = '#,##0';

const fillSolid = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});

const BORDER_ROW: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
  right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
};

const BORDER_TOTAL: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: 'FF0D4A3E' } },
  bottom: { style: 'double', color: { argb: 'FF0D4A3E' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const BORDER_SECTION: Partial<ExcelJS.Borders> = {
  bottom: { style: 'medium', color: { argb: 'FF0D4A3E' } },
};

const BORDER_KPI_SIDES: Partial<ExcelJS.Borders> = {
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const BORDER_KPI_BOTTOM: Partial<ExcelJS.Borders> = {
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function getExcelJsStyle(id: StyleId): Partial<ExcelJS.Style> {
  const fBase = 'Arial';
  switch (id) {
    case STYLE.BANNER_TITLE:
      return {
        font: { name: fBase, size: 15, bold: true, color: { argb: 'FFFFFFFF' } },
        fill: fillSolid('FF0D4A3E'),
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.BANNER_SUBTITLE:
      return {
        font: { name: fBase, size: 10, color: { argb: 'FF0F3D33' } },
        fill: fillSolid('FFE8F2EF'),
        border: BORDER_SECTION,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.LOGO_BOX:
      return {
        font: { name: fBase, size: 12, bold: true, color: { argb: 'FFFFFFFF' } },
        fill: fillSolid('FF0D4A3E'),
        border: BORDER_SECTION,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.SECTION_HEADER:
      return {
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF0D4A3E' } },
        fill: fillSolid('FFE8F2EF'),
        border: BORDER_SECTION,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.TABLE_HEADER:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } },
        fill: fillSolid('FF0D4A3E'),
        border: BORDER_ROW,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.TABLE_HEADER_RIGHT:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } },
        fill: fillSolid('FF0D4A3E'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle', wrapText: true },
      };
    case STYLE.TABLE_HEADER_CENTER:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } },
        fill: fillSolid('FF0D4A3E'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.CELL_TEXT:
      return {
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.CELL_TEXT_ALT:
      return {
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.CELL_TEXT_MUTED:
      return {
        font: { name: fBase, size: 10, color: { argb: 'FF64748B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.CELL_TEXT_MUTED_ALT:
      return {
        font: { name: fBase, size: 10, color: { argb: 'FF64748B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      };
    case STYLE.CELL_CENTER:
      return {
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.CELL_CENTER_ALT:
      return {
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.CELL_USD:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_USD_ALT:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_INCOME_USD:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF047857' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_INCOME_USD_ALT:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF047857' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_EXPENSE_USD:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFDC2626' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_EXPENSE_USD_ALT:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFDC2626' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_KHR_ALT:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_PERCENT:
      return {
        numFmt: FMT_PCT,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_PERCENT_ALT:
      return {
        numFmt: FMT_PCT,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_INT:
      return {
        numFmt: FMT_INT,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.CELL_INT_ALT:
      return {
        numFmt: FMT_INT,
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_ROW,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.STATUS_INCOME:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF047857' } },
        fill: fillSolid('FFECFDF5'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.STATUS_EXPENSE:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFDC2626' } },
        fill: fillSolid('FFFEF2F2'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.STATUS_PAID:
      return {
        font: { name: fBase, size: 11, bold: true, color: { argb: 'FF065F46' } },
        fill: fillSolid('FFD1FAE5'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.STATUS_UNPAID:
      return {
        font: { name: fBase, size: 10, bold: true, color: { argb: 'FF92400E' } },
        fill: fillSolid('FFFEF3C7'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.STATUS_NEUTRAL:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        fill: fillSolid('FFF1F5F9'),
        border: BORDER_ROW,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.TOTAL_LABEL:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'left', vertical: 'middle', indent: 1 },
      };
    case STYLE.TOTAL_CENTER:
      return {
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.TOTAL_INT:
      return {
        numFmt: FMT_INT,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.TOTAL_USD:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF0D4A3E' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.TOTAL_EXPENSE_USD:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFDC2626' } },
        fill: fillSolid('FFFEE2E2'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.TOTAL_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF0D4A3E' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.TOTAL_EXPENSE_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FFDC2626' } },
        fill: fillSolid('FFFEE2E2'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.TOTAL_PERCENT:
      return {
        numFmt: FMT_PCT,
        font: { name: fBase, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        fill: fillSolid('FFE2E8F0'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.NET_PROFIT:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF065F46' } },
        fill: fillSolid('FFD1FAE5'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.NET_PROFIT_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF065F46' } },
        fill: fillSolid('FFD1FAE5'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.NET_LOSS:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF991B1B' } },
        fill: fillSolid('FFFEE2E2'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.NET_LOSS_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 11.5, bold: true, color: { argb: 'FF991B1B' } },
        fill: fillSolid('FFFEE2E2'),
        border: BORDER_TOTAL,
        alignment: { horizontal: 'right', vertical: 'middle' },
      };
    case STYLE.KPI_LABEL_INCOME:
      return {
        font: { name: fBase, size: 9.5, bold: true, color: { argb: 'FF475569' } },
        fill: fillSolid('FFECFDF5'),
        border: { ...BORDER_KPI_SIDES, top: { style: 'medium', color: { argb: 'FF047857' } } },
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.KPI_LABEL_EXPENSE:
      return {
        font: { name: fBase, size: 9.5, bold: true, color: { argb: 'FF475569' } },
        fill: fillSolid('FFFEF2F2'),
        border: { ...BORDER_KPI_SIDES, top: { style: 'medium', color: { argb: 'FFDC2626' } } },
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.KPI_LABEL_NET:
      return {
        font: { name: fBase, size: 9.5, bold: true, color: { argb: 'FF475569' } },
        fill: fillSolid('FFE8F2EF'),
        border: { ...BORDER_KPI_SIDES, top: { style: 'medium', color: { argb: 'FF0D4A3E' } } },
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.KPI_LABEL_MARGIN:
      return {
        font: { name: fBase, size: 9.5, bold: true, color: { argb: 'FF475569' } },
        fill: fillSolid('FFF8FAFC'),
        border: { ...BORDER_KPI_SIDES, top: { style: 'medium', color: { argb: 'FF0D4A3E' } } },
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    case STYLE.KPI_VAL_INCOME:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FF047857' } },
        fill: fillSolid('FFECFDF5'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_VAL_EXPENSE:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FFDC2626' } },
        fill: fillSolid('FFFEF2F2'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_VAL_PROFIT:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FF065F46' } },
        fill: fillSolid('FFD1FAE5'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_VAL_LOSS:
      return {
        numFmt: FMT_USD,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FF991B1B' } },
        fill: fillSolid('FFFEE2E2'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_VAL_MARGIN:
      return {
        numFmt: FMT_PCT,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FF0D4A3E' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_VAL_INT:
      return {
        numFmt: FMT_INT,
        font: { name: fBase, size: 14, bold: true, color: { argb: 'FF0D4A3E' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_KPI_SIDES,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_SUB_KHR:
      return {
        numFmt: FMT_KHR,
        font: { name: fBase, size: 9.5, color: { argb: 'FF475569' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_KPI_BOTTOM,
        alignment: { horizontal: 'center', vertical: 'middle' },
      };
    case STYLE.KPI_SUB_TEXT:
      return {
        font: { name: fBase, size: 9.5, color: { argb: 'FF475569' } },
        fill: fillSolid('FFF8FAFC'),
        border: BORDER_KPI_BOTTOM,
        alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      };
    default:
      return {
        font: { name: fBase, size: 10.5, color: { argb: 'FF1E293B' } },
        alignment: { vertical: 'middle' },
      };
  }
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  let base = raw.replace(/[:\\/?*\[\]]/g, ' ').trim() || 'Sheet';
  if (base.length > 31) base = base.slice(0, 31).trim();
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function makeSheetBannerRows(params: {
  title: string;
  subtitle: string;
  totalCols: number;
  logoColSpan: number;
  hasLogo: boolean;
}): RowSpec[] {
  const { title, subtitle, totalCols, logoColSpan, hasLogo } = params;
  if (!hasLogo) {
    return [
      {
        height: 40,
        cells: [{ v: title, s: STYLE.BANNER_TITLE, colSpan: totalCols }],
      },
      {
        height: 26,
        cells: [{ v: subtitle, s: STYLE.BANNER_SUBTITLE, colSpan: totalCols }],
      },
    ];
  }
  const textSpan = Math.max(1, totalCols - logoColSpan);
  return [
    {
      height: 40,
      cells: [
        { v: '', s: STYLE.LOGO_BOX, colSpan: logoColSpan, rowSpan: 2 },
        { v: title, s: STYLE.BANNER_TITLE, colSpan: textSpan },
      ],
    },
    {
      height: 26,
      cells: [{ v: subtitle, s: STYLE.BANNER_SUBTITLE, colSpan: textSpan }],
    },
  ];
}

async function buildXlsxBlobWithExcelJs(sheets: SheetSpec[], logoBase64?: string): Promise<Blob> {
  const ExcelJsModule = await import('exceljs');
  const ExcelCtor = (ExcelJsModule.default || ExcelJsModule) as typeof ExcelJS;
  const workbook = new ExcelCtor.Workbook();
  workbook.creator = 'POS & Accounting';
  workbook.created = new Date();
  workbook.calcProperties = { fullCalcOnLoad: true };

  const hasLogo = Boolean(logoBase64);
  const logoImageId =
    hasLogo && logoBase64
      ? workbook.addImage({
          base64: logoBase64,
          extension: 'png',
        })
      : null;

  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    const safeName = sanitizeSheetName(sheet.name, usedNames);
    const ws = workbook.addWorksheet(safeName, {
      views: [
        {
          state: sheet.freezeRow && sheet.freezeRow > 0 ? 'frozen' : 'normal',
          ySplit: sheet.freezeRow && sheet.freezeRow > 0 ? sheet.freezeRow : 0,
          showGridLines: sheet.showGridLines !== false,
        },
      ],
      pageSetup: {
        orientation: 'landscape',
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: {
          left: 0.35,
          right: 0.35,
          top: 0.45,
          bottom: 0.45,
          header: 0.25,
          footer: 0.25,
        },
      },
    });

    // Apply column widths up front
    if (sheet.colWidths && sheet.colWidths.length > 0) {
      ws.columns = sheet.colWidths.map((w) => ({ width: w }));
    }

    // Track cells covered by rowSpan/colSpan so subsequent rows start at the next open column
    const covered = new Map<string, StyleId>();
    const merges: Array<[number, number, number, number]> = [];

    sheet.rows.forEach((rowSpec, rIdx) => {
      const rowNum = rIdx + 1;
      const xlRow = ws.getRow(rowNum);
      if (rowSpec.height) {
        xlRow.height = rowSpec.height;
      }

      let cIdx = 0; // 0-based
      const flushCovered = () => {
        while (covered.has(`${rIdx}:${cIdx}`)) {
          const styleId = covered.get(`${rIdx}:${cIdx}`)!;
          const cell = xlRow.getCell(cIdx + 1);
          cell.style = getExcelJsStyle(styleId);
          cIdx++;
        }
      };

      for (const spec of rowSpec.cells) {
        flushCovered();

        const colNum = cIdx + 1; // 1-based
        const span = Math.max(1, Number(spec.colSpan || 1));
        const rSpan = Math.max(1, Number(spec.rowSpan || 1));
        const styleId = spec.s ?? STYLE.DEFAULT;
        const xlStyle = getExcelJsStyle(styleId);

        const cell = xlRow.getCell(colNum);
        if (spec.f) {
          cell.value = {
            formula: spec.f,
            result: spec.v !== undefined && spec.v !== null ? spec.v : undefined,
          };
        } else if (spec.v !== undefined && spec.v !== null && spec.v !== '') {
          cell.value = spec.v;
        } else {
          cell.value = null;
        }
        cell.style = xlStyle;

        if (span > 1 || rSpan > 1) {
          merges.push([rowNum, colNum, rowNum + rSpan - 1, colNum + span - 1]);
          for (let dr = 0; dr < rSpan; dr++) {
            for (let dc = 0; dc < span; dc++) {
              if (dr === 0 && dc === 0) continue;
              if (dr === 0) {
                xlRow.getCell(colNum + dc).style = xlStyle;
              } else {
                covered.set(`${rIdx + dr}:${cIdx + dc}`, styleId);
              }
            }
          }
        }
        cIdx += span;
      }

      flushCovered();
      xlRow.commit();
    });

    for (const [r1, c1, r2, c2] of merges) {
      ws.mergeCells(r1, c1, r2, c2);
    }

    if (sheet.autoFilterRef) {
      ws.autoFilter = sheet.autoFilterRef;
    }

    // Place embedded shop logo cleanly centered inside the left dark-emerald header block
    if (logoImageId !== null) {
      const logoSpan = Math.max(1, sheet.logoColSpan || 1);
      const colOffset = logoSpan >= 2 ? 0.78 : 0.24;
      ws.addImage(logoImageId, {
        tl: { col: colOffset, row: 0.22 },
        ext: { width: 62, height: 62 },
        editAs: 'oneCell',
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildFileSlug(brandTitle?: string): string {
  return (
    String(brandTitle || 'shop')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'shop'
  );
}

// ---- Unified Finance Ledger Row ----
export interface UnifiedLedgerRow {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
  type: 'income' | 'expense';
  source: 'order' | 'manual';
  category: string;
  title: string;
  paymentMethod: string;
  amount: number;
  note?: string;
  isArchivedOrder?: boolean;
  sourceOrderId?: string;
  orderPaid?: boolean;
}

export interface FinanceExportParams {
  shopName: string;
  brandTitle: string;
  logoImg?: string;
  lang: AppLang;
  periodLabel: string;
  khrRate: number;
  includeOrders: boolean;
  verifiedOrdersOnly: boolean;
  orders: Order[];
  manualEntries: FinanceEntry[];
  ledgerRows: UnifiedLedgerRow[];
  summary: {
    orderIncome: number;
    manualIncome: number;
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
    marginPercent: number;
    cashNet: number;
    khqrNet: number;
    bankNet: number;
  };
  expenseCategories: Array<{ category: string; count: number; total: number }>;
  incomeCategories: Array<{ category: string; count: number; total: number }>;
}

export async function exportFinanceWorkbookXlsx(params: FinanceExportParams): Promise<void> {
  const {
    shopName,
    brandTitle,
    logoImg,
    lang,
    periodLabel,
    khrRate,
    orders,
    ledgerRows,
    summary,
    expenseCategories,
    incomeCategories,
  } = params;
  const isEn = lang === 'en';
  const generatedStr = new Date().toLocaleString();
  const rate = Math.max(100, Number(khrRate) || 4100);
  const marginRatio = summary.totalIncome > 0 ? summary.netProfit / summary.totalIncome : 0;
  const walletTotalUsd = summary.cashNet + summary.khqrNet + summary.bankNet;
  const archivedCount = ledgerRows.filter((r) => r.isArchivedOrder).length;
  const logoBase64 = await loadShopLogoBase64(logoImg);
  const hasLogo = Boolean(logoBase64);
  const shopDisplay = shopName || brandTitle;

  // ---- Sheet 1: Executive Summary & P&L (5-column clean horizontal row layout) ----
  const summaryRows: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Financial Report & Profit Statement' : 'របាយការណ៍ហិរញ្ញវត្ថុ ចំណូល ចំណាយ & ចំណេញសុទ្ធ'}`,
      subtitle: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   ·   ${isEn ? 'Rate' : 'អត្រាប្តូរប្រាក់'}: $1 = ${rate.toLocaleString()} ៛   ·   ${isEn ? 'Generated' : 'ទាញយកនៅ'}: ${generatedStr}`,
      totalCols: 5,
      logoColSpan: 1,
      hasLogo,
    }),
    // Row 3 spacer
    { height: 12, cells: [] },
    // Row 4: Horizontal 5-Card KPI Strip Labels
    {
      height: 24,
      cells: [
        { v: isEn ? 'TRANSACTIONS' : 'ប្រតិបត្តិការសរុប', s: STYLE.KPI_LABEL_MARGIN },
        { v: isEn ? 'TOTAL INCOME' : 'ចំណូលសរុប (+)', s: STYLE.KPI_LABEL_INCOME },
        { v: isEn ? 'TOTAL EXPENSES' : 'ចំណាយសរុប (-)', s: STYLE.KPI_LABEL_EXPENSE },
        { v: isEn ? 'NET PROFIT / LOSS' : 'ចំណេញ / ខាតសុទ្ធ', s: STYLE.KPI_LABEL_NET },
        { v: isEn ? 'NET MARGIN %' : 'អត្រាចំណេញសុទ្ធ (%)', s: STYLE.KPI_LABEL_MARGIN },
      ],
    },
    // Row 5: Horizontal KPI Main Figures (live formulas referencing P&L rows 12, 13, 14)
    {
      height: 36,
      cells: [
        { v: ledgerRows.length, s: STYLE.KPI_VAL_INT },
        { f: 'C12', v: Number(summary.totalIncome.toFixed(2)), s: STYLE.KPI_VAL_INCOME },
        { f: 'C13', v: Number(summary.totalExpense.toFixed(2)), s: STYLE.KPI_VAL_EXPENSE },
        {
          f: 'C14',
          v: Number(summary.netProfit.toFixed(2)),
          s: summary.netProfit >= 0 ? STYLE.KPI_VAL_PROFIT : STYLE.KPI_VAL_LOSS,
        },
        { f: 'IF(C12>0,C14/C12,0)', v: Number(marginRatio.toFixed(4)), s: STYLE.KPI_VAL_MARGIN },
      ],
    },
    // Row 6: Horizontal KPI Sub-metrics in KHR / Health
    {
      height: 24,
      cells: [
        { v: `${orders.length + archivedCount} ${isEn ? 'orders' : 'វិក្កយបត្រ'}`, s: STYLE.KPI_SUB_TEXT },
        { f: 'D12', v: Math.round(summary.totalIncome * rate), s: STYLE.KPI_SUB_KHR },
        { f: 'D13', v: Math.round(summary.totalExpense * rate), s: STYLE.KPI_SUB_KHR },
        { f: 'D14', v: Math.round(summary.netProfit * rate), s: STYLE.KPI_SUB_KHR },
        {
          v:
            summary.netProfit >= 0
              ? isEn
                ? 'Healthy Profit'
                : 'ស្ថានភាពចំណេញល្អ'
              : isEn
                ? 'Deficit Warning'
                : 'ចំណាយលើសចំណូល',
          s: STYLE.KPI_SUB_TEXT,
        },
      ],
    },
    // Row 7 spacer
    { height: 14, cells: [] },
    // Row 8: Section 1 Header
    {
      height: 30,
      cells: [
        {
          v: isEn ? '1. Profit & Loss Overview (P&L)' : '១. របាយការណ៍លទ្ធផលចំណូល ចំណាយ & ចំណេញសុទ្ធ',
          s: STYLE.SECTION_HEADER,
          colSpan: 5,
        },
      ],
    },
    // Row 9: Table Header
    {
      height: 30,
      cells: [
        { v: isEn ? 'No.' : 'ល.រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Line Item' : 'បរិយាយមុខចំណូល-ចំណាយ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Amount (USD)' : 'ទឹកប្រាក់ (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Amount (KHR)' : 'ទឹកប្រាក់ (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Notes / Breakdown' : 'សម្គាល់ & ព័ត៌មានលម្អិត', s: STYLE.TABLE_HEADER },
      ],
    },
    // Row 10: Order Sales
    {
      height: 27,
      cells: [
        { v: 1, s: STYLE.CELL_CENTER },
        { v: isEn ? 'Order Sales Revenue (POS & Online)' : 'ចំណូលពីការលក់ (Orders ក្នុងប្រព័ន្ធ)', s: STYLE.CELL_TEXT },
        { v: Number(summary.orderIncome.toFixed(2)), s: STYLE.CELL_INCOME_USD },
        { f: `ROUND(C10*${rate},0)`, v: Math.round(summary.orderIncome * rate), s: STYLE.CELL_KHR },
        {
          v: params.includeOrders
            ? `${orders.length + archivedCount} ${isEn ? 'orders' : 'វិក្កយបត្រ'}${params.verifiedOrdersOnly ? (isEn ? ' (Verified Paid Only)' : ' (តែទូទាត់រួច)') : ''}`
            : isEn
              ? 'Excluded by filter'
              : 'បានបិទមិនរាប់បញ្ចូល',
          s: STYLE.CELL_TEXT_MUTED,
        },
      ],
    },
    // Row 11: Additional Manual Income
    {
      height: 27,
      cells: [
        { v: 2, s: STYLE.CELL_CENTER_ALT },
        { v: isEn ? 'Additional Manual Income' : 'ចំណូលបន្ថែមផ្សេងទៀត (កត់ត្រាដៃ)', s: STYLE.CELL_TEXT_ALT },
        { v: Number(summary.manualIncome.toFixed(2)), s: STYLE.CELL_INCOME_USD_ALT },
        { f: `ROUND(C11*${rate},0)`, v: Math.round(summary.manualIncome * rate), s: STYLE.CELL_KHR_ALT },
        { v: isEn ? 'Walk-in, catering & other income' : 'លក់ផ្ទាល់នៅហាង កម្ម៉ង់ពិសេស ឬចំណូលផ្សេងៗ', s: STYLE.CELL_TEXT_MUTED_ALT },
      ],
    },
    // Row 12: Total Income
    {
      height: 28,
      cells: [
        { v: '+', s: STYLE.TOTAL_CENTER },
        { v: isEn ? 'Total Income' : 'ចំណូលសរុប (Total Income)', s: STYLE.TOTAL_LABEL },
        { f: 'C10+C11', v: Number(summary.totalIncome.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: 'D10+D11', v: Math.round(summary.totalIncome * rate), s: STYLE.TOTAL_KHR },
        { v: isEn ? '100% Gross Revenue' : 'ប្រភពចំណូលសរុប (+)', s: STYLE.TOTAL_CENTER },
      ],
    },
    // Row 13: Total Expenses
    {
      height: 28,
      cells: [
        { v: '-', s: STYLE.TOTAL_CENTER },
        { v: isEn ? 'Total Expenses' : 'ចំណាយសរុប (Total Expenses)', s: STYLE.TOTAL_LABEL },
        { v: Number(summary.totalExpense.toFixed(2)), s: STYLE.TOTAL_EXPENSE_USD },
        { f: `ROUND(C13*${rate},0)`, v: Math.round(summary.totalExpense * rate), s: STYLE.TOTAL_EXPENSE_KHR },
        {
          v: `${expenseCategories.length} ${isEn ? 'expense categories' : 'ក្រុមចំណាយ'}`,
          s: STYLE.TOTAL_CENTER,
        },
      ],
    },
    // Row 14: Net Profit
    {
      height: 31,
      cells: [
        { v: '=', s: STYLE.TOTAL_CENTER },
        { v: isEn ? 'Net Profit / (Loss)' : 'ប្រាក់ចំណេញ / ខាតសុទ្ធ (Net Profit)', s: STYLE.TOTAL_LABEL },
        {
          f: 'C12-C13',
          v: Number(summary.netProfit.toFixed(2)),
          s: summary.netProfit >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          f: 'D12-D13',
          v: Math.round(summary.netProfit * rate),
          s: summary.netProfit >= 0 ? STYLE.NET_PROFIT_KHR : STYLE.NET_LOSS_KHR,
        },
        {
          v:
            summary.netProfit >= 0
              ? `${isEn ? 'PROFIT' : 'ចំណេញ'} (${summary.marginPercent.toFixed(1)}%)`
              : `${isEn ? 'LOSS' : 'ខាត'} (${summary.marginPercent.toFixed(1)}%)`,
          s: summary.netProfit >= 0 ? STYLE.STATUS_PAID : STYLE.STATUS_EXPENSE,
        },
      ],
    },
    // Row 15 spacer
    { height: 14, cells: [] },
    // Row 16: Section 2 Header
    {
      height: 30,
      cells: [
        {
          v: isEn ? '2. Net Cashflow by Payment Account' : '២. សមតុល្យសាច់ប្រាក់សុទ្ធតាមគណនីទូទាត់',
          s: STYLE.SECTION_HEADER,
          colSpan: 5,
        },
      ],
    },
    // Row 17: Section 2 Header Row
    {
      height: 30,
      cells: [
        { v: isEn ? 'No.' : 'ល.រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Payment Method' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Net Balance (USD)' : 'សមតុល្យសុទ្ធ (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Net Balance (KHR)' : 'សមតុល្យសុទ្ធ (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Account Description' : 'ប្រភេទកាបូប / គណនី', s: STYLE.TABLE_HEADER },
      ],
    },
    // Row 18: Cash
    {
      height: 27,
      cells: [
        { v: 1, s: STYLE.CELL_CENTER },
        { v: isEn ? 'Cash' : 'សាច់ប្រាក់ (Cash)', s: STYLE.CELL_TEXT },
        { v: Number(summary.cashNet.toFixed(2)), s: summary.cashNet >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { f: `ROUND(C18*${rate},0)`, v: Math.round(summary.cashNet * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'Physical Cash Drawer' : 'ប្រអប់សាច់ប្រាក់ផ្ទាល់នៅបញ្ជរ', s: STYLE.CELL_TEXT_MUTED },
      ],
    },
    // Row 19: KHQR
    {
      height: 27,
      cells: [
        { v: 2, s: STYLE.CELL_CENTER_ALT },
        { v: 'KHQR / ABA', s: STYLE.CELL_TEXT_ALT },
        { v: Number(summary.khqrNet.toFixed(2)), s: summary.khqrNet >= 0 ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_EXPENSE_USD_ALT },
        { f: `ROUND(C19*${rate},0)`, v: Math.round(summary.khqrNet * rate), s: STYLE.CELL_KHR_ALT },
        { v: isEn ? 'ABA / Bakong QR Account' : 'គណនីធនាគារ ABA / Bakong KHQR', s: STYLE.CELL_TEXT_MUTED_ALT },
      ],
    },
    // Row 20: Bank Transfer
    {
      height: 27,
      cells: [
        { v: 3, s: STYLE.CELL_CENTER },
        { v: isEn ? 'Bank Transfer' : 'ធនាគារផ្សេងទៀត (Bank)', s: STYLE.CELL_TEXT },
        { v: Number(summary.bankNet.toFixed(2)), s: summary.bankNet >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { f: `ROUND(C20*${rate},0)`, v: Math.round(summary.bankNet * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'Other Bank Transfers' : 'ផ្ទេរប្រាក់តាមធនាគារផ្សេងៗ', s: STYLE.CELL_TEXT_MUTED },
      ],
    },
    // Row 21: Wallet Total
    {
      height: 30,
      cells: [
        { v: 'Σ', s: STYLE.TOTAL_CENTER },
        { v: isEn ? 'Total Across All Wallets' : 'សមតុល្យសរុបគ្រប់គណនី', s: STYLE.TOTAL_LABEL },
        {
          f: 'SUM(C18:C20)',
          v: Number(walletTotalUsd.toFixed(2)),
          s: walletTotalUsd >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          f: 'SUM(D18:D20)',
          v: Math.round(walletTotalUsd * rate),
          s: walletTotalUsd >= 0 ? STYLE.NET_PROFIT_KHR : STYLE.NET_LOSS_KHR,
        },
        { v: isEn ? 'Reconciled with Net Profit' : 'ផ្ទៀងផ្ទាត់ស្មើនឹងចំណេញ/ខាតសុទ្ធ', s: STYLE.TOTAL_CENTER },
      ],
    },
  ];

  // Add Section 3: Top Expense Categories Preview on Sheet 1
  if (expenseCategories.length > 0) {
    summaryRows.push({ height: 14, cells: [] });
    summaryRows.push({
      height: 30,
      cells: [
        {
          v: isEn ? '3. Top Expense Categories' : '៣. ក្រុមចំណាយសំខាន់ៗប្រចាំគ្រា',
          s: STYLE.SECTION_HEADER,
          colSpan: 5,
        },
      ],
    });
    summaryRows.push({
      height: 30,
      cells: [
        { v: isEn ? 'Rank' : 'លំដាប់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Expense Category' : 'ក្រុមចំណាយ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Total (USD)' : 'សរុប (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (KHR)' : 'សរុប (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Share of Expenses (%)' : 'ភាគរយនៃចំណាយ (%)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    });
    const topExpStartRow = summaryRows.length + 1;
    expenseCategories.slice(0, 6).forEach((cat, idx) => {
      const isAlt = idx % 2 === 1;
      const rNum = topExpStartRow + idx;
      summaryRows.push({
        height: 27,
        cells: [
          { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
          { v: `${cat.category} (${cat.count}x)`, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
          { v: Number(cat.total.toFixed(2)), s: isAlt ? STYLE.CELL_EXPENSE_USD_ALT : STYLE.CELL_EXPENSE_USD },
          { f: `ROUND(C${rNum}*${rate},0)`, v: Math.round(cat.total * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
          {
            f: `IF(C$13>0,C${rNum}/C$13,0)`,
            v: summary.totalExpense > 0 ? Number((cat.total / summary.totalExpense).toFixed(4)) : 0,
            s: isAlt ? STYLE.CELL_PERCENT_ALT : STYLE.CELL_PERCENT,
          },
        ],
      });
    });
  }

  // ---- Sheet 2: Detailed Cashflow Ledger ----
  const chronoRows = [...ledgerRows].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  let running = 0;
  const ledgerHeaderRowIdx = 4;
  const ledgerDataStart = 5;
  const ledgerRowsXml: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Detailed Cashflow Ledger' : 'តារាងបញ្ជីចំណូល និងចំណាយលម្អិត'}`,
      subtitle: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   ·   ${isEn ? 'Transactions' : 'ប្រតិបត្តិការសរុប'}: ${chronoRows.length}   ·   $1 = ${rate.toLocaleString()} ៛`,
      totalCols: 12,
      logoColSpan: 2,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'No.' : 'ល.រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Date' : 'កាលបរិច្ឆេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Category' : 'ក្រុម / ចំណាត់ថ្នាក់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Description' : 'បរិយាយ / មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Source' : 'ប្រភព', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Income (+ $)' : 'ចំណូល (+ $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Expense (- $)' : 'ចំណាយ (- $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Balance ($)' : 'សមតុល្យ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Net (KHR)' : 'សមមូល (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Note' : 'ចំណាំ', s: STYLE.TABLE_HEADER },
      ],
    },
  ];

  let sumLedgerInc = 0;
  let sumLedgerExp = 0;
  chronoRows.forEach((row, idx) => {
    const isAlt = idx % 2 === 1;
    const isInc = row.type === 'income';
    const incVal = isInc ? Number(row.amount || 0) : 0;
    const expVal = !isInc ? Number(row.amount || 0) : 0;
    sumLedgerInc += incVal;
    sumLedgerExp += expVal;
    running += incVal - expVal;
    const rNum = ledgerDataStart + idx;
    const balanceFormula = idx === 0 ? `H${rNum}-I${rNum}` : `J${rNum - 1}+H${rNum}-I${rNum}`;
    const khrSigned = Math.round((incVal - expVal) * rate);

    ledgerRowsXml.push({
      height: 27,
      cells: [
        { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: row.date, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: isInc ? (isEn ? 'Income' : 'ចំណូល') : isEn ? 'Expense' : 'ចំណាយ',
          s: isInc ? STYLE.STATUS_INCOME : STYLE.STATUS_EXPENSE,
        },
        { v: row.category, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: row.title, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: row.paymentMethod, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: row.isArchivedOrder
            ? isEn
              ? 'Order (Saved)'
              : 'វិក្កយបត្រ (រក្សាទុក)'
            : row.source === 'order'
              ? isEn
                ? 'Order'
                : 'វិក្កយបត្រ'
              : isEn
                ? 'Manual'
                : 'សៀវភៅកត់ត្រា',
          s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER,
        },
        {
          v: incVal,
          s: isInc ? (isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD) : isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD,
        },
        {
          v: expVal,
          s: !isInc ? (isAlt ? STYLE.CELL_EXPENSE_USD_ALT : STYLE.CELL_EXPENSE_USD) : isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD,
        },
        { f: balanceFormula, v: Number(running.toFixed(2)), s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { f: `ROUND((H${rNum}-I${rNum})*${rate},0)`, v: khrSigned, s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
        { v: row.note || '', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
      ],
    });
  });

  if (chronoRows.length > 0) {
    const ledgerDataEnd = ledgerDataStart + chronoRows.length - 1;
    const netDiff = sumLedgerInc - sumLedgerExp;
    ledgerRowsXml.push({
      height: 30,
      cells: [
        {
          v: `${isEn ? 'TOTAL' : 'សរុបរួម'} (${chronoRows.length} ${isEn ? 'entries' : 'ប្រតិបត្តិការ'})`,
          s: STYLE.TOTAL_LABEL,
          colSpan: 7,
        },
        { f: `SUM(H${ledgerDataStart}:H${ledgerDataEnd})`, v: Number(sumLedgerInc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(I${ledgerDataStart}:I${ledgerDataEnd})`, v: Number(sumLedgerExp.toFixed(2)), s: STYLE.TOTAL_EXPENSE_USD },
        {
          f: `H${ledgerDataEnd + 1}-I${ledgerDataEnd + 1}`,
          v: Number(netDiff.toFixed(2)),
          s: netDiff >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          f: `SUM(K${ledgerDataStart}:K${ledgerDataEnd})`,
          v: Math.round(netDiff * rate),
          s: netDiff >= 0 ? STYLE.NET_PROFIT_KHR : STYLE.NET_LOSS_KHR,
        },
        { v: '', s: STYLE.TOTAL_LABEL },
      ],
    });
  } else {
    ledgerRowsXml.push({
      height: 28,
      cells: [
        {
          v: isEn ? 'No transactions in selected date range' : 'មិនទាន់មានប្រតិបត្តិការក្នុងរយៈពេលនេះទេ',
          s: STYLE.CELL_CENTER,
          colSpan: 12,
        },
      ],
    });
  }

  // ---- Sheet 3: Daily P&L Summary ----
  const dailyMap = new Map<string, { date: string; count: number; inc: number; exp: number }>();
  for (const r of chronoRows) {
    const cur = dailyMap.get(r.date) || { date: r.date, count: 0, inc: 0, exp: 0 };
    cur.count += 1;
    if (r.type === 'income') cur.inc += Number(r.amount || 0);
    else cur.exp += Number(r.amount || 0);
    dailyMap.set(r.date, cur);
  }
  const dailyList = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const dailyRowsXml: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Daily Income, Expense & Net Profit' : 'សង្ខេបចំណូល ចំណាយ & ចំណេញប្រចាំថ្ងៃ'}`,
      subtitle: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   ·   ${isEn ? 'Active Days' : 'ចំនួនថ្ងៃសរុប'}: ${dailyList.length}   ·   $1 = ${rate.toLocaleString()} ៛`,
      totalCols: 8,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'Date' : 'កាលបរិច្ឆេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Transactions' : 'ចំនួនដង', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Income (+ $)' : 'ចំណូល (+ $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Expense (- $)' : 'ចំណាយ (- $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Daily Net ($)' : 'ចំណេញ/ខាតប្រចាំថ្ងៃ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Daily Net (KHR)' : 'ចំណេញ/ខាត (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Cumulative ($)' : 'សមតុល្យបូកបន្ត ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Status' : 'លទ្ធផល', s: STYLE.TABLE_HEADER_CENTER },
      ],
    },
  ];

  let dailyRunning = 0;
  let dailySumCount = 0;
  let dailySumInc = 0;
  let dailySumExp = 0;
  const dailyStart = 5;
  dailyList.forEach((d, idx) => {
    const isAlt = idx % 2 === 1;
    const net = d.inc - d.exp;
    dailyRunning += net;
    dailySumCount += d.count;
    dailySumInc += d.inc;
    dailySumExp += d.exp;
    const rNum = dailyStart + idx;
    const cumFormula = idx === 0 ? `E${rNum}` : `G${rNum - 1}+E${rNum}`;
    dailyRowsXml.push({
      height: 27,
      cells: [
        { v: d.date, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: d.count, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
        { v: Number(d.inc.toFixed(2)), s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
        { v: Number(d.exp.toFixed(2)), s: isAlt ? STYLE.CELL_EXPENSE_USD_ALT : STYLE.CELL_EXPENSE_USD },
        {
          f: `C${rNum}-D${rNum}`,
          v: Number(net.toFixed(2)),
          s: net >= 0 ? (isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD) : isAlt ? STYLE.CELL_EXPENSE_USD_ALT : STYLE.CELL_EXPENSE_USD,
        },
        { f: `ROUND(E${rNum}*${rate},0)`, v: Math.round(net * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
        { f: cumFormula, v: Number(dailyRunning.toFixed(2)), s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        {
          v: net >= 0 ? (isEn ? 'Profit' : 'ចំណេញ') : isEn ? 'Loss' : 'ខាត',
          s: net >= 0 ? STYLE.STATUS_PAID : STYLE.STATUS_EXPENSE,
        },
      ],
    });
  });

  if (dailyList.length > 0) {
    const dailyEnd = dailyStart + dailyList.length - 1;
    const dailyNet = dailySumInc - dailySumExp;
    dailyRowsXml.push({
      height: 30,
      cells: [
        { v: `${isEn ? 'TOTAL' : 'សរុប'} (${dailyList.length} ${isEn ? 'days' : 'ថ្ងៃ'})`, s: STYLE.TOTAL_LABEL },
        { f: `SUM(B${dailyStart}:B${dailyEnd})`, v: dailySumCount, s: STYLE.TOTAL_INT },
        { f: `SUM(C${dailyStart}:C${dailyEnd})`, v: Number(dailySumInc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(D${dailyStart}:D${dailyEnd})`, v: Number(dailySumExp.toFixed(2)), s: STYLE.TOTAL_EXPENSE_USD },
        {
          f: `C${dailyEnd + 1}-D${dailyEnd + 1}`,
          v: Number(dailyNet.toFixed(2)),
          s: dailyNet >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          f: `SUM(F${dailyStart}:F${dailyEnd})`,
          v: Math.round(dailyNet * rate),
          s: dailyNet >= 0 ? STYLE.NET_PROFIT_KHR : STYLE.NET_LOSS_KHR,
        },
        {
          f: `E${dailyEnd + 1}`,
          v: Number(dailyNet.toFixed(2)),
          s: dailyNet >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          v: dailyNet >= 0 ? (isEn ? 'PROFIT' : 'ចំណេញ') : isEn ? 'LOSS' : 'ខាត',
          s: dailyNet >= 0 ? STYLE.STATUS_PAID : STYLE.STATUS_EXPENSE,
        },
      ],
    });
  } else {
    dailyRowsXml.push({
      height: 28,
      cells: [
        {
          v: isEn ? 'No daily records in selected period' : 'មិនទាន់មានទិន្នន័យប្រចាំថ្ងៃក្នុងរយៈពេលនេះទេ',
          s: STYLE.CELL_CENTER,
          colSpan: 8,
        },
      ],
    });
  }

  // ---- Sheet 4: Category Breakdown ----
  const catRowsXml: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Breakdown by Category' : 'សង្ខេបតាមក្រុមចំណូល និងចំណាយ'}`,
      subtitle: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   ·   $1 = ${rate.toLocaleString()} ៛`,
      totalCols: 6,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Category' : 'ក្រុម / ចំណាត់ថ្នាក់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Count' : 'ចំនួនដង', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (USD)' : 'សរុប (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (KHR)' : 'សរុប (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Share (%)' : 'ភាគរយ (%)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  const pushCatBlock = (
    typeLabel: string,
    subtotalLabel: string,
    items: Array<{ category: string; count: number; total: number }>,
    grandTotal: number,
    isExpenseBlock: boolean
  ) => {
    if (items.length === 0) return;
    const startRow = catRowsXml.length + 1;
    const endRow = startRow + items.length - 1;
    const subtotalRow = endRow + 1;
    items.forEach((it, idx) => {
      const isAlt = idx % 2 === 1;
      const rNum = startRow + idx;
      catRowsXml.push({
        height: 27,
        cells: [
          { v: typeLabel, s: isExpenseBlock ? STYLE.STATUS_EXPENSE : STYLE.STATUS_INCOME },
          { v: it.category, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
          { v: it.count, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
          {
            v: Number(it.total.toFixed(2)),
            s: isExpenseBlock ? (isAlt ? STYLE.CELL_EXPENSE_USD_ALT : STYLE.CELL_EXPENSE_USD) : isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD,
          },
          { f: `ROUND(D${rNum}*${rate},0)`, v: Math.round(it.total * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
          {
            f: `IF(D$${subtotalRow}>0,D${rNum}/D$${subtotalRow},0)`,
            v: grandTotal > 0 ? Number((it.total / grandTotal).toFixed(4)) : 0,
            s: isAlt ? STYLE.CELL_PERCENT_ALT : STYLE.CELL_PERCENT,
          },
        ],
      });
    });

    const sumCount = items.reduce((s, it) => s + it.count, 0);
    const sumAmt = items.reduce((s, it) => s + it.total, 0);
    catRowsXml.push({
      height: 29,
      cells: [
        { v: subtotalLabel, s: STYLE.TOTAL_LABEL, colSpan: 2 },
        { f: `SUM(C${startRow}:C${endRow})`, v: sumCount, s: STYLE.TOTAL_INT },
        {
          f: `SUM(D${startRow}:D${endRow})`,
          v: Number(sumAmt.toFixed(2)),
          s: isExpenseBlock ? STYLE.TOTAL_EXPENSE_USD : STYLE.TOTAL_USD,
        },
        {
          f: `SUM(E${startRow}:E${endRow})`,
          v: Math.round(sumAmt * rate),
          s: isExpenseBlock ? STYLE.TOTAL_EXPENSE_KHR : STYLE.TOTAL_KHR,
        },
        { f: `SUM(F${startRow}:F${endRow})`, v: sumAmt > 0 ? 1 : 0, s: STYLE.TOTAL_PERCENT },
      ],
    });
  };

  pushCatBlock(
    isEn ? 'Expense' : 'ចំណាយ',
    isEn ? 'Subtotal Expenses' : 'សរុបចំណាយតាមក្រុម',
    expenseCategories,
    summary.totalExpense,
    true
  );
  if (expenseCategories.length > 0 && incomeCategories.length > 0) {
    catRowsXml.push({ height: 10, cells: [] });
  }
  pushCatBlock(
    isEn ? 'Income' : 'ចំណូល',
    isEn ? 'Subtotal Income' : 'សរុបចំណូលតាមប្រភព',
    incomeCategories,
    summary.totalIncome,
    false
  );
  if (expenseCategories.length === 0 && incomeCategories.length === 0) {
    catRowsXml.push({
      height: 28,
      cells: [{ v: isEn ? 'No category data' : 'មិនទាន់មានទិន្នន័យ', s: STYLE.CELL_CENTER, colSpan: 6 }],
    });
  }

  // ---- Sheet 5: Orders Sales Sheet ----
  const ordersRowsXml: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Orders Revenue Details' : 'តារាងវិក្កយបត្រលក់ប្រចាំគ្រា'}`,
      subtitle: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   ·   ${isEn ? 'Orders' : 'វិក្កយបត្រ'}: ${orders.length + archivedCount}   ·   $1 = ${rate.toLocaleString()} ៛`,
      totalCols: 12,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'Order ID' : 'លេខវិក្កយបត្រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Timestamp' : 'ថ្ងៃ និងម៉ោង', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Customer' : 'អតិថិជន', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Paid Status' : 'ស្ថានភាពបង់ប្រាក់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Items' : 'មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Subtotal ($)' : 'តម្លៃដើម ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Discount ($)' : 'បញ្ចុះតម្លៃ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Delivery ($)' : 'ដឹកជញ្ជូន ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Grand Total ($)' : 'សរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (KHR)' : 'សរុប (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  const ordStart = 5;
  let sumSub = 0;
  let sumDisc = 0;
  let sumFee = 0;
  let sumGrand = 0;
  orders.forEach((o, idx) => {
    const isAlt = idx % 2 === 1;
    const sub = Number(o.subtotal || 0);
    const disc = Number(o.promoDisc || 0) + Number(o.loyaltyDisc || 0);
    const fee = Number(o.fee || 0);
    const gt = Number(o.grandTotal || 0);
    sumSub += sub;
    sumDisc += disc;
    sumFee += fee;
    sumGrand += gt;
    const rNum = ordStart + idx;
    const itemsText = (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | ');
    ordersRowsXml.push({
      height: 27,
      cells: [
        { v: o.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.createdAt ? new Date(o.createdAt).toLocaleString() : o.timestamp, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.type === 'dinein' ? `Table ${o.customer?.tableNum || 1}` : 'Delivery', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.customer?.name || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.payment, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: o.paymentVerified ? (isEn ? 'PAID' : 'បង់រួច') : isEn ? 'UNPAID' : 'មិនទាន់បង់',
          s: o.paymentVerified ? STYLE.STATUS_PAID : STYLE.STATUS_UNPAID,
        },
        { v: itemsText, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: sub, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: disc, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: fee, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
        { f: `ROUND(K${rNum}*${rate},0)`, v: Math.round(gt * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
      ],
    });
  });

  const archivedOrderRows = params.includeOrders ? ledgerRows.filter((r) => r.isArchivedOrder) : [];
  archivedOrderRows.forEach((ar, idx) => {
    const rowIdx = orders.length + idx;
    const isAlt = rowIdx % 2 === 1;
    const gt = Number(ar.amount || 0);
    sumSub += gt;
    sumGrand += gt;
    const rNum = ordStart + rowIdx;
    ordersRowsXml.push({
      height: 27,
      cells: [
        { v: ar.sourceOrderId || ar.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: ar.date, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: isEn ? 'Saved Order' : 'រក្សាទុក', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: ar.title, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: ar.paymentMethod, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: ar.orderPaid ? (isEn ? 'PAID' : 'បង់រួច') : isEn ? 'SAVED' : 'រក្សាទុក',
          s: ar.orderPaid ? STYLE.STATUS_PAID : STYLE.STATUS_NEUTRAL,
        },
        { v: ar.note || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: gt, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: 0, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: 0, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
        { f: `ROUND(K${rNum}*${rate},0)`, v: Math.round(gt * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
      ],
    });
  });

  const totalOrdersCount = orders.length + archivedOrderRows.length;
  if (totalOrdersCount > 0) {
    const ordEnd = ordStart + totalOrdersCount - 1;
    ordersRowsXml.push({
      height: 30,
      cells: [
        { v: `${isEn ? 'TOTAL' : 'សរុប'} (${totalOrdersCount})`, s: STYLE.TOTAL_LABEL, colSpan: 7 },
        { f: `SUM(H${ordStart}:H${ordEnd})`, v: Number(sumSub.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(I${ordStart}:I${ordEnd})`, v: Number(sumDisc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(J${ordStart}:J${ordEnd})`, v: Number(sumFee.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(K${ordStart}:K${ordEnd})`, v: Number(sumGrand.toFixed(2)), s: STYLE.NET_PROFIT },
        { f: `SUM(L${ordStart}:L${ordEnd})`, v: Math.round(sumGrand * rate), s: STYLE.NET_PROFIT_KHR },
      ],
    });
  } else {
    ordersRowsXml.push({
      height: 28,
      cells: [
        { v: isEn ? 'No order sales in selected range' : 'មិនទាន់មានវិក្កយបត្រលក់ក្នុងរយៈពេលនេះទេ', s: STYLE.CELL_CENTER, colSpan: 12 },
      ],
    });
  }

  const blob = await buildXlsxBlobWithExcelJs(
    [
      {
        name: isEn ? 'Summary_PL' : 'សង្ខេប_Summary',
        rows: summaryRows,
        colWidths: [17, 34, 20, 22, 32],
        showGridLines: false,
        logoColSpan: 1,
      },
      {
        name: isEn ? 'Cashflow_Ledger' : 'តារាងចំណូលចំណាយ',
        rows: ledgerRowsXml,
        colWidths: [7, 13, 13, 24, 34, 15, 16, 15, 15, 16, 18, 26],
        freezeRow: ledgerHeaderRowIdx,
        autoFilterRef: chronoRows.length > 0 ? `A4:L${4 + chronoRows.length}` : 'A4:L4',
        logoColSpan: 2,
      },
      {
        name: isEn ? 'Daily_Summary' : 'សង្ខេបប្រចាំថ្ងៃ',
        rows: dailyRowsXml,
        colWidths: [16, 14, 16, 16, 18, 20, 18, 14],
        freezeRow: 4,
        autoFilterRef: dailyList.length > 0 ? `A4:H${4 + dailyList.length}` : 'A4:H4',
        logoColSpan: 1,
      },
      {
        name: isEn ? 'By_Category' : 'តាមប្រភេទ',
        rows: catRowsXml,
        colWidths: [16, 34, 13, 17, 19, 14],
        freezeRow: 4,
        logoColSpan: 1,
      },
      {
        name: isEn ? 'Order_Sales' : 'វិក្កយបត្រលក់',
        rows: ordersRowsXml,
        colWidths: [16, 22, 13, 20, 14, 14, 36, 14, 14, 13, 15, 18],
        freezeRow: 4,
        autoFilterRef: totalOrdersCount > 0 ? `A4:L${4 + totalOrdersCount}` : 'A4:L4',
        logoColSpan: 1,
      },
    ],
    logoBase64
  );

  const slug = buildFileSlug(brandTitle);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(blob, `${slug}-finance-report-${dateTag}.xlsx`);
}

export async function exportSalesWorkbookXlsx(params: {
  shopName: string;
  brandTitle: string;
  logoImg?: string;
  lang: AppLang;
  rangeLabel: string;
  orders: Order[];
  topItems: Array<{ name: string; qty: number; sales: number }>;
  khrRate?: number;
}): Promise<void> {
  const { shopName, brandTitle, logoImg, lang, rangeLabel, orders, topItems } = params;
  const isEn = lang === 'en';
  const rate = Math.max(100, Number(params.khrRate) || 4100);
  const ordStart = 5;
  const salesSheetName = isEn ? 'Sales_Orders' : 'របាយការណ៍លក់';
  const safeSalesSheetFormulaName = `'${salesSheetName.replace(/'/g, "''")}'`;
  const logoBase64 = await loadShopLogoBase64(logoImg);
  const hasLogo = Boolean(logoBase64);
  const shopDisplay = shopName || brandTitle;

  let sumSub = 0;
  let sumDisc = 0;
  let sumGrand = 0;
  let paidGrand = 0;
  let cashGrand = 0;
  let khqrGrand = 0;
  let totalCups = 0;

  const ordersRows: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Sales & Orders Report' : 'របាយការណ៍លក់ និងវិក្កយបត្រ'}`,
      subtitle: `${isEn ? 'Range' : 'រយៈពេល'}: ${rangeLabel}   ·   ${isEn ? 'Orders' : 'វិក្កយបត្រ'}: ${orders.length}   ·   ${isEn ? 'Exported' : 'ទាញយកនៅ'}: ${new Date().toLocaleString()}`,
      totalCols: 12,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'Order ID' : 'លេខវិក្កយបត្រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Timestamp' : 'ថ្ងៃ និងម៉ោង', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Customer' : 'អតិថិជន', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Phone' : 'លេខទូរស័ព្ទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Paid' : 'បង់ប្រាក់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Items' : 'មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Subtotal ($)' : 'តម្លៃដើម ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Discount ($)' : 'បញ្ចុះតម្លៃ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Grand Total ($)' : 'សរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (KHR)' : 'សរុប (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  orders.forEach((o, idx) => {
    const isAlt = idx % 2 === 1;
    const sub = Number(o.subtotal || 0);
    const disc = Number(o.promoDisc || 0) + Number(o.loyaltyDisc || 0);
    const gt = Number(o.grandTotal || 0);
    sumSub += sub;
    sumDisc += disc;
    sumGrand += gt;
    if (o.paymentVerified) paidGrand += gt;
    if (o.payment === 'KHQR / ABA') khqrGrand += gt;
    else cashGrand += gt;
    for (const it of o.items || []) {
      totalCups += Math.max(1, Number(it.qty) || 1);
    }
    const rNum = ordStart + idx;
    ordersRows.push({
      height: 27,
      cells: [
        { v: o.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.createdAt ? new Date(o.createdAt).toLocaleString() : o.timestamp, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.type === 'dinein' ? `Table ${o.customer?.tableNum || 1}` : 'Delivery', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.customer?.name || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.customer?.phone || '-', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.payment, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: o.paymentVerified ? (isEn ? 'PAID' : 'បង់រួច') : isEn ? 'UNPAID' : 'មិនទាន់បង់',
          s: o.paymentVerified ? STYLE.STATUS_PAID : STYLE.STATUS_UNPAID,
        },
        { v: (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | '), s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: sub, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: disc, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
        { f: `ROUND(K${rNum}*${rate},0)`, v: Math.round(gt * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
      ],
    });
  });

  if (orders.length > 0) {
    const ordEnd = ordStart + orders.length - 1;
    ordersRows.push({
      height: 30,
      cells: [
        { v: `${isEn ? 'TOTAL' : 'សរុប'} (${orders.length})`, s: STYLE.TOTAL_LABEL, colSpan: 8 },
        { f: `SUM(I${ordStart}:I${ordEnd})`, v: Number(sumSub.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(J${ordStart}:J${ordEnd})`, v: Number(sumDisc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(K${ordStart}:K${ordEnd})`, v: Number(sumGrand.toFixed(2)), s: STYLE.NET_PROFIT },
        { f: `SUM(L${ordStart}:L${ordEnd})`, v: Math.round(sumGrand * rate), s: STYLE.NET_PROFIT_KHR },
      ],
    });
  } else {
    ordersRows.push({
      height: 28,
      cells: [
        { v: isEn ? 'No orders in selected range' : 'មិនទាន់មានការកម្ម៉ង់ក្នុងរយៈពេលនេះទេ', s: STYLE.CELL_CENTER, colSpan: 12 },
      ],
    });
  }

  const topRows: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Best Selling Items' : 'មុខទំនិញលក់ដាច់ជាងគេ'}`,
      subtitle: `${isEn ? 'Range' : 'រយៈពេល'}: ${rangeLabel}   ·   $1 = ${rate.toLocaleString()} ៛`,
      totalCols: 6,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 10, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? 'Rank' : 'លំដាប់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Menu Item' : 'ឈ្មោះមុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Qty Sold' : 'ចំនួនកែវលក់បាន', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Gross Sales ($)' : 'ចំណូលសរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Gross Sales (KHR)' : 'ចំណូលសរុប (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Share (%)' : 'ភាគរយ (%)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  let sumQty = 0;
  let sumTopSales = 0;
  topItems.forEach((it) => {
    sumQty += it.qty;
    sumTopSales += it.sales;
  });
  const topEndRow = 5 + topItems.length - 1;
  const topTotalRow = topEndRow + 1;
  topItems.forEach((it, idx) => {
    const isAlt = idx % 2 === 1;
    const rNum = 5 + idx;
    topRows.push({
      height: 27,
      cells: [
        { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: it.name, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: it.qty, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
        { v: Number(it.sales.toFixed(2)), s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
        { f: `ROUND(D${rNum}*${rate},0)`, v: Math.round(it.sales * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
        {
          f: `IF(D$${topTotalRow}>0,D${rNum}/D$${topTotalRow},0)`,
          v: sumTopSales > 0 ? Number((it.sales / sumTopSales).toFixed(4)) : 0,
          s: isAlt ? STYLE.CELL_PERCENT_ALT : STYLE.CELL_PERCENT,
        },
      ],
    });
  });

  if (topItems.length > 0) {
    topRows.push({
      height: 30,
      cells: [
        { v: isEn ? 'TOTAL' : 'សរុប', s: STYLE.TOTAL_LABEL, colSpan: 2 },
        { f: `SUM(C5:C${topEndRow})`, v: sumQty, s: STYLE.TOTAL_INT },
        { f: `SUM(D5:D${topEndRow})`, v: Number(sumTopSales.toFixed(2)), s: STYLE.NET_PROFIT },
        { f: `SUM(E5:E${topEndRow})`, v: Math.round(sumTopSales * rate), s: STYLE.NET_PROFIT_KHR },
        { f: `SUM(F5:F${topEndRow})`, v: 1, s: STYLE.TOTAL_PERCENT },
      ],
    });
  }

  // ---- Sales Overview Summary Sheet (5-column horizontal layout) ----
  const avgTicket = orders.length > 0 ? sumGrand / orders.length : 0;
  const ordTotalRow = ordStart + Math.max(1, orders.length);
  const overviewRows: RowSpec[] = [
    ...makeSheetBannerRows({
      title: `${shopDisplay} — ${isEn ? 'Sales Executive Overview' : 'សង្ខេបលទ្ធផលលក់ប្រចាំគ្រា'}`,
      subtitle: `${isEn ? 'Range' : 'រយៈពេល'}: ${rangeLabel}   ·   $1 = ${rate.toLocaleString()} ៛   ·   ${new Date().toLocaleString()}`,
      totalCols: 5,
      logoColSpan: 1,
      hasLogo,
    }),
    { height: 12, cells: [] },
    {
      height: 24,
      cells: [
        { v: isEn ? 'TOTAL ORDERS' : 'ចំនួនវិក្កយបត្រ', s: STYLE.KPI_LABEL_MARGIN },
        { v: isEn ? 'GROSS SALES' : 'ចំណូលលក់សរុប', s: STYLE.KPI_LABEL_INCOME },
        { v: isEn ? 'PAID COLLECTED' : 'ប្រមូលប្រាក់រួច', s: STYLE.KPI_LABEL_NET },
        { v: isEn ? 'AVG TICKET' : 'មធ្យមក្នុង ១ វិក្កយបត្រ', s: STYLE.KPI_LABEL_MARGIN },
        { v: isEn ? 'CUPS / ITEMS SOLD' : 'ចំនួនកែវ / មុខទំនិញ', s: STYLE.KPI_LABEL_MARGIN },
      ],
    },
    {
      height: 36,
      cells: [
        { v: orders.length, s: STYLE.KPI_VAL_INT },
        {
          f: orders.length > 0 ? `${safeSalesSheetFormulaName}!K${ordTotalRow}` : undefined,
          v: Number(sumGrand.toFixed(2)),
          s: STYLE.KPI_VAL_INCOME,
        },
        { v: Number(paidGrand.toFixed(2)), s: STYLE.KPI_VAL_PROFIT },
        { v: Number(avgTicket.toFixed(2)), s: STYLE.KPI_VAL_INCOME },
        { v: totalCups, s: STYLE.KPI_VAL_INT },
      ],
    },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Orders Count' : 'វិក្កយបត្រសរុប', s: STYLE.KPI_SUB_TEXT },
        { v: Math.round(sumGrand * rate), s: STYLE.KPI_SUB_KHR },
        { v: Math.round(paidGrand * rate), s: STYLE.KPI_SUB_KHR },
        { v: Math.round(avgTicket * rate), s: STYLE.KPI_SUB_KHR },
        { v: `${topItems.length} ${isEn ? 'menu items' : 'មុខលក់បាន'}`, s: STYLE.KPI_SUB_TEXT },
      ],
    },
    { height: 14, cells: [] },
    {
      height: 30,
      cells: [
        { v: isEn ? '1. Payment Channel Breakdown' : '១. ការបែងចែកតាមវិធីទូទាត់', s: STYLE.SECTION_HEADER, colSpan: 5 },
      ],
    },
    {
      height: 30,
      cells: [
        { v: isEn ? 'No.' : 'ល.រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Payment Channel' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Sales (USD)' : 'ទឹកប្រាក់ (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Sales (KHR)' : 'ទឹកប្រាក់ (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Share (%)' : 'ភាគរយ (%)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
    {
      height: 27,
      cells: [
        { v: 1, s: STYLE.CELL_CENTER },
        { v: isEn ? 'Cash' : 'សាច់ប្រាក់ (Cash)', s: STYLE.CELL_TEXT },
        { v: Number(cashGrand.toFixed(2)), s: STYLE.CELL_INCOME_USD },
        { f: `ROUND(C10*${rate},0)`, v: Math.round(cashGrand * rate), s: STYLE.CELL_KHR },
        { f: 'IF(C$12>0,C10/C$12,0)', v: sumGrand > 0 ? Number((cashGrand / sumGrand).toFixed(4)) : 0, s: STYLE.CELL_PERCENT },
      ],
    },
    {
      height: 27,
      cells: [
        { v: 2, s: STYLE.CELL_CENTER_ALT },
        { v: 'KHQR / ABA', s: STYLE.CELL_TEXT_ALT },
        { v: Number(khqrGrand.toFixed(2)), s: STYLE.CELL_INCOME_USD_ALT },
        { f: `ROUND(C11*${rate},0)`, v: Math.round(khqrGrand * rate), s: STYLE.CELL_KHR_ALT },
        { f: 'IF(C$12>0,C11/C$12,0)', v: sumGrand > 0 ? Number((khqrGrand / sumGrand).toFixed(4)) : 0, s: STYLE.CELL_PERCENT_ALT },
      ],
    },
    {
      height: 30,
      cells: [
        { v: 'Σ', s: STYLE.TOTAL_CENTER },
        { v: isEn ? 'Total Sales' : 'សរុបការលក់ទាំងអស់', s: STYLE.TOTAL_LABEL },
        { f: 'SUM(C10:C11)', v: Number(sumGrand.toFixed(2)), s: STYLE.NET_PROFIT },
        { f: 'SUM(D10:D11)', v: Math.round(sumGrand * rate), s: STYLE.NET_PROFIT_KHR },
        { f: 'SUM(E10:E11)', v: sumGrand > 0 ? 1 : 0, s: STYLE.TOTAL_PERCENT },
      ],
    },
  ];

  if (topItems.length > 0) {
    overviewRows.push({ height: 14, cells: [] });
    overviewRows.push({
      height: 30,
      cells: [
        {
          v: isEn ? '2. Top Selling Items Preview' : '២. មុខទំនិញលក់ដាច់ជាងគេប្រចាំគ្រា',
          s: STYLE.SECTION_HEADER,
          colSpan: 5,
        },
      ],
    });
    overviewRows.push({
      height: 30,
      cells: [
        { v: isEn ? 'Rank' : 'លំដាប់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Menu Item' : 'ឈ្មោះមុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Qty Sold' : 'ចំនួនលក់', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Sales (USD)' : 'ចំណូល ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Sales (KHR)' : 'ចំណូល (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    });
    const ovTopStart = overviewRows.length + 1;
    topItems.slice(0, 6).forEach((it, idx) => {
      const isAlt = idx % 2 === 1;
      const rNum = ovTopStart + idx;
      overviewRows.push({
        height: 27,
        cells: [
          { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
          { v: it.name, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
          { v: it.qty, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
          { v: Number(it.sales.toFixed(2)), s: isAlt ? STYLE.CELL_INCOME_USD_ALT : STYLE.CELL_INCOME_USD },
          { f: `ROUND(D${rNum}*${rate},0)`, v: Math.round(it.sales * rate), s: isAlt ? STYLE.CELL_KHR_ALT : STYLE.CELL_KHR },
        ],
      });
    });
  }

  const blob = await buildXlsxBlobWithExcelJs(
    [
      {
        name: isEn ? 'Sales_Overview' : 'សង្ខេបការលក់',
        rows: overviewRows,
        colWidths: [17, 32, 20, 22, 28],
        showGridLines: false,
        logoColSpan: 1,
      },
      {
        name: salesSheetName,
        rows: ordersRows,
        colWidths: [16, 22, 13, 20, 14, 14, 13, 36, 13, 13, 15, 18],
        freezeRow: 4,
        autoFilterRef: orders.length > 0 ? `A4:L${4 + orders.length}` : 'A4:L4',
        logoColSpan: 1,
      },
      {
        name: isEn ? 'Top_Items' : 'មុខទំនិញលក់ដាច់',
        rows: topRows,
        colWidths: [15, 34, 16, 16, 18, 13],
        freezeRow: 4,
        autoFilterRef: topItems.length > 0 ? `A4:F${4 + topItems.length}` : 'A4:F4',
        logoColSpan: 1,
      },
    ],
    logoBase64
  );

  const slug = buildFileSlug(brandTitle);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(blob, `${slug}-sales-report-${dateTag}.xlsx`);
}
