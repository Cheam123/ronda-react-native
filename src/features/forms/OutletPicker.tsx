import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api/client';
import { fetchHome, homeKey, type RoundOutlet } from '../../api/home';
import { fetchOutlets, type OutletRow } from '../../api/outlets';
import { useAuth } from '../../auth/AuthProvider';
import { LoadError } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { ListSkeleton, rowShapes } from '../../components/LoadingSkeletons';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { outletName } from '../../lib/outletCopy';
import { useColors } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

export interface PickedOutlet {
  id: number;
  name: string;
}

const roundNote = (o: RoundOutlet) => (o.visited ? 'visited today' : o.overdue ? 'follow-up overdue' : 'follow-up today');
const place = (o: OutletRow) => [o.city, o.state].filter(Boolean).join(', ');

/**
 * Which outlet a record is about. Outlets on today's round come first, then
 * the rest A to Z; search asks the server, so it finds any outlet the caller
 * may file for (the same ones the server accepts).
 */
export function OutletPicker({ selected, onPick, error, inSheet = false }: { selected: PickedOutlet | null; onPick: (o: PickedOutlet) => void; error?: string; inSheet?: boolean }) {
  const colors = useColors();
  const { role } = useAuth();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  // The round as Today loaded it; refetched only when it has gone stale.
  const home = useQuery({ queryKey: homeKey, queryFn: fetchHome, staleTime: 5 * 60_000 });
  const outlets = useQuery({
    queryKey: ['outlets', 'pick', search],
    queryFn: () => fetchOutlets({ search: search || undefined, sort: undefined }),
    select: (r) => [...r.leads].sort((a, b) => outletName(a).localeCompare(outletName(b))),
  });

  const round = search ? [] : (home.data?.round?.outlets ?? []);
  const onRound = new Set(round.map((o) => o.lead_id));
  const rest = (outlets.data ?? []).filter((o) => !onRound.has(o.id));

  return (
    <View>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={styles.search}>
        <TextField
          inSheet={inSheet}
          value={text}
          onChangeText={setText}
          placeholder="Search your outlets"
          accessibilityLabel="Search your outlets"
          leading={<Icon name="search" size={20} color={colors.muted} strokeWidth={2} />}
        />
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel="Outlet">
        {round.length ? (
          <>
            <Text variant="captionStrong" color="ink2" style={styles.group}>
              On today’s round
            </Text>
            <View style={[styles.list, { backgroundColor: colors.panel, borderColor: colors.line }]}>
              {round.map((o, i) => (
                <Option key={o.lead_id} name={o.name} sub={[o.area?.label, roundNote(o)].filter(Boolean).join(' · ')} chosen={selected?.id === o.lead_id} last={i === round.length - 1} onPress={() => onPick({ id: o.lead_id, name: o.name })} />
              ))}
            </View>
          </>
        ) : null}

        <Text variant="captionStrong" color="ink2" style={styles.group}>
          {search ? 'Outlets found' : role === 'rep' ? (round.length ? 'All your outlets' : 'Your outlets') : 'Outlets'}
        </Text>
        {outlets.isPending ? (
          <ListSkeleton label="Loading outlets" rows={4} shape={rowShapes.form} />
        ) : outlets.isError ? (
          <LoadError message={errorMessage(outlets.error)} onRetry={() => outlets.refetch()} />
        ) : rest.length === 0 ? (
          <Text variant="subhead" color="ink2" style={styles.empty}>
            {search ? `No outlets match “${search}”.` : round.length ? 'Every outlet you have is on today’s round.' : 'You have no outlets yet.'}
          </Text>
        ) : (
          <View style={[styles.list, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            {rest.map((o, i) => {
              const name = outletName(o);
              return <Option key={o.id} name={name} sub={place(o)} chosen={selected?.id === o.id} last={i === rest.length - 1} onPress={() => onPick({ id: o.id, name })} />;
            })}
          </View>
        )}
      </View>
    </View>
  );
}

function Option({ name, sub, chosen, last, onPress }: { name: string; sub: string; chosen: boolean; last: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={sub ? `${name}, ${sub}` : name}
      style={({ pressed }) => [styles.option, !last && { borderBottomWidth: 1, borderBottomColor: colors.divider }, pressed && { backgroundColor: colors.pressed }]}
    >
      <View style={styles.flex}>
        <Text variant="rowTitle">{name}</Text>
        {sub ? (
          <Text variant="caption" color="ink2">
            {sub}
          </Text>
        ) : null}
      </View>
      {chosen ? (
        <View style={[styles.dot, { backgroundColor: colors.ink }]}>
          <Icon name="check" size={14} color={colors.scheme === 'dark' ? colors.ground : '#FFFFFF'} strokeWidth={3.2} />
        </View>
      ) : (
        <View style={[styles.dot, { borderWidth: 2, borderColor: colors.control }]} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  error: { marginTop: 12, marginHorizontal: 20 },
  search: { marginTop: 20, marginHorizontal: space.gutter },
  group: { marginTop: 24, marginBottom: 8, marginHorizontal: 20, fontSize: 14 },
  list: { marginHorizontal: space.gutter, borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingLeft: 18, paddingRight: 16 },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  empty: { marginHorizontal: 20 },
});
