'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navItems = [
  {
    name: 'Dashboard',
    href: '/',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15a2.25 2.25 0 012.25-2.25h2.25A2.25 2.25 0 0110.5 15v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V15zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25A2.25 2.25 0 0113.5 8.25V6zM13.5 15a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 15v2.25A2.25 2.25 0 0118 19.5h-2.25A2.25 2.25 0 0113.5 17.25V15z" />
      </svg>
    ),
  },
  {
    name: 'Invoice',
    href: '/invoices/new',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m6.75 6.75H8.25M12 21a9 9 0 110-18 9 9 0 010 18z" />
      </svg>
    ),
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href);

  return (
    <aside className="w-68 bg-white border-r border-[#E5E7EB] h-screen shrink-0 flex flex-col z-20">
      {/* Logo */}
      <div className="px-5 py-6">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold shadow-lg shadow-indigo-600/20 group-hover:shadow-indigo-600/40 transition-all">
            C
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">Invoice</span>
        </Link>
      </div>

      {/* Search */}
      <div className="px-4 mb-2">
        <div className="relative">
          <input type="text" placeholder="Search..." className="pl-9 pr-10 py-2 w-full bg-[#F1F3F5] border border-transparent rounded-lg text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:bg-white transition-all" />
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
          </svg>
          <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] leading-none text-slate-400 border border-slate-200 rounded">⌘K</kbd>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 mt-2 space-y-1">
        {navItems.map((item) => (
          <Link
            key={item.name}
            href={item.href}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
              isActive(item.href)
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className={`transition-colors ${isActive(item.href) ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'}`}>
              {item.icon}
            </span>
            {item.name}
          </Link>
        ))}
      </nav>

      {/* Bottom User */}
      <div className="px-4 pb-6 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer">
          <img className="w-8 h-8 rounded-full object-cover ring-2 ring-white shadow-sm" src="https://ui-avatars.com/api/?name=S+Bahtera&background=random&rounded=true&size=80" alt="Avatar" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">Soke Bahtera Abr</p>
            <p className="text-xs text-slate-500 truncate">soke@mail.com</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
