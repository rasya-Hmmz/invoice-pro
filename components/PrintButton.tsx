'use client';

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white font-medium px-4 py-2 rounded-lg shadow-sm transition-all mt-3"
      aria-label="Cetak invoice ke PDF atau printer"
    >
      <span>Cetak Invoice</span>
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M9 5H7a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2zm10 3H15a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2zm3.5 2c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5S14.83 5.5 14 5.5S12.5 6.17 12.5 7s.67 1.5 1.5 1.5zM21 9a1 1 0 0 1-1 1H14a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2a1 1 0 0 1 1 1H2v2h2v2h8v2H2v2h20v-2h-3v2h.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5S5.5 13.5 4.5 13.5S3 12.83 3 12S3.5 11 4.5 11h15a1 1 0 0 1 1 1v2z"/>
      </svg>
    </button>
  );
}
