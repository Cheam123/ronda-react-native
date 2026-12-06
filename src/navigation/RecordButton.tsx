import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { PressableScale } from '../components/Pressable';
import { Text } from '../components/Text';
import { haptic } from '../lib/haptics';
import { EASE_IN, EASE_OUT } from '../motion/curves';
import { Moving } from '../motion/Moving';
import { useReducedMotion } from '../motion/useReducedMotion';
import { useColors } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

interface RecordAction {
  key: 'visit' | 'order' | 'form' | 'outlet';
  title: string;
  sub: string;
  icon: IconName;
}

/** Each drawn in ink (quiet palette): the icon and the words tell them apart, not four colours. */
const ACTIONS: RecordAction[] = [
  { key: 'visit', title: 'Log a visit', sub: 'With a location stamp', icon: 'visits' },
  { key: 'order', title: 'Record an order', sub: 'Products and quantities', icon: 'receipt' },
  { key: 'form', title: 'Start a form', sub: 'Checks and requests', icon: 'forms' },
  { key: 'outlet', title: 'Add an outlet', sub: 'A new prospect', icon: 'outlets' },
];

/** The round Record button beside the rep's tab bar, and the menu it opens. */
export function RecordButton({ size = 64 }: { size?: number }) {
  const colors = useColors();
  const navigation = useNavigation();
  const [open, setOpen] = useState(false);

  // Stable, so the open menu never redraws because of them.
  const close = useCallback(() => setOpen(false), []);
  const pick = useCallback(
    (action: RecordAction['key']) => {
      setOpen(false);
      haptic.selection();
      switch (action) {
        case 'visit':
          navigation.navigate('LogVisit', {});
          break;
        case 'order':
          navigation.navigate('RecordOrder', {});
          break;
        case 'form':
          navigation.navigate('StartForm');
          break;
        case 'outlet':
          navigation.navigate('OutletForm', {});
          break;
      }
    },
    [navigation],
  );

  return (
    <>
      <PressableScale
        onPress={() => {
          haptic.selection();
          setOpen(true);
        }}
        accessibilityLabel="Record"
        accessibilityHint="Log a visit, record an order, start a form or add an outlet"
        scaleTo={0.92}
        style={[
          styles.button,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.record.bg, shadowOpacity: colors.scheme === 'dark' ? 0.5 : 0.28 },
        ]}
      >
        <Icon name="plus" size={size > 64 ? 32 : 28} color={colors.record.fg} strokeWidth={2.2} />
      </PressableScale>
      <RecordMenu open={open} onClose={close} onPick={pick} buttonSize={size} />
    </>
  );
}

/** Opening: the sheet rises in from the Record button. Closing is quicker. */
const OPEN_MS = 280;
const CLOSE_MS = 170;

function RecordMenu({
  open,
  onClose,
  onPick,
  buttonSize,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (key: RecordAction['key']) => void;
  buttonSize: number;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const bottom = Math.max(insets.bottom + 4, 20);
  const isDark = colors.scheme === 'dark';
  // 0 closed, 1 open. The menu stays mounted until it has animated out: a
  // Modal taken away at once would vanish before anything could move.
  const shown = useSharedValue(0);
  const turn = useDerivedValue(() => shown.value * 45);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      shown.value = withTiming(1, { duration: reduced ? 0 : OPEN_MS, easing: EASE_OUT });
    } else if (mounted) {
      shown.value = withTiming(0, { duration: reduced ? 0 : CLOSE_MS, easing: EASE_IN }, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [open, mounted, reduced, shown]);

  // Redraw the moving parts only for a new look; the value carries on.
  const look = colors.scheme;

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Moving value={shown} kind="fade" style={StyleSheet.absoluteFill} contentKey={look}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(16,24,40,0.42)' }]} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      </Moving>

      <Moving
        value={shown}
        kind="reveal"
        accessibilityViewIsModal
        contentKey={look}
        style={[
          styles.sheet,
          {
            bottom: bottom + buttonSize + 12,
            maxHeight: height - (bottom + buttonSize + 12) - insets.top - 12,
            backgroundColor: isDark ? colors.raised : colors.panel,
            shadowOpacity: isDark ? 0.55 : 0.28,
          },
        ]}
      >
        <Text variant="section" accessibilityRole="header" style={styles.title}>
          Record
        </Text>
        {/* One action a row, so every title and line under it fits on one line (the roomier Record menu board, option A). */}
        <ScrollView bounces={false}>
          {ACTIONS.map((a, i) => (
            <View key={a.key}>
              {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.dividerRaised }]} /> : null}
              <PressableScale onPress={() => onPick(a.key)} accessibilityLabel={`${a.title}. ${a.sub}`} scaleTo={0.98} style={styles.row}>
                <View style={[styles.rowIcon, { backgroundColor: colors.dividerRaised }]}>
                  <Icon name={a.icon} size={22} color={colors.ink} />
                </View>
                <View style={styles.rowText}>
                  <Text variant="rowTitle">{a.title}</Text>
                  <Text variant="caption" color="ink2">
                    {a.sub}
                  </Text>
                </View>
              </PressableScale>
            </View>
          ))}
        </ScrollView>
      </Moving>

      {/* The close button sits over the Record button and fades in as the + turns into an x. */}
      <View pointerEvents="box-none" style={[styles.closeRow, { bottom }]}>
        <Moving value={shown} kind="fade" contentKey={look} pointerEvents="box-none">
          <PressableScale
            onPress={onClose}
            accessibilityLabel="Close"
            scaleTo={0.92}
            style={[styles.close, { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2, backgroundColor: isDark ? colors.record.bg : colors.panel }]}
          >
            <Moving value={turn} kind="rotate" contentKey={look}>
              <Icon name="plus" size={28} color={isDark ? colors.record.fg : colors.ink} strokeWidth={2.2} />
            </Moving>
          </PressableScale>
        </Moving>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 24,
    elevation: 12,
  },
  sheet: {
    position: 'absolute',
    left: space.gutter,
    right: space.gutter,
    borderRadius: 28,
    paddingTop: 22,
    paddingHorizontal: 8,
    paddingBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 24 },
    shadowRadius: 60,
    elevation: 24,
    // It grows out of the Record button, at the bottom right.
    transformOrigin: 'right bottom',
  },
  title: { marginHorizontal: 12, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, padding: 12, borderRadius: 16 },
  rowIcon: { width: 44, height: 44, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  // Starts under the words, not the icon: 12 padding + 44 icon + 14 gap.
  divider: { height: 1, marginLeft: 70, marginRight: 12 },
  closeRow: { position: 'absolute', right: 16 },
  close: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 24,
    shadowOpacity: 0.3,
    elevation: 12,
  },
});
