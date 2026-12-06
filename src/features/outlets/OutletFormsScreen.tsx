import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api/client';
import { fetchForms, fetchOutletRecords, formKeys, type FormListItem } from '../../api/forms';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState, LoadError } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { ListSkeleton, rowShapes } from '../../components/LoadingSkeletons';
import { DetailScreen } from '../../components/Screen';
import { Sheet, type SheetHandle } from '../../components/Sheet';
import { Text } from '../../components/Text';
import { failedToLoad } from '../../lib/query';
import type { RootScreenProps } from '../../navigation/types';
import { useColors } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';
import { RecordRowItem } from '../forms/RecordsScreen';

/** The records about one outlet that I can see, newest first, and Fill a form (the web outlet page's Forms tab). */
export function OutletFormsScreen({ route, navigation }: RootScreenProps<'OutletForms'>) {
  const { id, name } = route.params;
  const colors = useColors();
  const sheet = useRef<SheetHandle>(null);
  const outletName = name ?? 'this outlet';

  const records = useQuery({ queryKey: formKeys.outletRecords(id), queryFn: () => fetchOutletRecords(id) });
  // Start's own list (forms I may send); only those that ask for an outlet belong here.
  const forms = useQuery({ queryKey: formKeys.list(''), queryFn: () => fetchForms(''), select: (r) => r.forms.filter((f) => f.asks_outlet) });
  const outletForms = forms.data ?? [];
  const list = records.data ?? [];

  const fill = (f: FormListItem) => {
    sheet.current?.close();
    navigation.navigate('FillForm', { formId: f.id, outlet: { id, name: outletName } });
  };
  // With one such form there is nothing to choose: it opens straight away.
  const start = () => (outletForms.length === 1 ? fill(outletForms[0]) : sheet.current?.open());

  return (
    <DetailScreen
      backLabel={name ?? 'Outlet'}
      onRefresh={() => Promise.all([records.refetch(), forms.refetch()])}
      bottomBar={
        outletForms.length > 0 ? (
          <Button label="Fill a form" icon={<Icon name="plus" size={20} color={colors.primary.fg} strokeWidth={2.2} />} style={styles.flex} onPress={start} />
        ) : undefined
      }
    >
      <Text variant="title" accessibilityRole="header" style={styles.title}>
        Forms
      </Text>
      <Text variant="body" color="ink2" style={styles.lede}>
        Records about this outlet, newest first.
      </Text>

      {records.isPending ? (
        <ListSkeleton label="Loading records" shape={rowShapes.record} style={styles.first} />
      ) : failedToLoad(records) ? (
        <View style={styles.block}>
          <LoadError message={errorMessage(records.error)} onRetry={() => records.refetch()} />
        </View>
      ) : list.length === 0 ? (
        <View style={styles.block}>
          <EmptyState
            icon="records"
            title="No records about this outlet yet"
            body={outletForms.length ? 'Fill a form and it is filed here.' : 'Forms that ask which outlet they are about are filed here.'}
          />
        </View>
      ) : (
        <>
          <Card style={[styles.card, styles.first]}>
            {list.map((r, i) => (
              <RecordRowItem key={r.id} row={r} last={i === list.length - 1} showOutlet={false} onPress={() => navigation.navigate('Record', { id: r.id, title: r.title })} />
            ))}
          </Card>
          <Text variant="caption" color="ink2" style={styles.note}>
            Only records you can see are listed.
          </Text>
        </>
      )}

      <Sheet ref={sheet} title="Fill a form" subtitle={`About ${outletName}`} fit>
        <View style={styles.sheetList}>
          {outletForms.map((f, i) => (
            <Pressable
              key={f.id}
              onPress={() => fill(f)}
              accessibilityRole="button"
              accessibilityLabel={f.group ? `${f.name}, ${f.group.name}` : f.name}
              style={({ pressed }) => [styles.formRow, i < outletForms.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.dividerRaised }, pressed && { backgroundColor: colors.pressedRaised }]}
            >
              <View style={[styles.formIcon, { backgroundColor: colors.dividerRaised }]}>
                <Icon name="forms" size={22} color={colors.ink2} />
              </View>
              <View style={styles.flex}>
                <Text variant="rowTitle">{f.name}</Text>
                {f.group ? (
                  <Text variant="caption" color="ink2">
                    {f.group.name}
                  </Text>
                ) : null}
              </View>
              <Icon name="chevronRight" size={20} color={colors.chevron} strokeWidth={2.2} />
            </Pressable>
          ))}
          <Text variant="caption" color="ink2" style={styles.sheetNote}>
            Only forms that ask which outlet they are about are listed. The rest are on the Forms tab.
          </Text>
        </View>
      </Sheet>
    </DetailScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: { marginHorizontal: 20, marginTop: 8 },
  lede: { marginHorizontal: 20, marginTop: 4 },
  block: { marginTop: 20 },
  first: { marginTop: 20 },
  card: { marginHorizontal: space.gutter },
  note: { marginTop: 14, marginHorizontal: 20 },
  sheetList: { marginTop: 8 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 8, paddingLeft: 4, paddingRight: 6 },
  formIcon: { width: 40, height: 40, borderRadius: radius.inner, alignItems: 'center', justifyContent: 'center' },
  sheetNote: { marginTop: 12, marginBottom: 8 },
});
