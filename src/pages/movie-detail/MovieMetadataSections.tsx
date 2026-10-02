import { Link } from "react-router-dom";
import type { MoviePerson } from "../../types/phimapi";
import { MovieTrailerButton } from "./MovieTrailerButton";

interface MovieMetadataSectionsProps {
  people: MoviePerson[];
  actorFallback: string[];
  trailerUrl?: string;
  actorHref?: (person: MoviePerson) => string;
}

export function MovieMetadataSections({
  people,
  actorFallback,
  trailerUrl,
  actorHref = (person) => `/dien-vien/${encodeURIComponent(person.name)}`,
}: MovieMetadataSectionsProps) {
  const actingPeople = people.filter((person) => {
    const department = String(person.department || "").trim().toLocaleLowerCase("en");
    return Boolean(person.character) || department === "acting" || department === "actors" || department === "cast";
  });
  const visiblePeople: MoviePerson[] = actingPeople.length > 0
    ? actingPeople
    : actorFallback.map((name) => ({ name }));

  return (
    <div className="space-y-4" data-testid="movie-metadata">
      {(visiblePeople.length > 0 || trailerUrl) && (
        <div className="rounded-[1.3rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] uppercase tracking-[0.22em] text-slate-500">Diễn viên nổi bật</p>
            <MovieTrailerButton trailerUrl={trailerUrl} />
          </div>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {visiblePeople.length === 0 && <span className="text-sm text-slate-400">Đang cập nhật</span>}
            {visiblePeople.slice(0, 8).map((person) => (
              <Link key={`${person.name}-${person.character || person.job || ""}`} to={actorHref(person)} aria-label={person.name} className="cp-cast-avatar-item">
                {person.profileUrl ? (
                  <img src={person.profileUrl} alt={person.name} className="cp-cast-avatar object-cover" loading="lazy" />
                ) : (
                  <span className="cp-cast-avatar" aria-hidden="true">{person.name.slice(0, 1)}</span>
                )}
                <span className="cp-cast-avatar-name">{person.name}</span>
                {(person.character || person.job || person.department) && (
                  <span className="text-[10px] text-slate-500">{person.character || person.job || person.department}</span>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
