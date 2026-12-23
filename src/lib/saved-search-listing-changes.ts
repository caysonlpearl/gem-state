import { matchesShoppingSearch, type ShoppingCard } from "./shopping-contract.ts";

export type SavedSearchListingChange = {
  id: string;
  listing_id: string;
  observed_at: string;
  previous_card: ShoppingCard | null;
  current_card: ShoppingCard;
  new_listing: boolean;
};

export type ChangeSavedSearch = {
  id: string;
  user_id: string;
  name: string;
  search: Record<string, unknown>;
  paused: boolean;
  created_at: string;
  updated_at: string;
};

const week = 7 * 86_400_000;

export function matchSavedSearchChanges(
  userId: string,
  searches: ChangeSavedSearch[],
  changes: SavedSearchListingChange[],
  { suppressedAt, readyAt, now }: { suppressedAt?: string; readyAt: string; now: number },
) {
  const active = searches.filter(
    (search) =>
      search.user_id === userId &&
      !search.paused &&
      (!suppressedAt || Date.parse(search.created_at) > Date.parse(suppressedAt)),
  );
  const floor = Math.max(Date.parse(readyAt), now - week);
  return changes.flatMap((change) => {
    const observed = Date.parse(change.observed_at);
    if (!(observed > floor && observed <= now + 30_000)) return [];
    const matching = active.filter(
      (saved) =>
        observed > Math.max(Date.parse(saved.created_at), Date.parse(saved.updated_at)) &&
        matchesShoppingSearch(change.current_card, saved.search),
    );
    const triggered = matching.filter(
      (saved) =>
        !change.previous_card || !matchesShoppingSearch(change.previous_card, saved.search),
    );
    if (!triggered.length) return [];
    return [
      {
        user_id: userId,
        listing_id: change.listing_id,
        event_key: change.new_listing ? "match" : `match:change:${change.id}`,
        kind: "match",
        requested: true,
        payload: {
          search_ids: matching.map((saved) => saved.id),
          trigger_search_ids: triggered.map((saved) => saved.id),
          observed_ms: observed,
          campaign: "search_match",
          listing_changed: !change.new_listing,
          expires_at: new Date(observed + week).toISOString(),
        },
      },
    ];
  });
}
