import React from 'react';
import { useSettings } from '../../context/SettingsContext';
import {
  formatDateTimeWithSettings,
  formatWorkshopFullAddress,
} from '../../services/formatting';

export interface PrintableReportSection {
  heading?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  footerRow?: Array<string | number>;
}

export interface PrintableReportData {
  title: string;
  documentNumber: string;
  subtitle?: string;
  kpis?: Array<{ label: string; value: string }>;
  sections: PrintableReportSection[];
  preparedBy?: string;
  approvedBy?: string;
}

interface PrintableReportSheetProps {
  report: PrintableReportData | null;
}

export const PrintableReportSheet: React.FC<PrintableReportSheetProps> = ({ report }) => {
  const { workshopSettings, workshopBranding } = useSettings();
  if (!report) return null;

  const { profile, pdfBranding, general } = workshopSettings;
  const fullAddress = pdfBranding.showAddress ? formatWorkshopFullAddress(profile) : '';
  const contactLine = pdfBranding.showContactInfo
    ? [profile.primaryPhone ? `Tel: ${profile.primaryPhone}` : '', profile.email, profile.website]
        .filter(Boolean)
        .join('  |  ')
    : '';
  const taxLine = pdfBranding.showTaxNumber
    ? [
        profile.registrationNumber ? `Reg: ${profile.registrationNumber}` : '',
        profile.taxNumber ? `Tax ID: ${profile.taxNumber}` : '',
      ]
        .filter(Boolean)
        .join('  |  ')
    : '';

  return (
    <div className="print-sheet-only bg-white text-stone-900">
      {/* Branded A4 Header */}
      <div
        className="flex items-center justify-between gap-4 border-b-2 pb-4"
        style={{ borderColor: pdfBranding.accentColor || '#9A5B25' }}
      >
        <div className="flex items-center gap-4">
          {pdfBranding.showLogo && workshopBranding.logoDataUrl && (
            <img
              src={workshopBranding.logoDataUrl}
              alt={profile.workshopName || 'Workshop Logo'}
              className="h-12 w-12 object-contain"
            />
          )}
          <div>
            <h1 className="text-lg font-bold tracking-tight text-stone-900">
              {profile.workshopName || 'Furniture Workshop'}
            </h1>
            {fullAddress && <p className="text-xs text-stone-600">{fullAddress}</p>}
            {contactLine && <p className="text-xs text-stone-600">{contactLine}</p>}
            {taxLine && <p className="text-[11px] text-stone-500">{taxLine}</p>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-bold text-stone-900">{report.title}</div>
          <div
            className="mt-0.5 font-mono text-xs font-bold"
            style={{ color: pdfBranding.accentColor || '#9A5B25' }}
          >
            {report.documentNumber}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500">
            {formatDateTimeWithSettings(new Date().toISOString(), general)}
          </div>
        </div>
      </div>

      {report.subtitle && (
        <p className="mt-2.5 text-xs font-medium text-stone-600">{report.subtitle}</p>
      )}

      {/* KPI Summary Grid */}
      {report.kpis && report.kpis.length > 0 && (
        <div className="mt-4 grid grid-cols-4 gap-3 border border-stone-200 bg-stone-50 p-3">
          {report.kpis.map((kpi) => (
            <div key={kpi.label}>
              <div className="text-[10px] font-medium text-stone-500">{kpi.label}</div>
              <div className="mt-0.5 font-mono text-xs font-bold text-stone-900">{kpi.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Data Sections */}
      <div className="mt-5 space-y-5">
        {report.sections.map((section, sIdx) => (
          <div key={sIdx}>
            {section.heading && (
              <h2 className="mb-1.5 border-b border-stone-200 pb-1 text-xs font-bold text-stone-900">
                {section.heading}
              </h2>
            )}
            <table
              className={`print-table-repeat w-full border-collapse border border-stone-200 ${
                section.headers.length > 8 ? 'text-[9.5px]' : 'text-[11px]'
              }`}
            >
              <thead>
                <tr
                  className="text-left text-white"
                  style={{ backgroundColor: pdfBranding.accentColor || '#9A5B25' }}
                >
                  {section.headers.map((h, idx) => (
                    <th key={idx} className="border border-stone-200 px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.rows.length > 0 ? (
                  section.rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-stone-50/70' : 'bg-white'}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="border border-stone-200 px-2 py-1 text-stone-800">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={Math.max(1, section.headers.length)}
                      className="border border-stone-200 px-2 py-3 text-center text-stone-500"
                    >
                      No records match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {section.footerRow && (
                <tfoot>
                  <tr className="bg-stone-100 font-bold text-stone-900">
                    {section.footerRow.map((cell, fIdx) => (
                      <td key={fIdx} className="border border-stone-200 px-2 py-1.5">
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
      </div>

      {/* Signature & Official Footer */}
      <div className="mt-10 grid grid-cols-2 gap-12 pt-4">
        <div>
          <div className="h-8 border-b border-stone-300" />
          <div className="mt-1.5 text-[10px] text-stone-500">
            {pdfBranding.preparedByLabel || 'Prepared By'}
          </div>
          <div className="text-xs font-semibold text-stone-800">
            {report.preparedBy || profile.contactPerson || 'Workshop Operator'}
          </div>
        </div>
        <div>
          <div className="h-8 border-b border-stone-300" />
          <div className="mt-1.5 text-[10px] text-stone-500">
            {pdfBranding.approvedByLabel || 'Approved By'}
          </div>
          <div className="text-xs font-semibold text-stone-800">
            {report.approvedBy || profile.managerName || 'Workshop Manager'}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-stone-200 pt-2 text-[10px] text-stone-500">
        {pdfBranding.footerText || 'Official Workshop Inventory Record'} · {report.documentNumber}
      </div>
    </div>
  );
};
