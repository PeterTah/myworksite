import "./globals.css";
import "./folders/folder-mapping.css";
import Link from "next/link";
import type { Viewport } from "next";
import ThemeToggle from "@/components/theme-toggle";
import HeaderMenu from "@/components/header-menu";
import SearchBar from "@/components/search-bar";
import CommandPalette from "@/components/command-palette";
import MobileNav from "@/components/mobile-nav";
import PwaRegister from "@/components/pwa-register";
import PaletteButton from "@/components/palette-button";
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
    { media: "(prefers-color-scheme: dark)", color: "#111827" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [tree, meetings, srs] = await Promise.all([getCategoryTree(), getMeetingsMenu(), getSrMenu()]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint to avoid a light flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}`,
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen bg-white text-black transition-colors dark:bg-gray-900 dark:text-white">
        <TopBanner initial={readBanner()} />
        <header className="border-b border-gray-200 dark:border-gray-800">
          <div className="w-full mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3 md:gap-x-6">
            <div className="flex items-center gap-1 shrink-0">
              <MobileNav tree={tree} sections={getSections()} meetings={meetings} srs={srs} />
              <h1 className="text-lg md:text-xl font-bold">
                <Link href="/" className="hover:text-blue-600">{APP_NAME}</Link>
              </h1>
            </div>
            {/* Search sits beside the title; on narrow screens it drops to its own full-width row */}
            <div className="order-last w-full lg:order-none lg:w-auto lg:flex-1 lg:max-w-2xl">
              <SearchBar />
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <PaletteButton />
              <Link
                href="/notes/new"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                title="New note (Alt+N)"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" viewBox="0 0 24 24">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span className="hidden sm:inline">Create New Note</span>
                <span className="sm:hidden">New</span>
              </Link>
              <ThemeToggle />
              <HeaderMenu />
            </div>
          </div>
        </header>
        <main className="w-full mx-auto p-4">
          {children}
        </main>
        <CommandPalette />
        <PwaRegister />
      </body>
    </html>
  );
}
