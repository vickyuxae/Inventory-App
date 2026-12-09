import React from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import { PdfGenerationResult } from '../../types/inventory';

interface PdfPreviewModalProps {
  title: string;
  result: PdfGenerationResult | null;
  onClose: () => void;
  onPrint?: () => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  title,
  result,
  onClose,
  onPrint,
}) => {
  if (!result) return null;

  const previewSrc = result.blobUrl ? `${result.blobUrl}#view=Fit` : result.dataUri;

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = result.blobUrl || result.dataUri;
    link.download = result.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-modal-title"
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-5 w-5 shrink-0 text-[#9A5B25]" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="pdf-preview-modal-title"
                className="truncate font-display text-base font-bold text-stone-900 dark:text-stone-100"
              >
                {title}
              </h2>
              <p className="truncate font-mono text-[11px] text-stone-500 dark:text-stone-400">
                A4 Fit-to-Page · {result.filename}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onPrint && (
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print A4</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
              aria-label="Close PDF preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-stone-100 p-3 dark:bg-[#121110]">
          {previewSrc ? (
            <iframe
              title={title}
              src={previewSrc}
              className="h-full w-full rounded-lg border border-stone-300 bg-white dark:border-stone-700"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-stone-300 bg-white p-6 text-center dark:border-stone-700 dark:bg-[#1C1B19]">
              <FileText className="h-10 w-10 text-[#9A5B25]" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                PDF ready for download ({result.filename})
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
