import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { errorMessage } from "../../api/client";
import {
  answerSuggestion,
  fetchProductSuggestions,
  suggestionKeys,
  type OutletOpportunity,
  type ProductSuggestion,
  type ProductSuggestions,
  type SuggestionStatus,
} from "../../api/suggestions";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { askChoice } from "../../components/ChoiceSheet";
import { EmptyState, LoadError } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { DetailsSkeleton } from "../../components/LoadingSkeletons";
import { DetailScreen } from "../../components/Screen";
import { Sheet, type SheetHandle } from "../../components/Sheet";
import { Tag } from "../../components/Chips";
import { Text } from "../../components/Text";
import { TextField } from "../../components/TextField";
import { formatMoney, plural } from "../../lib/format";
import { haptic } from "../../lib/haptics";
import { failedToLoad } from "../../lib/query";
import type { RootScreenProps } from "../../navigation/types";
import { useColors } from "../../theme/ThemeProvider";
import { radius, space } from "../../theme/tokens";

/** Reasons shown before "more reasons"; the strongest come first. */
const REASONS_SHOWN = 3;

/** The five answers, two a row; the full wording is each button's spoken name. */
const ANSWERS: { status: SuggestionStatus; label: string }[] = [
  { status: "interested", label: "Interested" },
  { status: "not_interested", label: "Not interested" },
  { status: "not_applicable", label: "Not applicable" },
  { status: "already_using", label: "Already using" },
  { status: "follow_up", label: "Follow up" },
];

/** The card's padding, and the answer buttons' gap and side padding. */
const CARD_PADDING = 18;
const ANSWER_GAP = 8;
const ANSWER_PADDING = 10;
/** "Not interested", the longest answer, in the medium button's 15 pt semibold (about 104 pt). */
const LONGEST_ANSWER = 106;

/**
 * The catalogue products that fit this outlet best, from its profile and
 * needs, what it already orders and the places around it.
 * Worked out by Ronda's rules, not by AI. The rep marks what happened with
 * each, adds a note, or orders it.
 */
