import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { PdfGenerationResult } from '../../types/inventory';
import { PdfPreviewModal } from './PdfPreviewModal';
import { PrintableReportData, PrintableReportSheet } from './PrintableReportSheet';

interface ReportExportContextValue {
  openPdfPreview: (
    title: string,
    result: PdfGenerationResult,
    printableData?: PrintableReportData
  ) => void;
  printReport: (report: PrintableReportData) => void;
}

const ReportExportContext = createContext<ReportExportContextValue | null>(null);

export const ReportExportProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [previewState, setPreviewState] = useState<{
    title: string;
    result: PdfGenerationResult;
    printableData?: PrintableReportData;
  } | null>(null);
  const [printableReport, setPrintableReport] = useState<PrintableReportData | null>(null);

  const closePreview = useCallback(() => {
    setPreviewState((prev) => {
      if (prev?.result.blobUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(prev.result.blobUrl);
      }
      return null;
    });
  }, []);

  const printReport = useCallback((report: PrintableReportData) => {
    setPrintableReport(report);
    window.setTimeout(() => {
      window.print();
    }, 90);
  }, []);

  const openPdfPreview = useCallback(
    (title: string, result: PdfGenerationResult, printableData?: PrintableReportData) => {
      setPreviewState((prev) => {
        if (prev?.result.blobUrl && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(prev.result.blobUrl);
        }
        return { title, result, printableData };
      });
    },
    []
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewState) {
        closePreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closePreview, previewState]);

  return (
    <ReportExportContext.Provider value={{ openPdfPreview, printReport }}>
      <div className="no-print">{children}</div>
      <PrintableReportSheet report={printableReport} />
      <PdfPreviewModal
        title={previewState?.title ?? ''}
        result={previewState?.result ?? null}
        onClose={closePreview}
        onPrint={
          previewState?.printableData
            ? () => printReport(previewState.printableData!)
            : undefined
        }
      />
    </ReportExportContext.Provider>
  );
};

export function useReportExport() {
  const ctx = useContext(ReportExportContext);
  if (!ctx) {
    throw new Error('useReportExport must be used within ReportExportProvider');
  }
  return ctx;
}
