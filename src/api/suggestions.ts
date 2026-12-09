import { api } from "./client";

/** One catalogue product that fits the outlet (ProductFit on the server). */
export interface ProductSuggestion {
  product_id: number;
  /** The saved showing it belongs to; null for one under "Show more". */
  suggestion_id: number | null;
  name: string;
  category: string | null;
  description: string | null;
  /** How well it fits, 0 to 1. */
  score: number;
  level: "strong" | "possible";
  /** "Strong fit" or "Possible fit". */
  level_label: string;
  /** Why it fits, strongest first. */
  reasons: string[];
  /** How the outlet could use it: drinks it makes, and other uses. */
  uses: { drinks: string[]; other: string[] };
  /** One line the rep could say, built from the facts. */
  talking_point: string;
  unit: string | null;
  unit_price: number;
}

export type SuggestionStatus =
  | "interested"
  | "not_interested"
  | "not_applicable"
  | "already_using"
  | "follow_up";

/** Each product's newest answer, reason and note, by product id. */
export interface SuggestionAnswers {
  product_feedback: Record<string, SuggestionStatus>;
  product_reasons: Record<string, string>;
  product_notes: Record<string, string>;
}

/** Claude's reading of an outlet's opportunities, written on the server in the background. Possibilities, not facts. */
export interface OutletOpportunity {
  summary: string | null;
  characteristics: string[];
  opportunities: string[];
  needs: string[];
  written_at: string | null;
  /** "9 Dec 2026" */
  date_label: string | null;
}

/** An outlet's product suggestions as they stand now. */
export interface ProductSuggestions {
  /** The first list, saved as shown. */
  suggestions: ProductSuggestion[];
  /** The rest that fit, under "Show more". */
  more: ProductSuggestion[];
  /** The settings version they were worked out with. */
  version: number;
  /** Claude's reading of the outlet; null before there is one (or from an older server). */
  opportunity?: OutletOpportunity | null;
  /** What they were worked out from: "their outlet type", "their main customers"… */
  based_on: string[];
  /** What would make them closer, most useful first. */
  missing: string[];
  answers: SuggestionAnswers;
  /** The answers a rep can give: key => label. */
  statuses: Record<SuggestionStatus, string>;
  /** Why the customer wasn't interested: key => label. */
  reasons: Record<string, string>;
}

export const suggestionKeys = {
  list: (leadId: number) => ["suggestions", leadId] as const,
};

/** The outlet's product suggestions; the first list is saved as shown to the rep. */
export async function fetchProductSuggestions(
  leadId: number,
): Promise<ProductSuggestions> {
  const body = await api.get<{ data: { suggestions: ProductSuggestions } }>(
    "leads/product-suggestions",
    { lead_id: leadId },
  );
  return body.data.suggestions;
}

/**
 * Records what happened with a suggestion; "cleared" takes the answer back.
 * A reason only goes with "not_interested"; a note can go with any answer.
 */
export async function answerSuggestion(input: {
  leadId: number;
  productId: number;
  status: SuggestionStatus | "cleared";
  reason?: string | null;
  note?: string | null;
}): Promise<SuggestionAnswers> {
  const body = await api.post<{ data: SuggestionAnswers }>(
    "leads/recommendations/feedback",
    {
      lead_id: input.leadId,
      product_id: input.productId,
      status: input.status,
      reason: input.reason ?? null,
      note: input.note ?? null,
    },
  );
  return body.data;
}
