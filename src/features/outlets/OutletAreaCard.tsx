import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api/client';
import { outletKeys, scanOutletArea, type OutletArea, type OutletDetail } from '../../api/outlets';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Tag } from '../../components/Chips';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { formatTime, plural, relativeDay } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { useColors } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

/** How many of the nearest places show before "Show all". */
const PLACES_SHOWN = 5;

/** "400 m", "1.2 km" (the web's formatDistance). */
function distance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  const km = Math.round(metres / 100) / 10;
  return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
}

/** "3 places, the nearest 400 m away" */
function evidence(count: number, nearest: number | null): string {
  const places = plural(count, 'place');
  return nearest === null ? places : `${places}, the nearest ${distance(nearest)} away`;
}

function sourceNote(area: OutletArea): string {
  switch (area.source) {
    case 'amazon':
      return `Places within ${distance(area.radius ?? 1000)} come from Amazon Location Service (GrabMaps data). Closer places count more.`;
    case 'seeded':
      return "Nearby places come from a seeded list for the Klang Valley, not a live lookup, so their distances aren't known and each counts the same.";
    default:
      return 'Nothing is known about this location yet. Stamping the location on site can help.';
  }
}

/** "at 10:42 today", "on 3 Dec" */
function lookedUp(iso: string): string {
  const day = relativeDay(iso);
  return day === 'today' ? `at ${formatTime(iso)} today` : day === 'yesterday' ? 'yesterday' : `on ${day}`;
}

/**
 * What is around an outlet and who it serves (the web outlet page's Area
 * card), with "Scan surroundings": the places are looked up again on Amazon
 * Location only when the rep asks, at most once per outlet in five minutes.
 */
