---
name: ui-ux-pro-max
description: 'Use when designing, refactoring, reviewing, or polishing CyPhim UI/UX in React, Tailwind, and CSS. Covers design-system-first implementation, layout consistency, anti-hardcode rules, responsive behavior, and Tauri-safe frontend decisions.'
argument-hint: 'Describe the screen, component, or UX problem to design or refactor'
user-invocable: true
disable-model-invocation: false
---

# UI UX Pro Max For CyPhim

## When To Use
- Build or refactor pages, cards, panels, dialogs, menus, or navigation.
- Clean up inconsistent styling between screens.
- Replace hardcoded colors, spacing, surfaces, or repeated UI data.
- Improve visual hierarchy, responsiveness, and interaction clarity.
- Review whether a UI change fits CyPhim's desktop and Android Tauri targets.

## Required Project Context
Read these first when they are relevant to the task:
- `.github/copilot-instructions.md`
- `src/lib/ui-config.ts`
- `src/index.css`
- The target page or component being edited

## Workflow
1. Identify the screen goal, data source, and interaction constraints.
2. Reuse existing semantic classes and shared UI config before adding new styling.
3. If the current design system is missing a needed pattern, extend the system centrally in `src/index.css` or `src/lib/ui-config.ts` first.
4. Keep visible UI text in Vietnamese and keep the implementation compatible with Tauri desktop and Tauri Android.
5. Avoid duplicated visual logic across pages. If a pattern will appear in more than one place, move it to shared config, shared classes, or a reusable component.
6. Validate the result with the relevant checks, normally TypeScript, lint, and responsive sanity checks.

## Non-Negotiable Rules
- Do not introduce arbitrary hardcoded Tailwind values directly in page or component markup when a shared token, semantic class, or config entry should exist first.
- Prefer semantic classes such as shared surface, card, chip, button, and shell classes over repeating long utility chains.
- Put repeated UI arrays and metadata such as quick links, tabs, chips, menu items, and section presets into shared config instead of scattering them across components.
- Do not hardcode environment values, API origins, or cross-page route constants in UI files.
- Do not create web-only UI assumptions; the result must still work in the Tauri app shell.

## Review Checklist
Use this checklist before finishing:
- Are colors, spacing, radius, shadow, and surface treatments coming from shared tokens or semantic classes?
- Is repeated UI data centralized?
- Is the layout still good on compact widths?
- Is the distinction between discovery sections clear when two sections show different intent?
- Is all user-facing text Vietnamese?

## References
- [Anti-hardcode checklist](./references/anti-hardcode-checklist.md)
