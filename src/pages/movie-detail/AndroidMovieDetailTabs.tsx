import type { ReactNode } from "react";

export type DetailTab = "episodes" | "cast" | "similar";

interface AndroidMovieDetailTabsProps {
  activeTab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
  episodes: ReactNode;
  cast: ReactNode;
  similar: ReactNode;
}

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: "episodes", label: "Tập phim" },
  { id: "cast", label: "Diễn viên" },
  { id: "similar", label: "Tương tự" },
];

export function AndroidMovieDetailTabs({ activeTab, onTabChange, episodes, cast, similar }: AndroidMovieDetailTabsProps) {
  const content = activeTab === "episodes" ? episodes : activeTab === "cast" ? cast : similar;

  return <div className="cp-detail-tabs">
    <div role="tablist" aria-label="Nội dung phim" className="cp-detail-tabs__list">
      {TABS.map((tab) => <button
        key={tab.id}
        type="button"
        role="tab"
        aria-selected={activeTab === tab.id}
        className={`flex-1 justify-center text-center${activeTab === tab.id ? " is-active" : ""}`}
        style={{ flex: "1 1 0", textAlign: "center" }}
        onClick={() => onTabChange(tab.id)}
      >{tab.label}</button>)}
    </div>
    <div role="tabpanel" className="pt-4">{content}</div>
  </div>;
}
