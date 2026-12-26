import Image from 'next/image';

export default function SenderLogo({ src }: { src: string }) {
  return <Image className="sender-logo" src={src} alt="Logo pengirim" width={112} height={56} unoptimized />;
}
