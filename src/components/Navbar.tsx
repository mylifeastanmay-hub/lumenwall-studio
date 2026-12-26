import { Download, Mail, Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { BridgeHealth } from '../types/studio';

interface NavbarProps {
  onOpenConnect: () => void;
  bridgeHealth: BridgeHealth | null;
}

const NAV_LINKS = [
  { href: '#studio', label: 'Studio' },
  { href: '#upload', label: 'Upload' },
  { href: '#wallpapers', label: 'Wallpapers' },
  { href: '#how-it-works', label: 'How it works' },
];

export function Navbar({ onOpenConnect, bridgeHealth }: NavbarProps) {
  const isConnected = Boolean(bridgeHealth?.connected);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-[47.6px] sm:pt-5">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 sm:gap-3">
        {/* Standalone small identity mark at upper left */}
        <a
          href="#hero"
          className="pointer-events-auto inline-flex h-[46px] shrink-0 items-center gap-2 rounded-[47.6px] bg-white px-3 text-black ring-1 ring-black/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.06)] transition hover:-translate-y-0.5 sm:h-[55.2px] sm:gap-2.5 sm:px-4"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2668fd] sm:h-8 sm:w-8">
            <span className="h-3 w-3 rounded-[4px] bg-[#fdcb40] sm:h-3.5 sm:w-3.5" />
          </span>
          <span
            className="text-[16px] font-black lowercase leading-none tracking-[-0.03em] text-black sm:text-[19px]"
            style={{ fontFamily: "'Nunito', Arial, sans-serif" }}
          >
            lumenwall
          </span>
        </a>

        {/* Right-aligned floating white link capsule + orange-red action pill + round button */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-2 sm:gap-2.5">
          <nav
            aria-label="Primary"
            className="hidden h-[55.2px] items-center gap-1 rounded-[47.6px] bg-white px-3 ring-1 ring-black/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.06)] md:flex"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex h-10 items-center gap-1.5 rounded-[47.6px] px-4 text-[16.5px] font-medium tracking-[-0.02em] text-black transition hover:bg-[#f3efe0]"
              >
                <span>{item.label}</span>
              </a>
            ))}
          </nav>

          {/* Independent Orange-Red Action Pill */}
          <button
            type="button"
            onClick={onOpenConnect}
            className="lw-pill lw-pill-orange h-[46px] px-3.5 text-[14px] shadow-[0_6px_18px_rgba(0,0,0,0.08)] sm:h-[55.2px] sm:px-[26.7px] sm:text-[16.5px]"
          >
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isConnected ? 'bg-[#a7eb98]' : 'bg-[#fff2b7]'
              }`}
            />
            <span className="sm:hidden">{isConnected ? 'Manage' : 'Get App'}</span>
            <span className="hidden sm:inline">{isConnected ? 'Keep / Delete' : 'Get Free App'}</span>
          </button>

          {/* Independent Round Action Button */}
          <button
            type="button"
            onClick={onOpenConnect}
            aria-label="Download or manage app"
            className="hidden h-[55px] w-[55px] shrink-0 items-center justify-center rounded-full bg-white text-[#2668fd] ring-1 ring-black/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.06)] transition hover:-translate-y-0.5 sm:inline-flex"
          >
            {isConnected ? <Mail className="h-5 w-5" /> : <Download className="h-5 w-5" />}
          </button>

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-white text-black ring-1 ring-black/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.06)] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile floating dropdown capsule */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="pointer-events-auto mx-auto mt-3 flex max-w-[1440px] flex-col gap-1 rounded-[23.8px] bg-white p-3 ring-1 ring-black/[0.08] shadow-[0_10px_28px_rgba(0,0,0,0.1)] md:hidden"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="rounded-[14px] px-4 py-3 text-[18px] font-bold tracking-[-0.02em] text-black hover:bg-[#f3efe0]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