export function ProductSuggestionsScreen({
  route,
  navigation,
}: RootScreenProps<"ProductSuggestions">) {
  const { id, name } = route.params;
  const { abilities } = useAuth();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: suggestionKeys.list(id),
    queryFn: () => fetchProductSuggestions(id),
  });
  const data = list.data;
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [noting, setNoting] = useState<ProductSuggestion | null>(null);
  const [note, setNote] = useState("");
  const noteSheet = useRef<SheetHandle>(null);

  const answer = useMutation({
    mutationFn: answerSuggestion,
    onMutate: (input) => {
      setSaving(input.productId);
      setError(null);
    },
    onSuccess: (answers) => {
      haptic.light();
      queryClient.setQueryData<ProductSuggestions>(
        suggestionKeys.list(id),
        (old) => (old ? { ...old, answers } : old),
      );
    },
    onError: (e) => setError(errorMessage(e)),
    onSettled: () => setSaving(null),
  });

  const pick = (item: ProductSuggestion, status: SuggestionStatus) => {
    if (!data) return;
    const current = data.answers.product_feedback[item.product_id];
    const keptNote = data.answers.product_notes[item.product_id] ?? null;
    const send = (next: SuggestionStatus | "cleared", reason?: string) =>
      answer.mutate({
        leadId: id,
        productId: item.product_id,
        status: next,
        reason,
        note: next === "cleared" ? null : keptNote,
      });

    // Tapping the answer already given takes it back.
    if (current === status) return send("cleared");
    if (status !== "not_interested") return send(status);

    askChoice({
      title: `Why weren't they interested in ${item.name}?`,
      choices: Object.entries(data.reasons).map(([key, label]) => ({
        label,
        run: () => send("not_interested", key),
      })),
    });
  };

  const openNote = (item: ProductSuggestion) => {
    setNoting(item);
    setNote(data?.answers.product_notes[item.product_id] ?? "");
    noteSheet.current?.open();
  };

  const saveNote = () => {
    const status = noting && data?.answers.product_feedback[noting.product_id];
    if (!noting || !status || !data) return;
    answer.mutate({
      leadId: id,
      productId: noting.product_id,
      status,
      reason: data.answers.product_reasons[noting.product_id] ?? null,
      note: note.trim() || null,
    });
    noteSheet.current?.close();
  };

  const card = (item: ProductSuggestion) => (
    <SuggestionCard
      key={item.product_id}
      item={item}
      statuses={data?.statuses}
      status={data?.answers.product_feedback[item.product_id]}
      reason={
        data?.reasons[data.answers.product_reasons[item.product_id] ?? ""]
      }
      note={data?.answers.product_notes[item.product_id]}
      busy={saving === item.product_id}
      onAnswer={(status) => pick(item, status)}
      onNote={() => openNote(item)}
      onOrder={
        abilities.record_order
          ? () =>
              navigation.navigate("RecordOrder", {
                outletId: id,
                suggested: [
                  {
                    productId: item.product_id,
                    // No starting amount: the rep picks the quantity.
                    quantity: null,
                    suggestionId: item.suggestion_id ?? undefined,
                  },
                ],
              })
          : undefined
      }
    />
  );

  return (
    <DetailScreen backLabel={name ?? "Outlet"} onRefresh={() => list.refetch()}>
      <Text variant="title" accessibilityRole="header" style={styles.title}>
        Product suggestions
      </Text>
      {data?.opportunity ? (
        <Opportunity opportunity={data.opportunity} />
      ) : null}
      {data?.based_on.length ? (
        <Text variant="body" color="ink2" style={styles.lead}>
          Based on {listWords(data.based_on)}. Ronda ranks the products; Claude
          never picks them.
        </Text>
      ) : null}
      {data?.missing.length ? (
        <View style={styles.missing}>
          {data.missing.map((text) => (
            <Text key={text} variant="subhead" color="ink2">
              {text}
            </Text>
          ))}
        </View>
      ) : null}

      {error ? (
        <Text
          variant="subhead"
          color="danger"
          style={styles.lead}
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}

      {list.isPending ? (
        <DetailsSkeleton label="Loading product suggestions" />
      ) : failedToLoad(list) || !data ? (
        <View style={styles.block}>
          <LoadError
            message={errorMessage(list.error)}
            onRetry={() => list.refetch()}
          />
        </View>
      ) : data.suggestions.length === 0 ? (
        <View style={styles.block}>
          <EmptyState
            icon="review"
            title="No product suggestions yet"
            body={
              data.based_on.length
                ? "Nothing in the catalogue fits this outlet well enough right now, or it already buys or turned down the ones that would."
                : "Too little is known about this outlet. Fill in its type and main customers on the outlet form, and put it on the map."
            }
            action={
              abilities.edit_lead
                ? {
                    label: "Edit outlet",
                    onPress: () => navigation.navigate("OutletForm", { id }),
                  }
                : undefined
            }
          />
        </View>
      ) : (
        <>
          {data.suggestions.map(card)}
          {data.more.length ? (
            <Button
              label={
                showMore
                  ? "Show fewer"
                  : `Show ${plural(data.more.length, "more product")}`
              }
              variant="ghost"
              size="medium"
              style={styles.showMore}
              onPress={() => setShowMore(!showMore)}
            />
          ) : null}
          {showMore ? data.more.map(card) : null}
        </>
      )}

      <Sheet
        ref={noteSheet}
        title={noting ? `Note on ${noting.name}` : "Note"}
        subtitle="What the owner said, in your words. Optional."
        fit
        onDismiss={() => setNoting(null)}
        footer={
          <Button
            label="Save note"
            onPress={saveNote}
            disabled={answer.isPending}
          />
        }
      >
        <TextField
          inSheet
          multiline
          value={note}
          onChangeText={setNote}
          maxLength={500}
          placeholder="Buys cream from a wholesaler"
          accessibilityLabel="Note"
        />
      </Sheet>
    </DetailScreen>
  );
}

