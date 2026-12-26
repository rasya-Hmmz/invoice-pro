export default function InvoiceLoading({ detail = false }: { detail?: boolean }) {
  return <div className={`invoice-loading${detail ? ' invoice-workspace' : ''}`}>
    <p role="status">{detail ? 'Memuat detail invoice…' : 'Memuat daftar invoice…'}</p>
    <div className="loading-lines" aria-hidden="true"><span /><span /><span /></div>
  </div>;
}
