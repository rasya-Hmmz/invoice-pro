import Image from 'next/image';

const guide = [
  { image: 'buat-invoice', title: 'Buat invoice', text: 'Pilih Buat invoice, isi nama pelanggan dan rincian barang atau jasa, lalu pilih Simpan.', alt: 'Form Buat invoice dengan nama pelanggan, rincian jasa, dan tombol Simpan.' },
  { image: 'simpan-pdf', title: 'Simpan dan kirim PDF', text: 'Di detail invoice, pilih Cetak / Simpan PDF. Kirim PDF sendiri ke pelanggan, lalu pilih Tandai terkirim.', alt: 'Detail draf invoice dengan tombol Cetak / Simpan PDF dan Tandai terkirim.' },
  { image: 'catat-dp', title: 'Catat pembayaran', text: 'Pilih Catat pembayaran saat DP atau cicilan masuk. Cek sisa tagihan dan catat pembayaran berikutnya sampai lunas.', alt: 'Detail invoice dibayar sebagian dengan sisa tagihan dan tombol Catat pembayaran.' },
];

export default function GuideSteps({ local = false }: { local?: boolean }) {
  return <ol className="guide-steps" style={local ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined} id="panduan" role="list" tabIndex={-1}>
    {guide.map((step, index) => <li key={step.image}>
      <h3>{index + 1}. {step.title}</h3>
      <p>{step.text}</p>
      <Image unoptimized src={`/panduan/${step.image}.webp`} width={430} height={850} loading="lazy" alt={step.alt} />
    </li>)}
  </ol>;
}
