interface SectionTitleProps {
  title: string;
  subtitle?: string;
}

export function SectionTitle({ title, subtitle }: SectionTitleProps) {
  return (
    <div className="mb-4 sm:mb-5">
      <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">{title}</h2>
      {subtitle && <p className="mt-1.5 text-sm text-slate-300">{subtitle}</p>}
    </div>
  );
}
