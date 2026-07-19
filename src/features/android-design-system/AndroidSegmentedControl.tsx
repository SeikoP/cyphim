import { AndroidChip } from "./AndroidChoice";

export interface AndroidSegmentOption<T extends string> {
  value: T;
  label: string;
}

interface AndroidSegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: AndroidSegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

export function AndroidSegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: AndroidSegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={["cp-android-segmented cp-android-horizontal-controls", className].filter(Boolean).join(" ")}
    >
      {options.map((option) => (
        <AndroidChip
          key={option.value}
          pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="cp-android-segmented__item"
        >
          {option.label}
        </AndroidChip>
      ))}
    </div>
  );
}
