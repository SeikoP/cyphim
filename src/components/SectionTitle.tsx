interface SectionTitleProps {
  title: string;
  subtitle?: string;
}

export function SectionTitle({ title, subtitle }: SectionTitleProps) {
  return (
    <div className="mb-4 sm:mb-5">
      <h2 className="cp-title-section">{title}</h2>
      {subtitle && <p className="cp-subtitle mt-1.5">{subtitle}</p>}
    </div>
  );
}
