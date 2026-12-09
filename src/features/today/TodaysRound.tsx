import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { RoundOutlet, TodaysRound as Round } from '../../api/home';
import { Button } from '../../components/Button';
import { Card, ListRow } from '../../components/Card';
import { Tag } from '../../components/Chips';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { useColors } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { fonts } from '../../theme/type';

/** Outlets shown before "Show all", the first one's card included (as on the web). */
const SHOWN = 8;

/** "3 outlets on today's round, 1 visited." The web dashboard's lede says the same. */
export function roundLine(round: Round): string {
  if (round.total === 0) return 'No follow-ups due today.';
  const outlets = `${round.total} ${round.total === 1 ? 'outlet' : 'outlets'} on today’s round`;
  return round.visited > 0 ? `${outlets}, ${round.visited} visited.` : `${outlets}.`;
}

const dueText = (o: RoundOutlet) => (o.visited ? 'Visited today' : o.overdue ? `Overdue since ${o.due_label}` : 'Follow-up due today');

interface Props {
  round: Round;
  /** Very large text: the card's two buttons stack. */
  large: boolean;
  canOrder: boolean;
  onOpen: (id: number, name: string) => void;
  onOrder: (id: number) => void;
  onDirections: (id: number, name: string) => void;
  onLogVisit: () => void;
}

/**
 * The outlets to visit today, from the follow-up dates on earlier visit
 * reports. The next outlet still to visit gets a card with its plan, last
 * order and one product suggestion; the rest are rows, visited ones at the end.
 */
