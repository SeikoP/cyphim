---
description: "Use when editing CyPhim React, Tailwind, and CSS UI files. Prevent hardcoded colors, spacing, radii, shadows, surface styles, and duplicated UI config by enforcing design-system-first changes."
name: "CyPhim Frontend No Hardcode"
applyTo:
  - "src/components/**/*.tsx"
  - "src/pages/**/*.tsx"
  - "src/index.css"
  - "src/lib/ui-config.ts"
---

# CyPhim Frontend No Hardcode

## Core Rules
- Reuse shared semantic classes from `src/index.css` and shared constants from `src/lib/ui-config.ts` before introducing new styles.
- If a new visual pattern is reusable, define it centrally first instead of hardcoding it inside a page or component.
- Keep repeated UI metadata such as links, tabs, chips, filters, empty states, and menu items in shared config rather than embedding them in multiple components.
- Keep all user-facing UI text in Vietnamese.

## Avoid By Default
- Arbitrary Tailwind color utilities such as `bg-[#...]`, `text-[#...]`, `border-[#...]`
- Arbitrary radius, shadow, or spacing values when they represent a reusable pattern
- Inline style objects for static presentation
- Repeating the same long utility chain across multiple files

## Preferred Order
1. Reuse an existing semantic class.
2. Reuse an existing shared config entry.
3. Extend `src/index.css` or `src/lib/ui-config.ts`.
4. Use a one-off local value only if centralization would be artificial.

## Project Constraints
- The UI must remain compatible with Tauri desktop and Tauri Android.
- Do not introduce browser-only assumptions or SSR-oriented patterns.
- Keep responsive behavior intact for compact and desktop widths.
