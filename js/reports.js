/**
 * Dicklum Water Association, Inc. - Official Field Reports, PDF & Excel Export Engine
 * Generates publication-ready A4 PDF reports and arranged Excel (.xls) spreadsheets:
 * 1. Zone-Separated Billing & Reading Reports (Zone 1, Zone 2, Zone 3, Zone 4)
 * 2. Time-Filtered Reports ("Records I Made Today" vs "Records of This Month")
 * 3. Individual Consumer / Water Meter Owner Reading & Billing Ledger (e.g. Mario: Previous -> Current Reading)
 * 4. Monthly Billing & Revenue Summary Report
 * 5. Master Consumer & Water Meter Directory Listing
 */

class ReportsEngine {
  constructor() {
    this.association = {
      name: 'Dicklum Water Association, Inc.',
      address: 'Barangay Diclum, Manolo Fortich, Bukidnon, 8703',
      regNo: 'SEC Reg. CN2014-99120',
      tin: '008-721-432-000',
      contact: '0926-444-1234 / 0917-888-9921'
    };
  }

  /**
   * Filters bills & readings by Zone, Time Period ('today' | 'month' | 'all'), and optional Consumer ID
   */
  filterRecords({
    zone = 'ALL',
    periodMode = 'today',
    consumerId = '',
    consumers = [],
    meters = [],
    bills = [],
    readings = [],
    activeBillingPeriod = ''
  }) {
    const now = new Date();
    const todayStr = now.toDateString();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const isSameDay = (isoOrDate) => {
      if (!isoOrDate) return false;
      const d = new Date(isoOrDate);
      return !isNaN(d.getTime()) && d.toDateString() === todayStr;
    };

    const isThisMonth = (isoOrDate, billingPeriodStr) => {
      if (isoOrDate) {
        const d = new Date(isoOrDate);
        if (!isNaN(d.getTime())) {
          const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          if (ym === currentYearMonth) return true;
        }
      }
      if (billingPeriodStr && activeBillingPeriod) {
        const bp = String(billingPeriodStr).toLowerCase();
        const act = String(activeBillingPeriod).toLowerCase();
        if (bp.includes(act) || act.includes(bp)) return true;
      }
      return false;
    };

    const fmtDateTime = (iso) => {
      if (!iso) return '—';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso);
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      });
    };

    const extractServiceMeta = (consumer, meter) => {
      const isCutOff = Boolean(
        (consumer && (consumer.status === 'Disconnected' || consumer.status === 'Cut-Off')) ||
        (meter && (meter.status === 'Disconnected' || meter.status === 'Cut-Off'))
      );
      const cutOffAt = (meter && meter.cutOffAt) || (consumer && consumer.cutOffAt) || null;
      const reconnectedAt = (meter && meter.reconnectedAt) || (consumer && consumer.reconnectedAt) || null;
      const condition = (meter && meter.condition) || (consumer && consumer.meterCondition) || 'Operational';
      const conditionAt = (meter && meter.conditionAt) || (consumer && consumer.meterConditionAt) || null;
      const conditionText = condition && condition !== 'Operational'
        ? `${condition}${conditionAt ? ` (${fmtDateTime(conditionAt)})` : ''}`
        : 'Operational';
      return {
        serviceStatus: isCutOff ? 'CUT-OFF' : 'ACTIVE',
        cutOffAt,
        cutOffFormatted: fmtDateTime(cutOffAt),
        reconnectedAt,
        reconnectedFormatted: fmtDateTime(reconnectedAt),
        meterCondition: condition,
        meterConditionAt: conditionAt,
        meterConditionFormatted: conditionText
      };
    };

    // Build unified rows combining bills, readings, AND cut-off/reconnect/meter-issue events
    const rows = [];
    const seenReadingIds = new Set();
    const seenConsumerIdsInRows = new Set();

    // 1. From Bills (which include reading + computed bill amount)
    for (const b of (bills || [])) {
      const consumer = (consumers || []).find(c => c.id === b.consumerId);
      const meter = (meters || []).find(m => m.id === b.meterId || (consumer && m.consumerId === consumer.id));
      const rowZone = (consumer && consumer.zone) || (meter && meter.zone) || 'Zone 1';

      if (zone && zone !== 'ALL' && rowZone !== zone) continue;
      if (consumerId && b.consumerId !== consumerId) continue;

      const dateVal = b.createdAt || b.readingDate || b.billDate;
      if (periodMode === 'today' && !isSameDay(dateVal)) continue;
      if (periodMode === 'month' && !isThisMonth(dateVal, b.billingPeriod)) continue;

      if (b.readingId) seenReadingIds.add(b.readingId);
      if (b.consumerId) seenConsumerIdsInRows.add(b.consumerId);
      const svc = extractServiceMeta(consumer, meter);

      rows.push({
        id: b.id,
        consumerId: b.consumerId,
        consumerName: consumer ? consumer.name : (meter && meter.ownerName ? meter.ownerName : 'Unknown'),
        accountNo: consumer ? consumer.accountNo : 'N/A',
        meterNo: meter ? meter.meterNo : 'Unassigned',
        zone: rowZone,
        address: consumer ? consumer.address : `${rowZone}, Diclum`,
        dateIso: dateVal || new Date().toISOString(),
        billingPeriod: b.billingPeriod || activeBillingPeriod || 'Current Period',
        previousReading: Number(b.previousReading ?? 0),
        currentReading: Number(b.currentReading ?? 0),
        consumption: Number(b.consumption ?? Math.max(0, Number(b.currentReading || 0) - Number(b.previousReading || 0))),
        totalAmountDue: Number(b.totalAmountDue ?? 100),
        amountPaid: Number(b.amountPaid ?? 0),
        paymentStatus: b.paymentStatus || 'UNPAID',
        ...svc
      });
    }

    // 2. Any standalone readings not already represented in bills
    for (const r of (readings || [])) {
      if (seenReadingIds.has(r.id)) continue;
      const consumer = (consumers || []).find(c => c.id === r.consumerId);
      const meter = (meters || []).find(m => m.id === r.meterId || (consumer && m.consumerId === consumer.id));
      const rowZone = (consumer && consumer.zone) || (meter && meter.zone) || 'Zone 1';

      if (zone && zone !== 'ALL' && rowZone !== zone) continue;
      if (consumerId && r.consumerId !== consumerId) continue;

      const dateVal = r.readingDate || r.createdAt;
      if (periodMode === 'today' && !isSameDay(dateVal)) continue;
      if (periodMode === 'month' && !isThisMonth(dateVal, r.billingPeriod)) continue;

      if (r.consumerId) seenConsumerIdsInRows.add(r.consumerId);
      const prev = Number(r.previousReading ?? 0);
      const curr = Number(r.currentReading ?? 0);
      const cons = Number(r.consumption ?? Math.max(0, curr - prev));
      const excess = Math.max(0, cons - 10);
      const estBill = cons <= 0 ? 0.00 : (100 + excess * 15);
      const svc = extractServiceMeta(consumer, meter);

      rows.push({
        id: r.id,
        consumerId: r.consumerId,
        consumerName: consumer ? consumer.name : (meter && meter.ownerName ? meter.ownerName : 'Unknown'),
        accountNo: consumer ? consumer.accountNo : 'N/A',
        meterNo: meter ? meter.meterNo : 'Unassigned',
        zone: rowZone,
        address: consumer ? consumer.address : `${rowZone}, Diclum`,
        dateIso: dateVal || new Date().toISOString(),
        billingPeriod: r.billingPeriod || activeBillingPeriod || 'Current Period',
        previousReading: prev,
        currentReading: curr,
        consumption: cons,
        totalAmountDue: estBill,
        amountPaid: 0,
        paymentStatus: 'RECORDED',
        ...svc
      });
    }

    // 3. Include consumers with Cut-Off, Reconnect, or Meter Condition (Guba / Gi-lumot) events in the chosen period,
    //    OR in 'all' mode include all registered consumers with their latest previous reading & service/meter status.
    const targetConsumers = (consumers || []).filter(c => {
      if (consumerId && c.id !== consumerId) return false;
      if (zone && zone !== 'ALL' && c.zone !== zone) return false;
      return true;
    });
    for (const c of targetConsumers) {
      if (seenConsumerIdsInRows.has(c.id)) continue;
      const meter = (meters || []).find(m => m.consumerId === c.id);
      const svc = extractServiceMeta(c, meter);
      const eventDate = svc.cutOffAt || svc.reconnectedAt || svc.meterConditionAt || null;

      let includeRow = false;
      if (periodMode === 'all') {
        includeRow = true;
      } else if (eventDate) {
        if (periodMode === 'today' && (isSameDay(svc.cutOffAt) || isSameDay(svc.reconnectedAt) || isSameDay(svc.meterConditionAt))) {
          includeRow = true;
        } else if (periodMode === 'month' && (isThisMonth(svc.cutOffAt) || isThisMonth(svc.reconnectedAt) || isThisMonth(svc.meterConditionAt))) {
          includeRow = true;
        }
      }
      if (!includeRow) continue;

      const initRdg = meter ? Number(meter.initialReading || 0) : 0;
      rows.push({
        id: c.id,
        consumerId: c.id,
        consumerName: c.name,
        accountNo: c.accountNo,
        meterNo: meter ? meter.meterNo : 'Unassigned',
        zone: c.zone || 'Zone 1',
        address: c.address || `${c.zone || 'Zone 1'}, Diclum`,
        dateIso: eventDate || c.updatedAt || c.createdAt || new Date().toISOString(),
        billingPeriod: activeBillingPeriod || 'Service Record',
        previousReading: initRdg,
        currentReading: initRdg,
        consumption: 0,
        totalAmountDue: 0.00,
        amountPaid: 0,
        paymentStatus: svc.serviceStatus === 'CUT-OFF' ? 'CUT-OFF' : (svc.meterCondition !== 'Operational' ? 'METER ISSUE' : 'REGISTERED'),
        ...svc
      });
    }

    rows.sort((a, b) => new Date(b.dateIso) - new Date(a.dateIso));
    return rows;
  }

  /**
   * Generates Zone-Separated or Individual Consumer Printable A4 Report HTML
   */
  generateZoneOrConsumerReportHTML(opts = {}) {
    const {
      zone = 'ALL',
      periodMode = 'today',
      consumerId = '',
      consumers = [],
      meters = [],
      bills = [],
      readings = [],
      activeBillingPeriod = 'October 2026'
    } = opts;

    const rows = this.filterRecords({
      zone,
      periodMode,
      consumerId,
      consumers,
      meters,
      bills,
      readings,
      activeBillingPeriod
    });

    const targetConsumer = consumerId ? (consumers || []).find(c => c.id === consumerId) : null;
    const periodLabel = periodMode === 'today'
      ? `Records Made Today (${new Date().toLocaleDateString()})`
      : periodMode === 'month'
        ? `Records of This Month (${activeBillingPeriod || new Date().toLocaleString('default', { month: 'long', year: 'numeric' })})`
        : 'All Complete Reading & Billing Records';

    const zoneLabel = targetConsumer
      ? `Consumer Ledger: ${targetConsumer.name} (${targetConsumer.zone})`
      : (zone && zone !== 'ALL' ? `${zone} — Barangay Diclum` : 'All Zones (Zone 1 – Zone 4)');

    let totalVolume = 0;
    let totalBilled = 0;
    let totalPaid = 0;

    const tableRowsHtml = rows.length > 0 ? rows.map((r, idx) => {
      totalVolume += r.consumption;
      totalBilled += r.totalAmountDue;
      totalPaid += r.amountPaid;
      const d = new Date(r.dateIso);
      const dateFormatted = !isNaN(d.getTime())
        ? `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'N/A';

      return `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td><strong>${r.consumerName}</strong></td>
          <td style="font-family: monospace; font-size: 9.5px;">${r.accountNo}</td>
          <td style="font-family: monospace; font-weight: 700; color: #1E40AF; font-size: 9.5px;">${r.meterNo}</td>
          <td style="font-size: 9.5px;">${r.zone}</td>
          <td style="font-size: 9px;">${dateFormatted}</td>
          <td style="text-align: right; font-weight: 600;">${r.previousReading.toLocaleString()}</td>
          <td style="text-align: right; font-weight: 800; color: #0F172A;">${r.currentReading.toLocaleString()}</td>
          <td style="text-align: right; font-weight: 800; color: #0F766E;">${r.consumption.toLocaleString()} m³</td>
          <td style="text-align: right; font-weight: 800;">PHP ${r.totalAmountDue.toFixed(2)}</td>
          <td style="font-size: 9px; color: ${r.cutOffAt ? '#DC2626' : '#64748B'}; font-weight: ${r.cutOffAt ? '700' : '400'};">${r.cutOffFormatted || '—'}</td>
          <td style="font-size: 9px; color: ${r.reconnectedAt ? '#059669' : '#64748B'}; font-weight: ${r.reconnectedAt ? '700' : '400'};">${r.reconnectedFormatted || '—'}</td>
          <td style="font-size: 9px; color: ${r.meterCondition && r.meterCondition !== 'Operational' ? '#B45309' : '#475569'}; font-weight: ${r.meterCondition && r.meterCondition !== 'Operational' ? '700' : '400'};">${r.meterConditionFormatted || 'Operational'}</td>
          <td style="text-align: center;">
            <span class="badge ${r.serviceStatus === 'CUT-OFF' ? 'badge-danger' : (r.paymentStatus === 'PAID' ? 'badge-success' : 'badge-warning')}">${r.serviceStatus === 'CUT-OFF' ? 'CUT-OFF' : r.paymentStatus}</span>
          </td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="14" style="text-align: center; padding: 22px; color: #64748B;">
          No reading, billing, cut-off, or meter condition records found for <strong>${zoneLabel}</strong> under <strong>${periodLabel}</strong>.<br>
          Try switching the filter between <em>"Today"</em>, <em>"This Month"</em>, and <em>"All Records"</em>.
        </td>
      </tr>
    `;

    return `
      <div class="report-document">
        <header class="report-header">
          <div class="report-brand">
            <h2>${this.association.name}</h2>
            <p>${this.association.address}</p>
            <p class="sub">${this.association.regNo} • TIN: ${this.association.tin}</p>
          </div>
          <div class="report-title-badge">${targetConsumer ? 'CONSUMER READING & BILLING LEDGER' : `${zone === 'ALL' ? 'ALL ZONES' : zone.toUpperCase()} — READING & BILLING REPORT`}</div>
          <div class="report-meta">
            <div><strong>District / Scope:</strong> ${zoneLabel}</div>
            <div><strong>Filter Period:</strong> ${periodLabel}</div>
            <div><strong>Generated:</strong> ${new Date().toLocaleString()}</div>
          </div>
        </header>

        <div class="report-metrics-grid" style="grid-template-columns: repeat(4, 1fr);">
          <div class="metric-card">
            <span class="lbl">Records Listed</span>
            <span class="val">${rows.length}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Water Consumed</span>
            <span class="val">${totalVolume.toLocaleString()} m³</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Current Bills</span>
            <span class="val">PHP ${totalBilled.toFixed(2)}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Collected</span>
            <span class="val" style="color: #059669;">PHP ${totalPaid.toFixed(2)}</span>
          </div>
        </div>

        <table class="report-table">
          <thead>
            <tr>
              <th style="width: 24px;">#</th>
              <th>Consumer / Meter Owner</th>
              <th>Account #</th>
              <th>Meter #</th>
              <th>Zone</th>
              <th>Date &amp; Time</th>
              <th style="text-align: right;">Prev (m³)</th>
              <th style="text-align: right;">Curr (m³)</th>
              <th style="text-align: right;">Usage</th>
              <th style="text-align: right;">Bill (PHP)</th>
              <th>Na Cut-Off (Date)</th>
              <th>Na Reconnect (Date)</th>
              <th>Meter Condition / Issue</th>
              <th style="text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
          <tfoot>
            <tr style="background: #F8FAFC; font-weight: 800;">
              <td colspan="8" style="text-align: right;">TOTALS (${rows.length} records):</td>
              <td style="text-align: right; color: #0F766E;">${totalVolume.toLocaleString()} m³</td>
              <td style="text-align: right;">PHP ${totalBilled.toFixed(2)}</td>
              <td colspan="4"></td>
            </tr>
          </tfoot>
        </table>

        <div class="report-signatures">
          <div>
            <div class="sig-line">Prepared & Uploaded by (Meter Reader):</div>
            <strong>Field Operations Reader</strong>
            <div style="font-size: 10px; color: #64748B;">Dicklum Water Association</div>
          </div>
          <div>
            <div class="sig-line">Received & Verified at Office by:</div>
            <strong>Office Cashier / Treasurer</strong>
            <div style="font-size: 10px; color: #64748B;">Barangay Diclum Office</div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Pure-JS Zero-Dependency Genuine Office Open XML (.xlsx) Builder
   * Generates a 100% valid .xlsx ZIP archive that opens cleanly in Microsoft Excel Mobile (Android/iOS),
   * Excel Desktop, Google Sheets, and WPS Office — 100% offline with zero warnings!
   */
  _buildGenuineXlsxUint8Array(sheetTitle, scopeLine, filterLine, headers, dataRows, totalsRow) {
    const xmlEsc = (val) => String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    const colLetter = (idx) => {
      let s = '';
      let n = idx;
      while (n >= 0) {
        s = String.fromCharCode((n % 26) + 65) + s;
        n = Math.floor(n / 26) - 1;
      }
      return s;
    };

    const makeCell = (rowNum, colIdx, value, styleId = 0, forceNumeric = false) => {
      const ref = `${colLetter(colIdx)}${rowNum}`;
      if (forceNumeric && typeof value === 'number' && !isNaN(value)) {
        return `<c r="${ref}" s="${styleId}"><v>${value}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t>${xmlEsc(value)}</t></is></c>`;
    };

    const xmlRows = [];
    // Row 1: Title Banner
    xmlRows.push(`<row r="1" ht="24" customHeight="1">${makeCell(1, 0, sheetTitle, 1)}</row>`);
    // Row 2: Scope & Filter Metadata
    xmlRows.push(`<row r="2" ht="18" customHeight="1">${makeCell(2, 0, scopeLine, 2)}${makeCell(2, 6, filterLine, 2)}</row>`);
    // Row 3: Column Headers
    xmlRows.push(
      `<row r="3" ht="22" customHeight="1">${headers.map((h, i) => makeCell(3, i, h, 3)).join('')}</row>`
    );

    // Data Rows (Row 4+)
    let rNum = 4;
    const numericCols = new Set([0, 7, 8, 9, 10]); // #, Prev, Curr, Usage, Bill
    for (const row of dataRows) {
      const cells = row.map((val, cIdx) => {
        const isNum = numericCols.has(cIdx) && typeof val === 'number' && !isNaN(val);
        const styleId = cIdx === 10 ? 5 : (isNum ? 4 : 6);
        return makeCell(rNum, cIdx, val, styleId, isNum);
      }).join('');
      xmlRows.push(`<row r="${rNum}">${cells}</row>`);
      rNum++;
    }

    // Totals Row
    if (totalsRow && totalsRow.length > 0) {
      const cells = totalsRow.map((val, cIdx) => {
        const isNum = typeof val === 'number' && !isNaN(val);
        return makeCell(rNum, cIdx, val, 7, isNum);
      }).join('');
      xmlRows.push(`<row r="${rNum}" ht="20" customHeight="1">${cells}</row>`);
    }

    const lastCol = colLetter(Math.max(0, headers.length - 1));
    const colWidths = [5, 26, 15, 14, 14, 22, 19, 12, 12, 12, 14, 13, 20, 20, 24, 13];
    const colsXml = colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');

    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${xmlRows.join('')}</sheetData>
  <mergeCells count="3">
    <mergeCell ref="A1:${lastCol}1"/>
    <mergeCell ref="A2:F2"/>
    <mergeCell ref="G2:${lastCol}2"/>
  </mergeCells>
</worksheet>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="5">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Dicklum Water Records" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    // Build standard uncompressed (STORE method 0) ZIP archive with valid IEEE CRC32
    const enc = new TextEncoder();
    const entries = [
      { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
      { name: '_rels/.rels', data: enc.encode(rootRelsXml) },
      { name: 'xl/workbook.xml', data: enc.encode(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(workbookRelsXml) },
      { name: 'xl/styles.xml', data: enc.encode(stylesXml) },
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml) }
    ];

    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[i] = c >>> 0;
    }
    const crc32 = (bytes) => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const crc = crc32(entry.data);
      const size = entry.data.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const lhv = new DataView(lh.buffer);
      lhv.setUint32(0, 0x04034b50, true);
      lhv.setUint16(4, 20, true);
      lhv.setUint16(6, 0, true);
      lhv.setUint16(8, 0, true); // STORE
      lhv.setUint16(10, 0, true);
      lhv.setUint16(12, 0, true);
      lhv.setUint32(14, crc, true);
      lhv.setUint32(18, size, true);
      lhv.setUint32(22, size, true);
      lhv.setUint16(26, nameBytes.length, true);
      lhv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, entry.data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const chv = new DataView(ch.buffer);
      chv.setUint32(0, 0x02014b50, true);
      chv.setUint16(4, 20, true);
      chv.setUint16(6, 20, true);
      chv.setUint16(8, 0, true);
      chv.setUint16(10, 0, true);
      chv.setUint16(12, 0, true);
      chv.setUint16(14, 0, true);
      chv.setUint32(16, crc, true);
      chv.setUint32(20, size, true);
      chv.setUint32(24, size, true);
      chv.setUint16(28, nameBytes.length, true);
      chv.setUint16(30, 0, true);
      chv.setUint16(32, 0, true);
      chv.setUint16(34, 0, true);
      chv.setUint16(36, 0, true);
      chv.setUint32(38, 0, true);
      chv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + entry.data.length;
    }

    const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  _uint8ToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  }

  /**
   * Generates & Downloads a genuine Microsoft Excel (.xlsx) Spreadsheet Table
   * Compatible with Microsoft Excel Mobile (Android/iOS), Excel Desktop, Google Sheets & WPS Office!
   */
  downloadExcelReport(opts = {}) {
    const {
      zone = 'ALL',
      periodMode = 'today',
      consumerId = '',
      consumers = [],
      meters = [],
      bills = [],
      readings = [],
      activeBillingPeriod = 'October 2026'
    } = opts;

    const rows = this.filterRecords({
      zone,
      periodMode,
      consumerId,
      consumers,
      meters,
      bills,
      readings,
      activeBillingPeriod
    });

    const targetConsumer = consumerId ? (consumers || []).find(c => c.id === consumerId) : null;
    const periodLabel = periodMode === 'today'
      ? `Records Made Today (${new Date().toLocaleDateString()})`
      : periodMode === 'month'
        ? `Records of This Month (${activeBillingPeriod})`
        : 'All Historical Records';

    const titleScope = targetConsumer
      ? `${targetConsumer.name} (${targetConsumer.accountNo})`
      : (zone === 'ALL' ? 'All Zones (Zone 1 to Zone 4)' : zone);

    let totalVolume = 0;
    let totalBilled = 0;

    const headers = [
      '#',
      'Consumer / Water Meter Owner',
      'Account No.',
      'Water Meter # (WM)',
      'Zone',
      'Address',
      'Reading / Event Date',
      'Prev Reading (m3)',
      'Curr Reading (m3)',
      'Consumption (m3)',
      'Current Bill (PHP)',
      'Service Status',
      'Na Cut-Off (Date & Time)',
      'Na Reconnect (Date & Time)',
      'Meter Condition / Issue',
      'Payment Status'
    ];

    const dataRows = rows.map((r, idx) => {
      totalVolume += Number(r.consumption || 0);
      totalBilled += Number(r.totalAmountDue || 0);
      const d = new Date(r.dateIso);
      const dateStr = !isNaN(d.getTime())
        ? `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : '';
      return [
        idx + 1,
        r.consumerName || '',
        r.accountNo || '',
        r.meterNo || '',
        r.zone || '',
        r.address || '',
        dateStr,
        Number(r.previousReading || 0),
        Number(r.currentReading || 0),
        Number(r.consumption || 0),
        Number(Number(r.totalAmountDue || 0).toFixed(2)),
        r.serviceStatus || 'ACTIVE',
        r.cutOffFormatted || '—',
        r.reconnectedFormatted || '—',
        r.meterConditionFormatted || 'Operational',
        r.paymentStatus || ''
      ];
    });

    const totalsRow = [
      '', '', '', '', '', '', '', '',
      `TOTALS (${rows.length}):`,
      totalVolume,
      Number(totalBilled.toFixed(2)),
      '', '', '', '', ''
    ];

    const xlsxBytes = this._buildGenuineXlsxUint8Array(
      'DICKLUM WATER ASSOCIATION, INC. — OFFICIAL METER READING, BILLING & SERVICE RECORDS',
      `Scope / Zone: ${titleScope}`,
      `Filter: ${periodLabel}`,
      headers,
      dataRows,
      totalsRow
    );

    const cleanScope = (targetConsumer ? targetConsumer.name : zone).replace(/[^a-zA-Z0-9_-]/g, '_');
    const datePart = new Date().toISOString().slice(0, 10);
    const filename = `Dicklum_${cleanScope}_${periodMode}_${datePart}.xlsx`;
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    // 1. Native Android APK Direct Save to Downloads/DicklumWater/ (Genuine binary .xlsx!)
    if (typeof window !== 'undefined' && window.AndroidBackupBridge && typeof window.AndroidBackupBridge.saveFileToDownloads === 'function') {
      try {
        const b64 = this._uint8ToBase64(xlsxBytes);
        const rawRes = window.AndroidBackupBridge.saveFileToDownloads(filename, b64, mime, true);
        const parsed = typeof rawRes === 'string' ? JSON.parse(rawRes) : rawRes;
        if (parsed && parsed.ok) {
          return { count: rows.length, filename, savedPath: parsed.path || `Downloads/DicklumWater/${filename}`, method: 'android-downloads-folder' };
        }
      } catch (nativeErr) {
        console.warn('Android Excel (.xlsx) save notice:', nativeErr);
      }
    }

    // 2. Desktop / Mobile Browser Download (Genuine .xlsx Blob with 60s retention)
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([xlsxBytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { document.body.removeChild(a); } catch (_) {}
        try { URL.revokeObjectURL(url); } catch (_) {}
      }, 60000);
    }

    return { count: rows.length, filename, method: 'browser-download', bytes: xlsxBytes.length };
  }

  /**
   * Generates Monthly Billing & Revenue Summary Report
   */
  generateBillingSummaryHTML(billingPeriod, bills = [], consumers = [], meters = []) {
    const targetPeriod = String(billingPeriod || '').trim().toLowerCase();
    const periodBills = (bills || []).filter(b => {
      if (!b) return false;
      if (!targetPeriod) return true;
      const bp = String(b.billingPeriod || '').toLowerCase();
      return bp === targetPeriod || bp.includes(targetPeriod);
    });
    
    let totalVolume = 0;
    let totalBilled = 0;
    let totalCollected = 0;
    let totalUnpaid = 0;
    let paidCount = 0;

    const rows = periodBills.length > 0 ? periodBills.map((b, idx) => {
      const consumer = (consumers || []).find(c => c.id === b.consumerId) || { name: 'Unknown', accountNo: 'N/A', zone: 'Zone 1' };
      const meter = (meters || []).find(m => m.id === b.meterId || m.consumerId === b.consumerId) || { meterNo: 'N/A' };
      
      totalVolume += (b.consumption || 0);
      totalBilled += (b.totalAmountDue || 0);
      totalCollected += (b.amountPaid || 0);
      const balance = Math.max(0, (b.totalAmountDue || 0) - (b.amountPaid || 0));
      totalUnpaid += balance;
      if (b.paymentStatus === 'PAID') paidCount++;

      return `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td><strong>${consumer.name}</strong></td>
          <td style="font-family: monospace;">${consumer.accountNo}</td>
          <td style="font-family: monospace;">${meter.meterNo}</td>
          <td>${consumer.zone || 'Zone 1'}</td>
          <td style="text-align: right;">${(b.previousReading || 0).toLocaleString()}</td>
          <td style="text-align: right;">${(b.currentReading || 0).toLocaleString()}</td>
          <td style="text-align: right; font-weight: 700;">${(b.consumption || 0).toLocaleString()} m³</td>
          <td style="text-align: right;">PHP ${(b.totalAmountDue || 0).toFixed(2)}</td>
          <td style="text-align: right; color: #059669;">PHP ${(b.amountPaid || 0).toFixed(2)}</td>
          <td style="text-align: right; color: ${balance > 0 ? '#DC2626' : '#64748B'}; font-weight: 700;">
            PHP ${balance.toFixed(2)}
          </td>
          <td style="text-align: center;">
            <span class="badge ${b.paymentStatus === 'PAID' ? 'badge-success' : 'badge-danger'}">
              ${b.paymentStatus}
            </span>
          </td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="12" style="text-align: center; padding: 24px; color: #64748B;">
          No billing records found for period: <strong>${billingPeriod || 'Current Period'}</strong>.<br>
          Record meter readings in Reading Mode to populate official monthly summaries.
        </td>
      </tr>
    `;

    return `
      <div class="report-document">
        <header class="report-header">
          <div class="report-brand">
            <h2>${this.association.name}</h2>
            <p>${this.association.address}</p>
            <p class="sub">${this.association.regNo} • TIN: ${this.association.tin}</p>
          </div>
          <div class="report-title-badge">MONTHLY BILLING & REVENUE SUMMARY</div>
          <div class="report-meta">
            <div><strong>Billing Period:</strong> ${billingPeriod || 'Consolidated Summary'}</div>
            <div><strong>Generated:</strong> ${new Date().toLocaleDateString()}</div>
          </div>
        </header>

        <div class="report-metrics-grid">
          <div class="metric-card">
            <span class="lbl">Total Accounts Billed</span>
            <span class="val">${periodBills.length}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Volume Billed</span>
            <span class="val">${totalVolume.toLocaleString()} m³</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Assessment Due</span>
            <span class="val">PHP ${totalBilled.toFixed(2)}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Total Collections</span>
            <span class="val" style="color: #059669;">PHP ${totalCollected.toFixed(2)}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Uncollected Balance</span>
            <span class="val" style="color: ${totalUnpaid > 0 ? '#DC2626' : '#64748B'};">PHP ${totalUnpaid.toFixed(2)}</span>
          </div>
          <div class="metric-card">
            <span class="lbl">Collection Efficiency</span>
            <span class="val">${totalBilled > 0 ? ((totalCollected / totalBilled) * 100).toFixed(1) : 0}%</span>
          </div>
        </div>

        <table class="report-table">
          <thead>
            <tr>
              <th style="width: 30px;">#</th>
              <th>Consumer Name</th>
              <th>Account #</th>
              <th>Meter #</th>
              <th>Zone</th>
              <th style="text-align: right;">Prev (m³)</th>
              <th style="text-align: right;">Curr (m³)</th>
              <th style="text-align: right;">Usage</th>
              <th style="text-align: right;">Amount Due</th>
              <th style="text-align: right;">Paid</th>
              <th style="text-align: right;">Balance</th>
              <th style="text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
          <tfoot>
            <tr style="background: #F8FAFC; font-weight: 800;">
              <td colspan="7" style="text-align: right;">TOTALS:</td>
              <td style="text-align: right;">${totalVolume.toLocaleString()} m³</td>
              <td style="text-align: right;">PHP ${totalBilled.toFixed(2)}</td>
              <td style="text-align: right; color: #059669;">PHP ${totalCollected.toFixed(2)}</td>
              <td style="text-align: right; color: #DC2626;">PHP ${totalUnpaid.toFixed(2)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>

        <div class="report-signatures">
          <div>
            <div class="sig-line">Prepared by (Meter Reader / Cashier):</div>
            <strong>Field Operations Officer</strong>
            <div style="font-size: 10px; color: #64748B;">Dicklum Water Association</div>
          </div>
          <div>
            <div class="sig-line">Verified by:</div>
            <strong>Association Treasurer / President</strong>
            <div style="font-size: 10px; color: #64748B;">Audit & Collections</div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Generates Master Consumer & Water Meter Directory Listing
   */
  generateConsumerDirectoryHTML(consumers = [], meters = [], clusters = []) {
    const list = consumers || [];
    const rows = list.length > 0 ? list.map((c, idx) => {
      const meter = (meters || []).find(m => m.consumerId === c.id);
      const cluster = meter && meter.clusterId ? (clusters || []).find(cl => cl.id === meter.clusterId) : null;
      const hasHouseGps = Boolean(c.householdLat && c.householdLng);
      const hasMeterGps = Boolean(meter && meter.meterLat && meter.meterLng);

      return `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td><strong>${c.name}</strong></td>
          <td style="font-family: monospace;">${c.accountNo}</td>
          <td>${c.zone}</td>
          <td>${meter ? meter.meterNo : '<em style="color:#94A3B8;">None</em>'}</td>
          <td>${cluster ? `${cluster.name} (Cluster)` : (meter ? 'Individual Standpipe' : 'N/A')}</td>
          <td style="font-size: 10.5px;">
            House: ${hasHouseGps ? `${c.householdLat.toFixed(5)}, ${c.householdLng.toFixed(5)}` : '<span style="color:#DC2626;">Unpinned</span>'}<br>
            Meter: ${hasMeterGps ? `${meter.meterLat.toFixed(5)}, ${meter.meterLng.toFixed(5)}` : '<span style="color:#DC2626;">Unpinned</span>'}
          </td>
          <td style="text-align: center;">
            <span class="badge ${c.status === 'Active' ? 'badge-success' : 'badge-danger'}">${c.status}</span>
          </td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="8" style="text-align: center; padding: 24px; color: #64748B;">
          No registered consumers in database.
        </td>
      </tr>
    `;

    return `
      <div class="report-document">
        <header class="report-header">
          <div class="report-brand">
            <h2>${this.association.name}</h2>
            <p>${this.association.address}</p>
          </div>
          <div class="report-title-badge">MASTER CONSUMER & WATER METER DIRECTORY</div>
          <div class="report-meta">
            <div><strong>Total Registered Consumers:</strong> ${list.length}</div>
            <div><strong>Generated:</strong> ${new Date().toLocaleDateString()}</div>
          </div>
        </header>

        <table class="report-table">
          <thead>
            <tr>
              <th style="width: 30px;">#</th>
              <th>Consumer Name</th>
              <th>Account #</th>
              <th>District / Zone</th>
              <th>Meter #</th>
              <th>Installation Type</th>
              <th>GPS Location Status</th>
              <th style="text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  }
}

if (typeof window !== 'undefined') {
  window.reportsEngine = new ReportsEngine();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ReportsEngine };
}
