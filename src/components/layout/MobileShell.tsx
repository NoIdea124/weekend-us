'use client';

import { usePathname } from 'next/navigation';
import BottomNav from './BottomNav';

const HIDE_NAV_PATHS = ['/login', '/onboarding'];

export default function MobileShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideNav = HIDE_NAV_PATHS.some((p) => pathname.startsWith(p));

  return (
    <div className="mx-auto w-full max-w-[430px] min-h-screen bg-[#FFF8F5] relative flex flex-col">
      <main className={`flex-1 ${hideNav ? '' : 'pb-20'}`}>
        {children}
      </main>
      {!hideNav && <BottomNav />}
    </div>
  );
}
