import ExcelJS from 'exceljs';
import type { SaaSInvoice } from '../database/models';
import type { ReportDashboard, ReportDashboardQuery, ReportSubscriptionState } from '../interfaces/subscriptionReport.interface';

const MONEY_FORMAT = '"S/" #,##0.00';
const DATE_FORMAT = 'dd/mm/yyyy';
// Colores del panel (colors.css) en ARGB para Excel.
const COLORS = {
    brand: 'FF24866B',
    brandSoft: 'FFEAF6F1',
    text: 'FF263241',
    soft: 'FF526174',
    muted: 'FF738196',
    border: 'FFE7ECF2',
    white: 'FFFFFFFF',
};
const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;

const BILLING_PERIOD_LABELS: Record<string, string> = { monthly: 'Mensual', yearly: 'Anual' };
const INVOICE_STATUS_LABELS: Record<string, string> = { PAID: 'Pagada', REFUNDED: 'Reembolsada', CHARGED_BACK: 'Contracargo' };
const INVOICE_TYPE_LABELS: Record<string, string> = { INITIAL: 'Primer pago', RESUBSCRIPTION: 'Nueva suscripción', SELF_RENEWAL: 'Renovación' };
const SUBSCRIPTION_STATE_LABELS: Record<ReportSubscriptionState, string> = {
    ACTIVE: 'Activa',
    PAST_DUE: 'Pago atrasado',
    SUSPENDED: 'Suspendida',
    CANCELED: 'Cancelada (vigente)',
    ENDED: 'Terminada',
    PENDING: 'Pendiente de pago',
};

export interface ReportWorkbookData {
    query: ReportDashboardQuery;
    filterLabels: { plan: string; country: string };
    dashboard: ReportDashboard;
    charges: { charge: SaaSInvoice; state: ReportSubscriptionState }[];
}

// Excel guarda la fecha sin zona: se corre a la hora de Lima para que muestre el día correcto.
const toLimaDate = (date: Date | null | undefined) => (date ? new Date(date.getTime() - LIMA_OFFSET_MS) : null);

const solidFill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const BOTTOM_BORDER: Partial<ExcelJS.Borders> = { bottom: { style: 'thin', color: { argb: COLORS.border } } };

const STATE_TONES: Record<ReportSubscriptionState, { text: string; fill: string }> = {
    ACTIVE: { text: 'FF278566', fill: 'FFEAF7F0' },
    PAST_DUE: { text: 'FFB77916', fill: 'FFFFF6E5' },
    PENDING: { text: 'FFB77916', fill: 'FFFFF6E5' },
    SUSPENDED: { text: 'FFD95562', fill: 'FFFFF0F1' },
    CANCELED: { text: 'FF477CCF', fill: 'FFEDF4FF' },
    ENDED: { text: COLORS.soft, fill: 'FFF1F4F8' },
};

// "2026-12-01" → "01/12/2026".
const formatDay = (day: string) => day.split('-').reverse().join('/');

// Hoja con encabezado de marca, fila fija y filtro automático.
const addTableSheet = (workbook: ExcelJS.Workbook, name: string, columns: Partial<ExcelJS.Column>[], rows: unknown[][]) => {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns;
    sheet.addRows(rows);
    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: COLORS.white } };
    header.fill = solidFill(COLORS.brand);
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    return sheet;
};

interface SummaryRow {
    label: string;
    value: number | string;
    isMoney?: boolean;
    isHighlight?: boolean;
    tone?: ReportSubscriptionState;
}

/**
 * Bloque de indicadores en dos columnas (etiqueta y valor) con su encabezado.
 * `labelColumn` es la columna de la etiqueta; el valor va en la siguiente. Devuelve la última fila usada.
 */
