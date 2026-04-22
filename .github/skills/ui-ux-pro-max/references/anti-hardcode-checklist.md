# Anti-Hardcode Checklist

Use this checklist when creating or reviewing frontend code in CyPhim.

## Prefer Centralization
- Shared visual values belong in `src/index.css` semantic classes or CSS variables.
- Shared UI constants belong in `src/lib/ui-config.ts`.
- Shared behavior belongs in reusable hooks, services, or components.

## Avoid In Markup
Avoid adding these directly in page or component markup unless there is a real one-off runtime need:
- `bg-[#...]`, `text-[#...]`, `border-[#...]`
- `rounded-[...]`, `shadow-[...]`
- custom spacing values that should become a shared pattern
- duplicated arrays for tabs, chips, links, menu items, or badges

## Safe Exceptions
These can remain local when centralization would add noise:
- Truly one-off layout fixes local to a single component
- Runtime-calculated inline styles that cannot be expressed cleanly with classes
- Third-party integration constraints

## Preferred Escalation Path
1. Reuse existing class or config.
2. Extend `src/lib/ui-config.ts` for repeated UI metadata.
3. Extend `src/index.css` with a semantic class or variable.
4. Only then use a local one-off value if the pattern is not reusable.