export function OutletAreaCard({ outlet }: { outlet: OutletDetail }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [allPlaces, setAllPlaces] = useState(false);
  // The last scan's words; live is false when the seeded list stood in for Amazon.
  const [done, setDone] = useState<{ message: string; live: boolean } | null>(null);

  const area = outlet.area ?? null;
  const scan = outlet.area_scan;

  const rescan = useMutation({
    mutationFn: () => scanOutletArea(outlet.id),
    onMutate: () => setDone(null),
    onSuccess: (result) => {
      const live = result.area?.source === 'amazon';
      if (live) haptic.success();
      else haptic.warning();
      setDone({ message: result.message, live });
      queryClient.setQueryData(outletKeys.detail(outlet.id), (prev: OutletDetail | undefined) => (prev ? { ...prev, area: result.area } : prev));
    },
    onError: () => haptic.error(),
  });

  const places = area?.places ?? [];
  const shownPlaces = allPlaces ? places : places.slice(0, PLACES_SHOWN);
  const customers = area?.customer_groups ?? [];

  return (
    <View>
      <View style={styles.groupHead}>
        <Text variant="captionStrong" color="ink2" accessibilityRole="header" style={styles.group}>
          Area
        </Text>
        {/* The small tag is 22 tall; it takes back 2 pt so the heading keeps the other headings' height. */}
        {area?.mixed_use ? <Tag text="Mixed-use" ink={colors.tones.brand.ink} bg={colors.tones.brand.tile} size="small" style={styles.headTag} /> : null}
      </View>
      <Card style={styles.card}>
        {area === null ? (
          <Text variant="subhead" color="ink2" style={styles.block}>
            Not looked at yet. It fills in after the outlet&apos;s location is saved.
          </Text>
        ) : (
          <>
            <View style={[styles.block, styles.rowLine, { borderBottomColor: colors.divider }]}>
              <Text variant="subhead" color="ink2">
                Around it
              </Text>
              {area.types.length ? (
                area.types.map((t) => (
                  <View key={t.kind} style={styles.type} accessible accessibilityLabel={`${t.label}, ${t.level === 'present' ? 'present' : 'some presence'}. ${t.customers}, ${evidence(t.count, t.nearest)}.`}>
                    <View style={styles.typeHead}>
                      <Text variant="bodyStrong">{t.label}</Text>
                      <Tag
                        text={t.level === 'present' ? 'Present' : 'Some presence'}
                        ink={colors.tones[t.level === 'present' ? 'good' : 'neutral'].ink}
                        bg={colors.tones[t.level === 'present' ? 'good' : 'neutral'].tile}
                        size="small"
                      />
                    </View>
                    <Text variant="footnote" color="ink2">
                      {`${t.customers}\u00a0· ${evidence(t.count, t.nearest)}`}
                    </Text>
                    {t.note ? (
                      <Text variant="footnote" color="muted">
                        {t.note}
                      </Text>
                    ) : null}
                  </View>
                ))
              ) : (
                <Text variant="subhead" color="muted">
                  Not known
                </Text>
              )}
            </View>

            <View style={[styles.block, styles.rowLine, { borderBottomColor: colors.divider }]}>
              <Text variant="subhead" color="ink2">
                Cafés and restaurants
              </Text>
              <Text variant="subhead" color={area.competitors?.count || area.source === 'amazon' ? 'ink' : 'muted'} style={styles.value}>
                {area.competitors && area.competitors.count > 0
                  ? `${evidence(area.competitors.count, area.competitors.nearest)}. They're competition, not customers.`
                  : area.source === 'amazon'
                    ? 'None mapped nearby.'
                    : 'Not known'}
              </Text>
            </View>

            <View style={[styles.block, places.length > 0 && [styles.rowLine, { borderBottomColor: colors.divider }]]}>
              <Text variant="subhead" color="ink2">
                Customers
              </Text>
              {customers.length ? (
                <>
                  <Text variant="subhead" style={styles.value}>
                    {customers.join(', ')}
                  </Text>
                  <Text variant="footnote" color="muted">
                    {area.customers_from === 'rep' ? "The rep's answer on the outlet form." : 'From what is around it. The rep can name the main customers on the outlet form.'}
                  </Text>
                </>
              ) : (
                <Text variant="subhead" color="muted">
                  Not known
                </Text>
              )}
            </View>

            {places.length > 0 ? (
              <View style={styles.block}>
                <Text variant="subhead" color="ink2">
                  Nearest places ({places.length})
                </Text>
                {shownPlaces.map((p, i) => (
                  <View key={`${p.label}-${p.name ?? ''}-${i}`} style={styles.place}>
                    <Text variant="footnote" style={styles.placeWhat}>
                      {p.label}
                      {p.name ? <Text variant="footnote" color="muted">{`\u00a0· ${p.name}`}</Text> : null}
                    </Text>
                    {p.distance !== null ? (
                      <Text variant="footnote" color="muted">
                        {distance(p.distance)}
                      </Text>
                    ) : null}
                  </View>
                ))}
                {places.length > PLACES_SHOWN ? (
                  <Text variant="captionStrong" color="link" style={styles.more} onPress={() => setAllPlaces((v) => !v)} accessibilityRole="button">
                    {allPlaces ? 'Show fewer' : `Show all ${places.length}`}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </Card>

      {area ? (
        <Text variant="footnote" color="muted" style={styles.note}>
          {sourceNote(area)} Last looked up {lookedUp(area.profiled_at)}.
        </Text>
      ) : null}

      {/* The button spans the card's width: while it scans it shows only the ring, and a button sized to its label would shrink to a dot. */}
      {scan?.available ? (
        <View style={styles.scan}>
          <Button
            label="Scan surroundings"
            variant="secondary"
            size="medium"
            loading={rescan.isPending}
            disabled={!scan.located}
            onPress={() => rescan.mutate()}
            icon={<Icon name="map" size={18} color={colors.ink} strokeWidth={2} />}
            accessibilityHint="Looks up the places around this outlet again"
          />
          {!scan.located ? (
            <Text variant="footnote" color="muted">
              Stamp or pick the outlet&apos;s location first.
            </Text>
          ) : null}
          {done && !rescan.isPending ? (
            <View style={styles.message} accessibilityLiveRegion="polite">
              <Icon name={done.live ? 'formCheck' : 'alert'} size={16} color={done.live ? colors.tones.good.ink : colors.ink2} strokeWidth={2} />
              <Text variant="footnote" color={done.live ? colors.tones.good.ink : 'body'} style={styles.messageText}>
                {done.message}
              </Text>
            </View>
          ) : null}
          {rescan.isError ? (
            <View style={styles.message} accessibilityLiveRegion="polite">
              <Icon name="alert" size={16} color={colors.danger} strokeWidth={2} />
              <Text variant="footnote" color="danger" style={styles.messageText}>
                {errorMessage(rescan.error)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 10, marginHorizontal: 20 },
  group: { fontSize: 15 },
  headTag: { marginVertical: -1 },
  card: { marginHorizontal: space.gutter, paddingHorizontal: 16, borderRadius: radius.card },
  // The same rows as the Outlet details cards around it: 13 pt above and below, 2 pt from label to value.
  block: { paddingVertical: 13, gap: 2 },
  rowLine: { borderBottomWidth: 1 },
  value: { fontFamily: 'InstrumentSans_500Medium' },
  type: { marginTop: 8, gap: 2 },
  typeHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  place: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  placeWhat: { flex: 1 },
  more: { marginTop: 8, paddingVertical: 4, alignSelf: 'flex-start' },
  note: { marginHorizontal: 20, marginTop: 8 },
  scan: { marginHorizontal: space.gutter, marginTop: 12, gap: 8 },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  messageText: { flex: 1 },
});