const writeSummaryBlock = (sheet: ExcelJS.Worksheet, startRow: number, labelColumn: number, title: string, rows: SummaryRow[]) => {
    sheet.mergeCells(startRow, labelColumn, startRow, labelColumn + 1);
    const head = sheet.getCell(startRow, labelColumn);
    head.value = title;
    head.font = { bold: true, size: 12, color: { argb: COLORS.brand } };
    head.fill = solidFill(COLORS.brandSoft);
    head.alignment = { vertical: 'middle', indent: 1 };
    sheet.getRow(startRow).height = 24;

    rows.forEach((row, index) => {
        const rowNumber = startRow + 1 + index;
        const label = sheet.getCell(rowNumber, labelColumn);
        const value = sheet.getCell(rowNumber, labelColumn + 1);
        label.value = row.label;
        value.value = row.value;
        label.font = { color: { argb: COLORS.soft } };
        value.font = { bold: true, color: { argb: COLORS.text } };
        label.alignment = { vertical: 'middle', indent: 1 };
        value.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
        label.border = BOTTOM_BORDER;
        value.border = BOTTOM_BORDER;
        if (row.isMoney) value.numFmt = MONEY_FORMAT;
        if (row.isHighlight) {
            label.font = { bold: true, color: { argb: COLORS.brand } };
            value.font = { bold: true, size: 13, color: { argb: COLORS.brand } };
            label.fill = solidFill(COLORS.brandSoft);
            value.fill = solidFill(COLORS.brandSoft);
        }
        if (row.tone) {
            const tone = STATE_TONES[row.tone];
            label.font = { bold: true, color: { argb: tone.text } };
            label.fill = solidFill(tone.fill);
        }
        sheet.getRow(rowNumber).height = 21;
    });
    return startRow + rows.length;
};