function SuggestionCard({
  item,
  statuses,
  status,
  reason,
  note,
  busy,
  onAnswer,
  onNote,
  onOrder,
}: {
  item: ProductSuggestion;
  statuses: Record<SuggestionStatus, string> | undefined;
  status: SuggestionStatus | undefined;
  reason: string | undefined;
  note: string | undefined;
  busy: boolean;
  onAnswer: (status: SuggestionStatus) => void;
  onNote: () => void;
  onOrder?: () => void;
}) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const [allReasons, setAllReasons] = useState(false);
  const reasons = allReasons
    ? item.reasons
    : item.reasons.slice(0, REASONS_SHOWN);
  const turnedDown =
    status === "not_interested" ||
    status === "not_applicable" ||
    status === "already_using";
  // Two answers a row only while "Not interested" fits on one line in half
  // the card; otherwise one a row, so a word is never broken across two lines.
  const half =
    (width - space.gutter * 2 - CARD_PADDING * 2 - ANSWER_GAP) / 2 -
    ANSWER_PADDING * 2 -
    2;
  const stacked = half < LONGEST_ANSWER * fontScale;
  const { drinks, other } = item.uses;

  return (
    <Card style={[styles.card, turnedDown && styles.declined]}>
      <View style={styles.head}>
        <Text variant="rowTitle" accessibilityRole="header" style={styles.flex}>
          {item.name}
        </Text>
        <Tag
          size="small"
          text={`${item.level_label} ${Math.round(item.score * 100)}`}
          ink={item.level === "strong" ? colors.tones.suggest.ink : colors.ink2}
          bg={
            item.level === "strong" ? colors.tones.suggest.tile : colors.divider
          }
        />
      </View>
      {/* The no-break space keeps the "·" with the word before it when the line wraps. */}
      <Text variant="caption" color="ink2" style={styles.meta}>
        {`${item.category ?? "Product"} · ${formatMoney(item.unit_price)} per ${item.unit ?? "unit"}`}
      </Text>

      {reasons.length ? (
        <View style={styles.reasons}>
          {/* An icon, not "✓": the app's font has no tick, and a wrapped reason lines up under its first word. */}
          {reasons.map((text) => (
            <View key={text} style={styles.reason}>
              <View style={styles.tick}>
                <Icon
                  name="check"
                  size={16}
                  color={colors.ink2}
                  strokeWidth={2.2}
                />
              </View>
              <Text variant="subhead" color="ink2" style={styles.flex}>
                {text}
              </Text>
            </View>
          ))}
          {item.reasons.length > REASONS_SHOWN ? (
            <Text
              variant="captionStrong"
              color="link"
              style={styles.more}
              onPress={() => setAllReasons(!allReasons)}
              accessibilityRole="button"
              accessibilityState={{ expanded: allReasons }}
            >
              {allReasons
                ? "Fewer reasons"
                : plural(item.reasons.length - REASONS_SHOWN, "more reason")}
            </Text>
          ) : null}
        </View>
      ) : null}

      {drinks.length || other.length ? (
        <View style={[styles.uses, { backgroundColor: colors.divider }]}>
          <Text variant="captionStrong" color="ink2">
            How they can use it
          </Text>
          {drinks.length ? (
            <Text variant="subhead">Drinks it makes: {drinks.join(", ")}</Text>
          ) : null}
          {other.length ? (
            <Text variant="subhead">Also used for: {other.join(", ")}</Text>
          ) : null}
        </View>
      ) : null}

      <Text variant="subhead" style={styles.gap}>
        You could say: “{item.talking_point}”
      </Text>

      <View
        style={[
          styles.answers,
          stacked && styles.answersStacked,
          { borderTopColor: colors.divider },
        ]}
        accessibilityRole="radiogroup"
        accessibilityLabel={`What happened with ${item.name}`}
      >
        {ANSWERS.map((a) => (
          <Button
            key={a.status}
            label={a.label}
            accessibilityLabel={statuses?.[a.status] ?? a.label}
            size="medium"
            variant={
              status === a.status
                ? a.status === "not_interested"
                  ? "danger"
                  : "primary"
                : "secondary"
            }
            disabled={busy}
            style={[styles.answer, !stacked && styles.half]}
            onPress={() => onAnswer(a.status)}
          />
        ))}
      </View>
      {status === "not_interested" && reason ? (
        <Text variant="caption" color="ink2" style={styles.meta}>
          Not interested: {reason}
        </Text>
      ) : null}
      {note ? (
        <Text variant="subhead" color="ink2" style={styles.gap}>
          “{note}”
        </Text>
      ) : null}
      {status ? (
        <Button
          label={note ? "Change the note" : "Add a note"}
          size="medium"
          variant="ghost"
          style={styles.order}
          onPress={onNote}
        />
      ) : null}
      {onOrder ? (
        <Button
          label="Order this product"
          size="medium"
          variant="ghost"
          style={styles.order}
          onPress={onOrder}
        />
      ) : null}
    </Card>
  );
}

