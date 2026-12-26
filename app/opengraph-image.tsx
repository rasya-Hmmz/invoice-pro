import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function ShareImage() {
  return new ImageResponse(<div style={{display:'flex',flexDirection:'column',justifyContent:'center',width:'100%',height:'100%',background:'#191919',color:'#fff',padding:'76px 88px'}}>
    <div style={{display:'flex',alignItems:'center',gap:18,fontSize:32,fontWeight:700}}>
      <svg width="44" height="44" viewBox="0 0 20 20" fill="none" stroke="white" strokeWidth="1.5"><path d="M5 2.75h6.5L15 6.25v11H5zM11.5 2.75v3.5H15M7.5 9.75h5m-5 3.1h5" /></svg>Invoice Pro
    </div>
    <div style={{fontSize:78,fontWeight:700,letterSpacing:-4,marginTop:36}}>Invoice rapi.</div>
    <div style={{fontSize:78,fontWeight:700,letterSpacing:-4,lineHeight:1.05}}>Tagihan lebih jelas.</div>
    <div style={{fontSize:30,color:'#d6d6d6',marginTop:30}}>Buat invoice, simpan PDF, dan pantau pembayaran.</div>
  </div>, size);
}
