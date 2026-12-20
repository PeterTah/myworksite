import "./globals.css";
import "./folders/folder-mapping.css";
import { fontVariables } from "./fonts";
import Link from "next/link";
import type { Viewport } from "next";
import ThemeToggle from "@/components/theme-toggle";
import HeaderMenu from "@/components/header-menu";
import SearchBar from "@/components/search-bar";
import CommandPalette from "@/components/command-palette";
import MobileNav from "@/components/mobile-nav";
import PwaRegister from "@/components/pwa-register";
import PaletteButton from "@/components/palette-button";
import NewNoteButton from "@/components/new-note-button";
import TopBanner from "@/components/top-banner";
import { readBanner } from "@/lib/banner";
import { getCategoryTree, getSections } from "@/lib/categories";
import { getMeetingsMenu } from "@/lib/meetings";
import { getSrMenu } from "@/lib/srs";
import { APP_NAME, APP_SHORT_NAME } from "@/lib/app-name";

// Every page shows live data from the notes folder (sidebar, tags, counts), so nothing is prerendered at build time
export const dynamic = 'force-dynamic';

export const metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Technical logbook: case notes, runbooks and knowledge",
  appleWebApp: { capable: true, title: APP_SHORT_NAME, statusBarStyle: "default" as const },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [tree, meetings, srs] = await Promise.all([getCategoryTree(), getMeetingsMenu(), getSrMenu()]);

  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint to avoid a light flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}`,
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen transition-colors">
        <TopBanner initial={readBanner()} />
        <header className="site-header border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:sticky lg:z-30">
          <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 lg:grid lg:h-[59px] lg:grid-cols-[1fr_minmax(0,512px)_1fr] lg:py-0">
            <div className="flex items-center gap-1 shrink-0">
              <MobileNav tree={tree} sections={getSections()} meetings={meetings} srs={srs} />
              <h1 className="text-base font-bold">
                <Link href="/" className="flex items-center gap-2 hover:text-blue-600">
                  <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-blue-600 text-white shadow-sm">
                    <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
                      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20M10 2v8l3-3 3 3V2" />
                    </svg>
                  </span>
                  <span className="sr-only sm:not-sr-only">{APP_NAME}</span>
                </Link>
              </h1>
            </div>
            {/* Search sits beside the title; on narrow screens it drops to its own full-width row */}
            <div className="order-last w-full lg:order-none">
              <SearchBar />
            </div>
            <div className="ml-auto flex items-center gap-2.5">
              <span className="lg:hidden"><PaletteButton /></span>
              <NewNoteButton />
              <ThemeToggle />
              <HeaderMenu />
            </div>
          </div>
        </header>
        <main className="w-full">
          {children}
        </main>
        <CommandPalette />
        <PwaRegister />
      </body>
    </html>
  );
}
