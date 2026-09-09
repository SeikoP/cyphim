export interface CatalogQuickPreset {
  id: string;
  tone: string;
  eyebrow: string;
  stateLabel?: string;
  title: string;
  description: string;
  actionLabel: string;
  summary: string[];
  href: string;
  active: boolean;
  artworkUrl?: string;
}

interface CatalogQuickPresetsProps {
  items: CatalogQuickPreset[];
  compact?: boolean;
  onSelect: (href: string) => void;
}

export function CatalogQuickPresets({ items, compact = false, onSelect }: CatalogQuickPresetsProps) {
  return (
    <div
      role="region"
      aria-label="Preset khám phá"
      className={`cp-catalog-quick-grid ${compact ? "cp-catalog-quick-grid--android" : ""}`}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.href)}
          className={`cp-catalog-quick-card cp-catalog-quick-card--${item.tone} text-left ${item.active ? "cp-catalog-quick-card--active" : ""}`}
        >
          {item.artworkUrl && <img className="cp-catalog-quick-card__artwork" src={item.artworkUrl} alt="" loading="lazy" />}
          <div className="cp-catalog-quick-card__content">
          <div className="cp-catalog-quick-card__topline">
            <span className="cp-catalog-quick-card__eyebrow">{item.eyebrow}</span>
            <span className={`cp-catalog-quick-card__state ${item.active ? "cp-catalog-quick-card__state--active" : ""}`}>
              {item.active ? "Đang mở" : item.stateLabel || "Preset"}
            </span>
          </div>
          <h3>{item.title}</h3>
          {!compact && <p>{item.description}</p>}
          <div className="cp-catalog-quick-card__chips">
            {item.summary.map((chip, index) => <span key={`${item.id}:${index}`} className="cp-catalog-quick-card__chip">{chip}</span>)}
          </div>
          {!compact && <div className="cp-catalog-quick-card__footer">
            <span className="cp-catalog-quick-card__cta">{item.actionLabel}</span>
            <span className="cp-catalog-quick-card__arrow" aria-hidden="true">→</span>
          </div>}
          </div>
        </button>
      ))}
    </div>
  );
}
