import TOC from "@/components/toc";
import KBSidebar from "@/components/kb-sidebar";
import SidebarFrame from "@/components/sidebar-frame";
import { getCategoryTree, getSections } from "@/lib/categories";
import { getMeetingsMenu } from "@/lib/meetings";
import { getSrMenu } from "@/lib/srs";

// Sidebar + content layout shared by every page
export default async function KBShell({
  children,
  showToc = true,
  activeNote,
  workspace = false,
}: {
  children: React.ReactNode;
  showToc?: boolean;
  /** Slug of the note expanded on this page, for sidebar highlighting */
  activeNote?: string;
  /** Full-width tools (Local Folders, Graph): tighter padding, sidebar starts as a slim rail */
  workspace?: boolean;
}) {
  const [tree, meetings, srs] = await Promise.all([getCategoryTree(), getMeetingsMenu(), getSrMenu()]);

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-950">

      {/* LEFT SIDEBAR (collapsible to a rail) */}
      <SidebarFrame workspace={workspace}>
        <KBSidebar tree={tree} sections={getSections()} activeNote={activeNote} meetings={meetings} srs={srs} />
      </SidebarFrame>

      {/* MAIN CONTENT + RIGHT TOC */}
      <main className={`flex-1 min-w-0 flex gap-10 ${workspace ? "px-3 py-3" : "px-4 py-6 md:px-8 lg:px-10"}`}>

        {/* ARTICLE CONTENT */}
        <div className="flex-1 min-w-0">
          {children}
        </div>

        {/* RIGHT SIDEBAR (TOC) */}
        {showToc && (
          <aside className="w-56 shrink-0 hidden lg:block">
            <TOC />
          </aside>
        )}

      </main>
    </div>
  );
}