export function TodaysRound({ round, large, canOrder, onOpen, onOrder, onDirections, onLogVisit }: Props) {
  const colors = useColors();
  const [all, setAll] = useState(false);
  const shown = all ? round.outlets : round.outlets.slice(0, SHOWN);
  const hidden = round.outlets.length - shown.length;
  const [first, ...rest] = shown;
  const focus = first && !first.visited ? first : null;
  const rows = focus ? rest : shown;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text variant="section" accessibilityRole="header" style={styles.flex}>
          Today’s round
        </Text>
        {round.total > 0 ? (
          <Text variant="captionStrong" color={round.visited === round.total ? colors.tones.good.ink : 'ink2'} style={styles.count}>
            {round.visited} of {round.total} visited
          </Text>
        ) : null}
      </View>

      {round.total === 0 ? (
        <Card padded style={styles.card}>
          {round.has_reports ? (
            <>
              <Text variant="rowTitle">No follow-ups due today.</Text>
              {round.next ? (
                <Text variant="body" color="body" style={styles.next}>
                  Next:{' '}
                  <Text variant="bodyStrong" color="link" onPress={() => onOpen(round.next!.lead_id, round.next!.name)} accessibilityRole="link">
                    {round.next.name}
                  </Text>{' '}
                  on {round.next.date_label}.
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <Text variant="body" color="body">
                Your round comes from the next-visit date on your visit reports.
              </Text>
              <Button label="Log a visit" variant="secondary" size="medium" onPress={onLogVisit} style={styles.logVisit} />
            </>
          )}
        </Card>
      ) : null}

      {focus ? <FocusCard outlet={focus} large={large} canOrder={canOrder} onOpen={onOpen} onOrder={onOrder} onDirections={onDirections} /> : null}

      {rows.length > 0 || hidden > 0 ? (
        <Card style={[styles.card, focus && styles.afterFocus]}>
          {rows.map((o, i) => (
            <RoundRow key={o.lead_id} outlet={o} last={i === rows.length - 1 && hidden === 0} onPress={() => onOpen(o.lead_id, o.name)} />
          ))}
          {hidden > 0 ? (
            <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={({ pressed }) => [styles.showAll, pressed && { backgroundColor: colors.pressed }]}>
              <Text variant="bodyStrong" color="link">
                Show all {round.total}
              </Text>
            </Pressable>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

function FocusCard({
  outlet: o,
  large,
  canOrder,
  onOpen,
  onOrder,
  onDirections,
}: {
  outlet: RoundOutlet;
  large: boolean;
  canOrder: boolean;
  onOpen: (id: number, name: string) => void;
  onOrder: (id: number) => void;
  onDirections: (id: number, name: string) => void;
}) {
  const colors = useColors();
  const due = dueText(o);
  const order = o.last_order_label ? `Last order ${o.last_order_label}` : 'No orders yet';
  const label = [o.name, due, o.area?.label, o.plan, order, o.idea ? `Suggest: ${o.idea.name}` : null].filter(Boolean).join('. ');

  return (
    <Card style={styles.card}>
      <Pressable onPress={() => onOpen(o.lead_id, o.name)} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens the outlet" style={({ pressed }) => [styles.focusTop, pressed && { backgroundColor: colors.pressed }]}>
        <View style={styles.focusHead}>
          <View style={styles.flex}>
            <Text style={[styles.focusName, { color: colors.ink }]}>{o.name}</Text>
            <View style={styles.dueRow}>
              <Text variant="subhead" color={o.overdue ? colors.tones.critical.ink : 'body'} style={styles.strong}>
                {due}
              </Text>
              {o.area ? <Tag text={o.area.label} ink={colors.tones.neutral.ink} bg={colors.tones.neutral.tile} /> : null}
            </View>
          </View>
          <Icon name="chevronRight" size={20} color={colors.chevron} strokeWidth={2.2} />
        </View>
        {o.plan ? (
          <Text variant="body" color="body" style={styles.plan}>
            {o.plan}
          </Text>
        ) : null}
        <View style={[styles.meta, { borderTopColor: colors.divider }]}>
          <View style={styles.metaRow}>
            <Icon name="receipt" size={20} color={colors.ink2} />
            <Text variant="caption" color="body" style={styles.flex}>
              {order}
            </Text>
          </View>
          {o.idea ? (
            <View style={styles.metaRow}>
              <Icon name="trend" size={20} color={colors.ink2} />
              <Text variant="caption" color="body" style={styles.flex}>
                <Text variant="captionStrong">Suggest: {o.idea.name}.</Text>
                {o.idea.reason ? ` ${o.idea.reason}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <View style={[styles.actions, large && styles.actionsStacked]}>
        {canOrder ? <Button label="Record order" variant="secondary" size="medium" onPress={() => onOrder(o.lead_id)} style={large ? undefined : styles.flex} /> : null}
        <Button
          label="Directions"
          variant="secondary"
          size="medium"
          icon={<Icon name="directions" size={18} color={colors.secondary.fg} />}
          onPress={() => onDirections(o.lead_id, o.name)}
          style={large ? undefined : styles.flex}
        />
      </View>
    </Card>
  );
}

function RoundRow({ outlet: o, last, onPress }: { outlet: RoundOutlet; last: boolean; onPress: () => void }) {
  const colors = useColors();
  const due = dueText(o);
  return (
    <ListRow onPress={onPress} divider={!last} chevron accessibilityLabel={[o.name, due, o.area?.label, o.visited ? null : o.plan].filter(Boolean).join('. ')}>
      <View style={styles.flex}>
        <Text variant="rowTitle" color={o.visited ? 'ink2' : 'ink'}>
          {o.name}
        </Text>
        {o.visited ? (
          <View style={styles.visited}>
            <Icon name="check" size={16} color={colors.tones.good.ink} strokeWidth={2.6} />
            <Text variant="captionStrong" color={colors.tones.good.ink}>
              {due}
            </Text>
          </View>
        ) : (
          <Text variant="caption" color="ink2">
            <Text variant="captionStrong" color={o.overdue ? colors.tones.critical.ink : 'body'}>
              {due}
            </Text>
            {o.area ? ` · ${o.area.label}` : ''}
          </Text>
        )}
        {!o.visited && o.plan ? (
          <Text variant="caption" color="ink2" numberOfLines={1}>
            {o.plan}
          </Text>
        ) : null}
      </View>
    </ListRow>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  section: { marginTop: 28, marginHorizontal: space.gutter },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 44, marginBottom: 8 },
  count: { fontSize: 15 },
  // The section already has the side margin.
  card: { marginHorizontal: 0 },
  afterFocus: { marginTop: 10 },
  next: { marginTop: 6 },
  logVisit: { marginTop: 16 },
  focusTop: { paddingTop: 18, paddingHorizontal: 18 },
  focusHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  focusName: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  dueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4, marginTop: 6 },
  plan: { marginTop: 12 },
  meta: { gap: 10, marginTop: 14, paddingTop: 14, paddingBottom: 2, borderTopWidth: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 16, paddingHorizontal: 18, paddingBottom: 16 },
  actionsStacked: { flexDirection: 'column' },
  visited: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  showAll: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
