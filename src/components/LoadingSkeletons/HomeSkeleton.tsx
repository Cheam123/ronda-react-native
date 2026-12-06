import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useColors } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';
import { SkeletonCard, SkeletonRow } from './ListSkeleton';
import { Bone, Skeleton, TextBone } from './Skeleton';

/** As in Today and Team: past this, the tiles stack into rows. */
const LARGE_TEXT = 1.35;

/**
 * Today (a rep) or Team (a manager) loading, under the greeting the screen
 * already shows: the summary line, the four count tiles, then the first
 * section (Needs you, or the Morning Round-Up and People).
 */
export function HomeSkeleton({ variant, label = 'Loading' }: { variant: 'today' | 'team'; label?: string }) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const large = fontScale > LARGE_TEXT;

  return (
    <Skeleton label={label}>
      {/* Today's summary is usually one line; Team's names how many people, so two. */}
      <TextBone variant="callout" width={variant === 'today' ? '62%' : '88%'} lines={variant === 'today' ? 1 : 2} lastWidth="46%" style={styles.summary} />

      {variant === 'today' ? (
        // Today's round leads a rep's day: its head, then the next outlet's card.
        <View style={styles.round}>
          <View style={styles.sectionHead}>
            <TextBone variant="section" width="44%" style={styles.grow} />
            <TextBone variant="captionStrong" width={86} />
          </View>
          <SkeletonCard style={styles.focus}>
            <TextBone variant="rowTitle" width="58%" style={styles.focusName} />
            <TextBone variant="subhead" width="40%" style={styles.focusLine} />
            <TextBone variant="body" width="96%" lines={2} lastWidth="64%" style={styles.focusPlan} />
            <View style={[styles.focusMeta, { borderTopColor: colors.divider }]}>
              <TextBone variant="caption" width="42%" />
              <TextBone variant="caption" width="90%" lines={2} lastWidth="56%" />
            </View>
            <View style={[styles.focusButtons, large && styles.tilesStacked]}>
              <Bone height={48} radius={radius.button} style={styles.grow} />
              <Bone height={48} radius={radius.button} style={styles.grow} />
            </View>
          </SkeletonCard>
        </View>
      ) : null}

      <View style={[styles.tiles, variant === 'today' && styles.tilesAfterRound, large && styles.tilesStacked]}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[large ? styles.tileRow : styles.tile, { backgroundColor: colors.panel, borderColor: colors.cardRing }]}>
            <View style={styles.tileLabel}>
              {/* Today's tiles have no dot now (quiet palette); Team's still do. */}
              {variant === 'today' ? null : <Bone width={8} height={8} radius={4} />}
              <TextBone variant="captionStrong" width={large ? 140 : 84} />
            </View>
            <TextBone variant="number" width={large ? 36 : 30} />
          </View>
        ))}
      </View>

      {variant === 'today' ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <TextBone variant="section" width="38%" style={styles.grow} />
          </View>
          <SkeletonCard style={styles.inSection}>
            {[0, 1, 2].map((i) => (
              <SkeletonRow
                key={i}
                index={i}
                divider={i < 2}
                shape={{ leading: large ? 'none' : 'icon', leadingSize: 22, lines: large ? ['subhead', 'subhead'] : ['subhead'] }}
              />
            ))}
          </SkeletonCard>
        </View>
      ) : (
        <>
          <SkeletonCard style={styles.roundUp}>
            <TextBone variant="captionStrong" width="46%" />
            <TextBone variant="serif" width="94%" lines={3} lastWidth="58%" style={styles.roundText} />
          </SkeletonCard>
          <View style={styles.section}>
            <TextBone variant="section" width="26%" style={styles.sectionTitle} />
            <SkeletonCard style={styles.inSection}>
              {[0, 1, 2].map((i) => (
                <SkeletonRow key={i} index={i} divider={i < 2} shape={{ leading: 'avatar', leadingSize: 44, lines: ['caption'], align: 'top' }} />
              ))}
            </SkeletonCard>
          </View>
        </>
      )}
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  // A bone with a % width in a row needs the row's free space to measure against.
  grow: { flex: 1 },
  summary: { marginTop: 10, marginHorizontal: 20 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20, marginHorizontal: space.gutter },
  tilesStacked: { flexDirection: 'column' },
  tilesAfterRound: { marginTop: 32 },
  round: { marginTop: 28, marginHorizontal: space.gutter },
  focus: { marginHorizontal: 0, padding: 18 },
  focusName: { minHeight: 26 },
  focusLine: { marginTop: 8 },
  focusPlan: { marginTop: 12 },
  focusMeta: { gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1 },
  focusButtons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  tile: { flexBasis: '40%', flexGrow: 1, minHeight: 92, borderRadius: radius.tile, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16, justifyContent: 'space-between', gap: 8 },
  tileRow: { minHeight: 72, borderRadius: radius.tile, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tileLabel: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  section: { marginTop: 32, marginHorizontal: space.gutter },
  sectionHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 44, marginBottom: 8 },
  sectionTitle: { marginHorizontal: 12, marginBottom: 12 },
  // The section already has the side margin.
  inSection: { marginHorizontal: 0 },
  roundUp: { marginTop: 32, paddingVertical: 18, paddingHorizontal: 18 },
  roundText: { marginTop: 10 },
});
