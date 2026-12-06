import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { Moving } from '../motion/Moving';
import { useReducedMotion } from '../motion/useReducedMotion';
import { useColors } from '../theme/ThemeProvider';
import { fonts } from '../theme/type';
import { radius } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

const LABELS = ['New', 'In progress', 'Done', 'Verified', 'Completed'];
const VERIFIED = 3;

/**
 * Where a task is in its life: New → In progress → Done → Verified →
 * Completed, one step a row so every name is read at full size. `checker`
 * (a first name, or "you") shows beside Verified.
 */
export function ProgressSteps({ index, checker }: { index: number; checker?: string | null }) {
  const colors = useColors();
  const reduced = useReducedMotion();
  // Each row's centre, measured, so the line runs dot to dot however tall a row grows with large text.
  const [centres, setCentres] = useState<(number | undefined)[]>([]);
  const measured = LABELS.every((_, i) => centres[i] !== undefined);
  const first = centres[0] ?? 0;
  const last = centres[LABELS.length - 1] ?? 0;
  const target = measured ? (centres[Math.min(index, LABELS.length - 1)] ?? first) - first : 0;
  // The filled line's length in a shared value, grown only when the step
  // or the rows change; the first measure places it without animating.
  const length = useSharedValue(target);
  const placed = useRef(false);
  useEffect(() => {
    if (!measured) return;
    if (!placed.current || reduced) {
      placed.current = true;
      length.value = target;
      return;
    }
    length.value = withTiming(target, { duration: 500, easing: Easing.bezier(0.2, 0.8, 0.2, 1) });
  }, [target, measured, reduced, length]);

  const onRow = (i: number) => (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    const centre = y + height / 2;
    setCentres((prev) => {
      if (prev[i] === centre) return prev;
      const next = [...prev];
      next[i] = centre;
      return next;
    });
  };

  const name = checker?.trim();
  return (
    <View
      accessible
      accessibilityLabel={`Progress: ${LABELS[index] ?? ''}, step ${index + 1} of 5${name ? `. Verified by ${name}` : ''}`}
      style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.cardRing }]}
    >
      <View>
        {measured ? (
          <>
            <View style={[styles.line, { top: first, height: last - first, backgroundColor: colors.scheme === 'dark' ? colors.line : '#E4E7EC' }]} />
            <Moving value={length} kind="height" style={[styles.line, { top: first, backgroundColor: colors.brand }]} />
          </>
        ) : null}
        {LABELS.map((label, i) => {
          const past = i < index || (index === 4 && i === 4);
          const now = i === index && index < 4;
          return (
            <View key={label} onLayout={onRow(i)} style={styles.row}>
              <View style={styles.dotCol}>
                {past ? (
                  <View style={[styles.dot, { backgroundColor: colors.brand }]}>
                    <Icon name="check" size={13} color={colors.scheme === 'dark' ? colors.ground : '#FFFFFF'} strokeWidth={3.2} />
                  </View>
                ) : now ? (
                  <View style={[styles.dot, { backgroundColor: colors.panel, borderWidth: 7, borderColor: colors.brand }]} />
                ) : (
                  <View style={[styles.dot, { backgroundColor: colors.panel, borderWidth: 2, borderColor: colors.control }]} />
                )}
              </View>
              <View style={styles.text}>
                <Text variant="body" color={i <= index ? 'ink' : 'ink2'} style={[styles.label, i === index && styles.labelNow]}>
                  {label}
                </Text>
                {i === VERIFIED && name ? (
                  <Text variant="caption" color="ink2">
                    by {name}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 6, paddingHorizontal: 18, borderRadius: radius.card, borderWidth: 1 },
  // Down the middle of the dot column, behind the dots.
  line: { position: 'absolute', left: 11, width: 2 },
  row: { flexDirection: 'row', gap: 14, minHeight: 44 },
  dotCol: { width: 24, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  // "by Farah" sits at the far end, or drops under the name when large text leaves no room beside it.
  text: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', columnGap: 12, paddingVertical: 10 },
  label: { lineHeight: 22 },
  labelNow: { fontFamily: fonts.semibold },
});
