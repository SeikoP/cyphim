interface LoadingSkeletonProps {
  rows?: number;
  className?: string;
}

export function LoadingSkeleton({ rows = 3, className = "" }: LoadingSkeletonProps) {
  return (
    <div className={`cp-panel p-4 ${className}`} aria-hidden="true">
      <div className="h-4 w-1/3 rounded bg-white/10" />
      <div className="mt-3 space-y-2">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={`skeleton-row-${index}`}
            className="h-3 rounded bg-[linear-gradient(90deg,rgba(148,163,184,0.12),rgba(148,163,184,0.32),rgba(148,163,184,0.12))] bg-[length:200%_100%] animate-shimmer"
          />
        ))}
      </div>
    </div>
  );
}