/**
 * Claude's reading of the outlet, written on the server from its type,
 * customers, goals and area: possibilities the rep can check on the visit.
 */
function Opportunity({ opportunity }: { opportunity: OutletOpportunity }) {
  const colors = useColors();
  const lines = [...opportunity.opportunities, ...opportunity.needs];

  return (
    <View
      style={[styles.opportunity, { borderColor: colors.divider }]}
      accessibilityLabel="What Ronda sees in this outlet"
    >
      <Text variant="label" color="ink2" accessibilityRole="header">
        What Ronda sees in this outlet
      </Text>
      {opportunity.summary ? (
        <Text variant="body">{opportunity.summary}</Text>
      ) : null}
      {lines.map((line) => (
        <Text key={line} variant="subhead">
          • {line}
        </Text>
      ))}
      <Text variant="caption" color="ink2">
        Possibilities, not facts. Written by Claude
        {opportunity.date_label ? ` on ${opportunity.date_label}` : ""} from the
        outlet&apos;s details and area.
      </Text>
    </View>
  );
}

/** "a, b and c" */
function listWords(words: string[]): string {
  return words.length <= 1
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  half: { flexBasis: "47%", flexGrow: 1 },
  title: { marginHorizontal: 20, marginTop: 8 },
  lead: { marginHorizontal: 20, marginTop: 4 },
  missing: { marginHorizontal: 20, marginTop: 8, gap: 2 },
  opportunity: {
    marginHorizontal: space.gutter,
    marginTop: 12,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 6,
  },
  block: { marginTop: 20 },
  card: {
    marginHorizontal: space.gutter,
    marginTop: 16,
    borderRadius: radius.card,
    padding: CARD_PADDING,
  },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  declined: { opacity: 0.7 },
  meta: { marginTop: 4 },
  gap: { marginTop: 10 },
  reasons: { marginTop: 10, gap: 4 },
  reason: { flexDirection: "row", gap: 8 },
  // As tall as the subhead's line, so the tick sits on the middle of the first line.
  tick: { height: 21, justifyContent: "center" },
  more: { marginTop: 2, paddingVertical: 4, alignSelf: "flex-start" },
  uses: { marginTop: 10, padding: 12, borderRadius: 10, gap: 4 },
  answers: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: ANSWER_GAP,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  answersStacked: { flexDirection: "column", flexWrap: "nowrap" },
  answer: { paddingHorizontal: ANSWER_PADDING },
  order: { marginTop: 8 },
  showMore: { marginHorizontal: space.gutter, marginTop: 12 },
});
