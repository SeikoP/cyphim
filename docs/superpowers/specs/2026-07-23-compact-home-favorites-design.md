# Compact Home Favorites Design

## Goal

Reduce the vertical space used by the desktop/web home-page favorites section while keeping every poster clear, correctly proportioned, and easy to open.

## Scope

- Change only the desktop/web favorites section on `HomePage`.
- Preserve the existing favorite data, preview limits, movie-detail links, and remove-favorite behavior.
- Keep the Android compact layout unchanged.
- Do not change cloud sync, personalization settings, or watchlist policy.

## Layout

- Replace the featured favorite hero and secondary card grid with one horizontal poster rail.
- Render every preview item as an equal card in the existing order.
- Keep poster media at a `2:3` aspect ratio with `object-fit: cover`.
- Use a stable card width so posters stay legible instead of shrinking to fit.
- Keep the rail to one row. When the available width is insufficient, scroll only inside the rail.
- Keep the section header compact and retain the link to the full watchlist.
- Target a total populated-section height of roughly `300-350px` at common desktop widths.

## Card Content and Actions

- Put the movie title and compact metadata below the poster so text does not obscure the artwork.
- Limit the title to two lines and metadata to one concise line.
- Make the poster/title surface open the movie detail page.
- Keep a visible remove action outside the poster image.
- Preserve accessible labels and a minimum `44x44px` interactive target.
- Retain lazy image loading and meaningful poster alt text.

## Responsive Behavior

- Use the same one-row rail from narrow web windows through wide desktop layouts.
- Do not allow the section to create a second poster row.
- Do not create page-level horizontal overflow.
- Use scroll snapping for controlled navigation through overflowed cards.
- Keep keyboard focus visible and allow keyboard users to reach every card and remove action.

## Empty State

- Preserve the current empty-state message and catalog call to action.
- Keep the empty-state layout unchanged.

## Implementation Boundaries

- Extract the desktop favorites presentation from the oversized `HomePage` function into a focused UI component because the existing file is already above the repository's file-size limit.
- Keep favorite mutation and navigation policy in `HomePage`; pass data and callbacks to the extracted UI component.
- Add focused behavior tests for the rail, links, poster attributes, and remove action.
- Reuse existing design tokens and visual language from `src/index.css`.

## Verification

- Run the focused favorites component test first.
- Run `pnpm run typecheck`.
- Run `pnpm test`.
- Run `pnpm run lint`.
- Verify the desktop page at representative narrow and wide viewport widths.
- Confirm the Android compact home layout is unaffected.

## Success Criteria

- The populated desktop favorites section is a single compact poster row.
- Posters remain clear, uncropped beyond normal `2:3` cover behavior, and free of large text overlays.
- Existing detail navigation, remove-favorite behavior, preview limits, and empty state still work.
- No page-level horizontal overflow or Android layout regression is introduced.
