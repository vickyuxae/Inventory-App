import React from 'react';
import { Hammer } from 'lucide-react';
import {
  formatDateTimeWithSettings,
  formatWorkshopFullAddress,
} from '../../services/formatting';
import { WorkshopBrandingAsset, WorkshopSettings } from '../../types/inventory';

interface PdfHeaderPreviewProps {
  settings: WorkshopSettings;
  branding: WorkshopBrandingAsset;
}

export const PdfHeaderPreview: React.FC<PdfHeaderPreviewProps> = ({ settings, branding }) => {
  const { profile, pdfBranding, general } = settings;
  const fullAddress = formatWorkshopFullAddress(profile);
  const contactParts = [
    profile.primaryPhone ? `Tel: ${profile.primaryPhone}` : '',
    profile.email ? `Email: ${profile.email}` : '',
    profile.website || '',
  ].filter(Boolean);

  const logoElement = pdfBranding.showLogo ? (
    branding.logoDataUrl ? (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-white/95 p-1">
        <img
          src={branding.logoDataUrl}
          alt={profile.workshopName || 'Workshop logo'}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    ) : (
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-white"
        style={{ backgroundColor: pdfBranding.accentColor || '#9A5B25' }}
      >
        <Hammer className="h-6 w-6" aria-hidden="true" />
      </div>
    )
  ) : null;

  const isCentered = pdfBranding.logoPosition === 'center';
  const isRight = pdfBranding.logoPosition === 'right';
  const clampedFontSize = Math.max(12, Math.min(26, pdfBranding.workshopNameFontSize || 18));

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm dark:border-stone-700">
      <div className="border-b border-stone-200 bg-stone-50 px-4 py-2 text-[11px] font-medium text-stone-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
        Live PDF Document Header &amp; Footer Preview (A4 Official Record)
      </div>

      <div className="relative bg-white text-stone-900">
        {/* Header Band */}
        <div
          className="px-5 py-4 transition-colors"
          style={{
            backgroundColor: pdfBranding.headerBackground || '#1C1B19',
            color: pdfBranding.headerTextColor || '#FFFFFF',
          }}
        >
          <div
            className={`flex gap-4 ${
              isCentered
                ? 'flex-col items-center text-center'
                : isRight
                ? 'flex-row-reverse items-start justify-between text-left'
                : 'flex-row items-start justify-between text-left'
            }`}
          >
            <div
              className={`flex gap-3.5 ${
                isCentered
                  ? 'flex-col items-center'
                  : isRight
                  ? 'flex-1 flex-row-reverse items-center justify-between'
                  : 'flex-1 flex-row items-center'
              }`}
            >
              {logoElement}
              <div className="min-w-0">
                <div
                  className="font-display font-bold leading-tight tracking-tight"
                  style={{ fontSize: `${clampedFontSize}px` }}
                >
                  {profile.workshopName || 'Workshop Name'}
                </div>
                {profile.businessDisplayName &&
                  profile.businessDisplayName !== profile.workshopName && (
                    <div className="mt-0.5 text-[11px] opacity-85">
                      {profile.businessDisplayName}
                    </div>
                  )}
                {pdfBranding.showAddress && fullAddress && (
                  <div className="mt-1 text-[11px] opacity-85">{fullAddress}</div>
                )}
                {pdfBranding.showContactInfo && contactParts.length > 0 && (
                  <div className="mt-0.5 text-[11px] opacity-85">
                    {contactParts.join('  ·  ')}
                  </div>
                )}
                {pdfBranding.showTaxNumber && (profile.taxNumber || profile.registrationNumber) && (
                  <div className="mt-0.5 text-[10px] opacity-75">
                    {[
                      profile.registrationNumber ? `Reg: ${profile.registrationNumber}` : '',
                      profile.taxNumber ? `Tax ID: ${profile.taxNumber}` : '',
                    ]
                      .filter(Boolean)
                      .join('  ·  ')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Accent Line */}
        <div
          className="h-1 w-full"
          style={{ backgroundColor: pdfBranding.accentColor || '#9A5B25' }}
        />

        {/* Sample Body with Optional Watermark */}
        <div className="relative px-5 py-4">
          {pdfBranding.watermarkText.trim() && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              <span className="-rotate-12 select-none font-display text-3xl font-bold uppercase tracking-widest text-stone-300/45">
                {pdfBranding.watermarkText}
              </span>
            </div>
          )}

          <div className="relative flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-2.5">
            <div>
              <div className="text-sm font-bold text-stone-900">
                Goods Received Note (GRN)
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500">
                1 verified goods delivery line
              </div>
            </div>
            <div className="text-right text-[11px] text-stone-500">
              <div
                className="font-mono font-bold"
                style={{ color: pdfBranding.accentColor || '#9A5B25' }}
              >
                {settings.numbering.grnPrefix || 'GRN'}
                {settings.numbering.grnIncludeYear ? `-${new Date().getFullYear()}` : ''}-00001
              </div>
              <div>Generated {formatDateTimeWithSettings(new Date().toISOString(), general)}</div>
            </div>
          </div>

          {/* Sample Mini Table Row */}
          <div className="relative mt-3 overflow-hidden rounded border border-stone-200 text-[11px]">
            <div
              className="grid grid-cols-4 px-3 py-1.5 font-semibold text-white"
              style={{ backgroundColor: pdfBranding.accentColor || '#9A5B25' }}
            >
              <span>Code</span>
              <span>Material</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit Cost</span>
            </div>
            <div className="grid grid-cols-4 bg-stone-50/70 px-3 py-1.5 text-stone-700">
              <span className="font-mono">WD-OAK-018</span>
              <span>European White Oak</span>
              <span className="text-right font-mono">24 Sheets</span>
              <span className="text-right font-mono">
                {general.currencySymbol || general.currencyCode} 4,500
              </span>
            </div>
          </div>

          {/* Signature Lines */}
          <div className="relative mt-5 grid grid-cols-2 gap-8 pt-2 text-[11px] text-stone-600">
            <div>
              <div className="h-5 border-b border-stone-300" />
              <div className="mt-1 text-[10px] text-stone-500">
                {pdfBranding.preparedByLabel || 'Prepared By'}
              </div>
              <div className="font-semibold text-stone-800">{profile.contactPerson || '—'}</div>
            </div>
            <div>
              <div className="h-5 border-b border-stone-300" />
              <div className="mt-1 text-[10px] text-stone-500">
                {pdfBranding.approvedByLabel || 'Approved By'}
              </div>
              <div className="font-semibold text-stone-800">{profile.managerName || '—'}</div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-5 py-2 text-[10px] text-stone-500">
          <span className="truncate">{pdfBranding.footerText || 'Official Workshop Document'}</span>
          <span className="shrink-0 font-mono">Page 1 of 1</span>
        </div>
      </div>
    </div>
  );
};
