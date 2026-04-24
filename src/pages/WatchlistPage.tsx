import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode } from "../services/api";
import { cloudCreateWatchlist, cloudDeleteWatchlist, getLocalWatchlistsState, removeMovieFromWatchlist, syncWatchlistsWithCloud } from "../services/watchlists";
import type { Watchlist, WatchlistItem } from "../types/movie";

type WatchlistMap = Record<string, WatchlistItem[]>;

export function WatchlistPage() {
    useEpisodeTrackerSnapshot();
    const { user } = useAuth();
    const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
    const [itemsByList, setItemsByList] = useState<WatchlistMap>({});
    const [newName, setNewName] = useState("");
    const [newDescription, setNewDescription] = useState("");
    const [loading, setLoading] = useState(false);

    const reload = async () => {
        setLoading(true);
        await syncWatchlistsWithCloud();
        const state = getLocalWatchlistsState();
        const grouped = state.items.reduce<WatchlistMap>((acc, item) => {
            if (!acc[item.watchlist_id]) acc[item.watchlist_id] = [];
            acc[item.watchlist_id].push(item);
            return acc;
        }, {});
        setWatchlists(state.watchlists);
        setItemsByList(grouped);
        setLoading(false);
    };

    useEffect(() => {
        reload();
    }, []);

    const totalItems = useMemo(
        () => Object.values(itemsByList).reduce((total, list) => total + list.length, 0),
        [itemsByList]
    );

    const onCreateWatchlist = async () => {
        if (!newName.trim()) return;
        await cloudCreateWatchlist(newName, newDescription);
        setNewName("");
        setNewDescription("");
        await reload();
    };

    const onDeleteWatchlist = async (watchlist: Watchlist) => {
        if (watchlist.name === "Yêu thích") return;
        await cloudDeleteWatchlist(watchlist.id);
        await reload();
    };

    const onRemoveItem = async (watchlistId: string, movieSlug: string) => {
        await removeMovieFromWatchlist(watchlistId, movieSlug);
        await reload();
    };

    if (!user) {
        return (
            <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
                <div className="cp-panel cp-reveal p-6 text-center">
                    <p className="text-sm text-slate-300">Bạn cần đăng nhập để dùng danh sách xem đồng bộ cloud.</p>
                    <Link to="/auth" className="cp-btn cp-btn-primary mt-4 inline-flex">Đăng nhập</Link>
                </div>
            </section>
        );
    }

    return (
        <section className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-8">
            <div className={`cp-reveal p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="cp-title-page">Danh sách xem</h1>
                        <p className="cp-subtitle mt-1">Quản lý bộ sưu tập phim của bạn và đồng bộ trên nhiều thiết bị.</p>
                    </div>
                    <span className="cp-chip">{watchlists.length} danh sách · {totalItems} phim</span>
                </div>
            </div>

            <div className="cp-panel cp-reveal grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto]" style={{ animationDelay: "60ms" }}>
                <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Tên danh sách mới"
                    className="cp-input"
                />
                <input
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Mô tả (tùy chọn)"
                    className="cp-input"
                />
                <button type="button" onClick={onCreateWatchlist} className="cp-btn cp-btn-primary">
                    Tạo danh sách
                </button>
            </div>

            {loading && (
                <div className="cp-panel cp-reveal p-4 text-sm text-slate-300" style={{ animationDelay: "90ms" }}>Đang tải danh sách...</div>
            )}

            {!loading && watchlists.length === 0 && (
                <div className="cp-panel cp-reveal p-4 text-sm text-slate-300" style={{ animationDelay: "100ms" }}>Chưa có danh sách nào.</div>
            )}

            <div className="space-y-4">
                {watchlists.map((watchlist, watchlistIndex) => {
                    const items = itemsByList[watchlist.id] || [];
                    return (
                        <article key={watchlist.id} className="cp-panel cp-reveal p-4" style={{ animationDelay: `${120 + watchlistIndex * 55}ms` }}>
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="cp-title-section !text-lg">{watchlist.name}</h2>
                                    {watchlist.description && <p className="cp-subtitle mt-1 !text-xs">{watchlist.description}</p>}
                                </div>
                                {watchlist.name !== "Yêu thích" && (
                                    <button
                                        type="button"
                                        onClick={() => onDeleteWatchlist(watchlist)}
                                        className="cp-btn cp-btn-ghost text-xs"
                                    >
                                        Xóa danh sách
                                    </button>
                                )}
                            </div>

                            {items.length === 0 ? (
                                <p className="text-sm text-slate-400">Danh sách này chưa có phim.</p>
                            ) : (
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {items.map((item, itemIndex) => (
                                        <div key={item.id} className={`cp-reveal rounded-xl p-3 ${UI_CLASSNAMES.card}`} style={{ animationDelay: `${160 + itemIndex * 35}ms` }}>
                                            {(() => {
                                                const tracker = getEpisodeTrackerEntry(item.movie_slug);
                                                return (
                                                    <>
                                            <p className="line-clamp-2 text-sm font-medium text-white">{decodeUnicode(item.movie_name)}</p>
                                            {item.origin_name && <p className="mt-1 text-xs text-slate-400">{decodeUnicode(item.origin_name)}</p>}
                                            {tracker?.hasNewEpisode && tracker.lastKnownEpisode && (
                                                <p className="mt-2 text-xs text-amber-300">
                                                    Có tập mới: {decodeUnicode(tracker.lastKnownEpisode)}
                                                </p>
                                            )}
                                            <div className="mt-3 flex items-center justify-between gap-2">
                                                <Link to={`/phim/${item.movie_slug}`} className="cp-btn cp-btn-primary text-xs">Xem chi tiết</Link>
                                                <button
                                                    type="button"
                                                    onClick={() => onRemoveItem(watchlist.id, item.movie_slug)}
                                                    className="cp-btn cp-btn-ghost text-xs"
                                                >
                                                    Bỏ khỏi danh sách
                                                </button>
                                            </div>
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </article>
                    );
                })}
            </div>
        </section>
    );
}
