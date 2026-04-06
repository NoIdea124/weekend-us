'use client';

import { useRouter } from 'next/navigation';

interface PageHeaderProps {
  title: string;
  showBack?: boolean;
  right?: React.ReactNode;
}

export default function PageHeader({ title, showBack = false, right }: PageHeaderProps) {
  const router = useRouter();

  return (
    <header className="sticky top-0 z-40 bg-[#FFFDFB]/85 backdrop-blur-md border-b border-[rgba(255,138,107,0.06)]">
      <div className="flex items-center justify-between h-12 px-4">
        <div className="w-10">
          {showBack && (
            <button onClick={() => router.back()} className="p-1 -ml-1 text-[#6B6560]">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </button>
          )}
        </div>
        <h1 className="text-base font-semibold text-[#2D2A26]">{title}</h1>
        <div className="w-10 flex justify-end">{right}</div>
      </div>
    </header>
  );
}