// Título, filtros e indicadores en dos columnas: ingresos a la izquierda, suscripciones a la derecha.
const addSummarySheet = (workbook: ExcelJS.Workbook, { query, filterLabels, dashboard }: ReportWorkbookData) => {
    const sheet = workbook.addWorksheet('Resumen', {
        views: [{ showGridLines: false }],
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    sheet.columns = [{ width: 2 }, { width: 34 }, { width: 18 }, { width: 4 }, { width: 34 }, { width: 18 }];
    const { revenue, subscriptions } = dashboard;
    const LEFT = 2;
    const RIGHT = 5;

    sheet.mergeCells('B1:F1');
    const title = sheet.getCell('B1');
    title.value = 'Reporte de suscripciones — Booking Sport';
    title.font = { bold: true, size: 16, color: { argb: COLORS.white } };
    title.fill = solidFill(COLORS.brand);
    title.alignment = { vertical: 'middle', indent: 1 };
    sheet.getRow(1).height = 36;

    sheet.mergeCells('B2:F2');
    const generatedAt = new Intl.DateTimeFormat('es-PE', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima',
    }).format(new Date());
    const subtitle = sheet.getCell('B2');
    subtitle.value = `Generado el ${generatedAt} (hora Lima) · Montos en soles (S/)`;
    subtitle.font = { italic: true, size: 10, color: { argb: COLORS.muted } };
    subtitle.alignment = { vertical: 'middle', indent: 1 };
    sheet.getRow(2).height = 20;

    writeSummaryBlock(sheet, 4, LEFT, 'Período', [
        { label: 'Desde', value: formatDay(query.from) },
        { label: 'Hasta', value: formatDay(query.to) },
        { label: 'Agrupación', value: query.groupBy === 'day' ? 'Por día' : 'Por mes' },
    ]);
    writeSummaryBlock(sheet, 4, RIGHT, 'Filtros', [
        { label: 'Plan', value: filterLabels.plan },
        { label: 'Periodicidad', value: query.billingPeriod ? BILLING_PERIOD_LABELS[query.billingPeriod] : 'Todas' },
        { label: 'País', value: filterLabels.country },
    ]);

    const revenueEnd = writeSummaryBlock(sheet, 9, LEFT, 'Ingresos del rango', [
        { label: 'Cobrado (bruto)', value: revenue.gross, isMoney: true },
        { label: 'Reembolsos y contracargos', value: revenue.refunded, isMoney: true },
        { label: 'Comisión MercadoPago', value: revenue.fee, isMoney: true },
        { label: 'Ganancia neta', value: revenue.net, isMoney: true, isHighlight: true },
        { label: 'Cobros', value: revenue.charges },
        { label: 'Suscripciones que pagaron', value: revenue.payingSubscriptions },
        { label: 'Neto promedio por suscripción', value: revenue.averagePerSubscription, isMoney: true },
        { label: 'Suscripciones nuevas', value: revenue.newSubscriptions },
    ]);
    const subscriptionsEnd = writeSummaryBlock(sheet, 9, RIGHT, 'Suscripciones hoy', [
        { label: 'Ingreso recurrente mensual (MRR)', value: subscriptions.mrr, isMoney: true, isHighlight: true },
        { label: 'Vigentes', value: subscriptions.effective },
        { label: 'Bajas en el rango', value: subscriptions.churned },
    ]);
    const statesEnd = writeSummaryBlock(sheet, subscriptionsEnd + 2, RIGHT, 'Por estado',
        (Object.keys(SUBSCRIPTION_STATE_LABELS) as ReportSubscriptionState[]).map((state) => ({
            label: SUBSCRIPTION_STATE_LABELS[state], value: subscriptions.byState[state], tone: state,
        })));

    const noteRow = Math.max(revenueEnd, statesEnd) + 2;
    sheet.mergeCells(noteRow, LEFT, noteRow, RIGHT + 1);
    const note = sheet.getCell(noteRow, LEFT);
    note.value = 'Ganancia neta = cobrado − reembolsos y contracargos − comisión de MercadoPago. Los ingresos se agrupan por fecha de cobro.';
    note.font = { italic: true, size: 10, color: { argb: COLORS.muted } };
    note.alignment = { wrapText: true, vertical: 'top', indent: 1 };
    sheet.getRow(noteRow).height = 30;
};

const addSeriesSheet = (workbook: ExcelJS.Workbook, { dashboard }: ReportWorkbookData) => {
    const { series, seriesPlans } = dashboard;
    const sheet = addTableSheet(workbook, 'Ingresos por período', [
        { header: 'Período', width: 14 },
        { header: 'Cobrado', width: 14 },
        { header: 'Reembolsos', width: 14 },
        { header: 'Comisión MP', width: 14 },
        { header: 'Neto', width: 14 },
        ...seriesPlans.map((plan) => ({ header: `Cobrado ${plan.name}`, width: 18 })),
    ], series.map((point) => [
        point.period, point.gross, point.refunded, point.fee, point.net,
        ...seriesPlans.map((plan) => point.plans[plan.code] ?? 0),
    ]));
    for (let column = 2; column <= 5 + seriesPlans.length; column++) sheet.getColumn(column).numFmt = MONEY_FORMAT;
};

// Una fila por cobro del rango, con el estado actual de su suscripción.
const addSubscriptionsSheet = (workbook: ExcelJS.Workbook, { charges }: ReportWorkbookData) => {
    addTableSheet(workbook, 'Suscripciones', [
        { header: 'Fecha de cobro', width: 15, style: { numFmt: DATE_FORMAT } },
        { header: 'Empresa', width: 32 },
        { header: 'País', width: 14 },
        { header: 'Plan', width: 14 },
        { header: 'Periodicidad', width: 13 },
        { header: 'Período desde', width: 15, style: { numFmt: DATE_FORMAT } },
        { header: 'Período hasta', width: 15, style: { numFmt: DATE_FORMAT } },
        { header: 'Concepto', width: 18 },
        { header: 'Estado del cobro', width: 16 },
        { header: 'Estado de la suscripción', width: 22 },
        { header: 'Bruto', width: 13, style: { numFmt: MONEY_FORMAT } },
        { header: 'Comisión MP', width: 13, style: { numFmt: MONEY_FORMAT } },
        { header: 'Neto', width: 13, style: { numFmt: MONEY_FORMAT } },
    ], charges.map(({ charge, state }) => {
        const amount = Number(charge.amount);
        const fee = Number(charge.gateway_fee);
        const isPaid = charge.status === 'PAID';
        return [
            toLimaDate(charge.paid_at),
            charge.company?.name ?? '',
            charge.company?.country?.country ?? '',
            charge.plan_name,
            BILLING_PERIOD_LABELS[charge.billing_period] ?? charge.billing_period,
            toLimaDate(charge.period_start),
            toLimaDate(charge.period_end),
            INVOICE_TYPE_LABELS[charge.type] ?? charge.type,
            INVOICE_STATUS_LABELS[charge.status] ?? charge.status,
            SUBSCRIPTION_STATE_LABELS[state],
            amount,
            isPaid ? fee : 0,
            isPaid ? amount - fee : 0,
        ];
    }));
};

// Libro del reporte: resumen, ingresos por período y suscripciones.
export const buildReportWorkbook = async (data: ReportWorkbookData): Promise<Buffer> => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Booking Sport';
    workbook.created = new Date();
    addSummarySheet(workbook, data);
    addSeriesSheet(workbook, data);
    addSubscriptionsSheet(workbook, data);
    return Buffer.from(await workbook.xlsx.writeBuffer());
};
