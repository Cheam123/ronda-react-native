import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeOutUp, SlideInUp } from 'react-native-reanimated';
import { GLIDE } from '../../motion/curves';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '../../api/client';
import { homeKey } from '../../api/home';
import {
  fetchOutlet,
  fetchOutletOrders,
  fetchProducts,
  outletKeys,
  productKeys,
  recordOrder,
  type Product,
} from '../../api/outlets';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Card, ListRow } from '../../components/Card';
import { Tag } from '../../components/Chips';
import { ListSkeleton, Skeleton, TextBone, rowShapes } from '../../components/LoadingSkeletons';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/Pressable';
import { BottomBar, DetailScreen } from '../../components/Screen';
import { Sheet, type SheetHandle } from '../../components/Sheet';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { formatDate, formatDayMonth, formatMoney, plural, quantityLabel } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { outletName } from '../../lib/outletCopy';
import type { RootScreenProps } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { useColors } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';
import { fonts } from '../../theme/type';

interface Line {
  product: Product;
  qty: number;
  suggested: boolean;
  /** The suggested quantity, for the "Use 8 kg" tip. */
  tip: number | null;
  /** The product suggestion it was started from, kept on the saved line. */
  suggestionId: number | null;
}

/** Record an order: repeat the last one, add the suggested products, or pick products. */
export function RecordOrderScreen({ route, navigation }: RootScreenProps<'RecordOrder'>) {
  const { outletId, suggested: suggestedLines, fromVisit } = route.params ?? {};
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [remark, setRemark] = useState('');
  const [showToast, setShowToast] = useState(!!fromVisit);
  const picker = useRef<SheetHandle>(null);
  const seeded = useRef(false);

  const outlet = useQuery({ queryKey: outletKeys.detail(outletId ?? 0), queryFn: () => fetchOutlet(outletId!), enabled: !!outletId });
  const products = useQuery({ queryKey: productKeys.all, queryFn: fetchProducts, staleTime: 10 * 60_000 });
  const orders = useQuery({ queryKey: outletKeys.orders(outletId ?? 0), queryFn: () => fetchOutletOrders(outletId!), enabled: !!outletId });

  const lastOrder = (orders.data ?? []).find((o) => o.status !== 'cancelled');
  // The products a suggestion asked for, and how much of each.
  const recByProduct = useMemo(
    () => new Map<number, { recommended_qty: number | null; suggestionId: number | null }>((suggestedLines ?? []).map((s) => [s.productId, { recommended_qty: s.quantity, suggestionId: s.suggestionId ?? null }])),
    [suggestedLines],
  );
  // What this outlet ordered before, by how many orders each product was on: the picker starts with these.
  const boughtBefore = useMemo(() => {
    const times = new Map<number, number>();
    for (const o of orders.data ?? []) {
      if (o.status === 'cancelled') continue;
      for (const id of new Set(o.lines.map((l) => l.product_id))) times.set(id, (times.get(id) ?? 0) + 1);
    }
    return times;
  }, [orders.data]);
  const currency = products.data?.currency ?? 'RM';

  // Products from a suggestion arrive pre-filled at the suggested quantity.
  useEffect(() => {
    if (seeded.current || !products.data || !suggestedLines?.length) return;
    seeded.current = true;
    const byId = new Map(products.data.products.map((p) => [p.id, p]));
    setLines(
      suggestedLines
        .map((s): Line | null => {
          const p = byId.get(s.productId);
          return p ? { product: p, qty: Math.max(1, Math.round(s.quantity ?? 1)), suggested: true, tip: s.quantity, suggestionId: s.suggestionId ?? null } : null;
        })
        .filter((l): l is Line => !!l),
    );
  }, [products.data, suggestedLines]);

  useEffect(() => {
    if (!showToast) return;
    const t = setTimeout(() => setShowToast(false), 3500);
    return () => clearTimeout(t);
  }, [showToast]);

  const repeatLast = () => {
    if (!lastOrder || !products.data) return;
    haptic.selection();
    const byId = new Map(products.data.products.map((p) => [p.id, p]));
    setLines((current) => {
      const next = [...current];
      for (const l of lastOrder.lines) {
        const p = byId.get(l.product_id);
        if (!p) continue;
        const at = next.findIndex((x) => x.product.id === p.id);
        const rec = recByProduct.get(p.id);
        if (at >= 0) next[at] = { ...next[at], qty: l.quantity };
        else next.push({ product: p, qty: l.quantity, suggested: !!rec, tip: rec?.recommended_qty ?? null, suggestionId: rec?.suggestionId ?? null });
      }
      return next;
    });
  };

  const addProduct = (p: Product) => {
    haptic.selection();
    picker.current?.close();
    setLines((current) => {
      if (current.some((l) => l.product.id === p.id)) return current.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l));
      const rec = recByProduct.get(p.id);
      return [...current, { product: p, qty: 1, suggested: !!rec, tip: rec?.recommended_qty ?? null, suggestionId: rec?.suggestionId ?? null }];
    });
  };

  const setQty = (pid: number, qty: number) => {
    haptic.selection();
    setLines((current) => current.map((l) => (l.product.id === pid ? { ...l, qty: Math.max(0, Math.round(qty * 100) / 100) } : l)));
  };

  const active = lines.filter((l) => l.qty > 0);
  const total = active.reduce((sum, l) => sum + l.qty * l.product.unit_price, 0);
  const allowLeave = useConfirmLeave(active.length > 0 || !!remark.trim(), { title: 'Discard this order?', keep: 'Keep editing' });

  const send = useMutation({
    mutationFn: () => recordOrder(outletId!, active.map((l) => ({ product_id: l.product.id, quantity: l.qty, suggested: l.suggested, suggestion_id: l.suggestionId })), remark.trim() || null),
    onSuccess: (order) => {
      queryClient.invalidateQueries({ queryKey: outletKeys.all });
      queryClient.invalidateQueries({ queryKey: homeKey });
      allowLeave();
      navigation.replace('OrderSent', {
        outletId: outletId!,
        outletName: outlet.data ? outletName(outlet.data) : 'the outlet',
        orderNo: order.order_no,
        orderedAt: new Date().toISOString(),
        total: order.total_amount,
        lines: order.lines.length,
      });
    },
    onError: (e) => {
      haptic.error();
      Alert.alert('We could not send the order', errorMessage(e));
    },
  });

  const confirmSend = () => {
    if (!outletId) {
      navigation.navigate('PickOutlet', { purpose: 'order' });
      return;
    }
    if (!active.length) {
      haptic.error();
      Alert.alert('Add a product first', 'Choose at least one product and a quantity.');
      return;
    }
    send.mutate();
  };

  return (
    <View style={styles.fill}>
      <DetailScreen keyboard modalHeader={{ title: 'Record an order', onCancel: () => navigation.goBack() }} contentStyle={{ paddingBottom: 190 + insets.bottom }}>
        <Card style={styles.block}>
          <View style={styles.outletRow}>
            {outlet.data ? <Avatar name={outletName(outlet.data)} size={40} shape="tile" /> : <View style={[styles.emptyTile, { backgroundColor: colors.divider }]} />}
            <View style={styles.flex}>
              {!outlet.data && outletId ? (
                <Skeleton label="Loading the outlet">
                  <TextBone variant="bodyStrong" width={150} />
                </Skeleton>
              ) : (
                <Text variant="bodyStrong">{outlet.data ? outletName(outlet.data) : 'Choose an outlet'}</Text>
              )}
              <Text variant="footnote" color="ink2">
                Order date {formatDate(new Date())}
              </Text>
            </View>
            {!outletId ? (
              <PressableScale onPress={() => navigation.navigate('PickOutlet', { purpose: 'order' })} accessibilityRole="button" accessibilityLabel="Choose an outlet" style={styles.small}>
                <Text variant="captionStrong" color="link" style={styles.linkText}>
                  Choose
                </Text>
              </PressableScale>
            ) : null}
          </View>
          {lastOrder ? (
            <>
              <View style={[styles.divider, { backgroundColor: colors.divider }]} />
              <ListRow onPress={repeatLast} divider={false} accessibilityLabel={`Repeat last order, ${formatDayMonth(lastOrder.order_date)}, ${formatMoney(lastOrder.total_amount, currency)}`}>
                <Icon name="refresh" size={20} color={colors.link} />
                <Text variant="captionStrong" color="link" style={[styles.flex, styles.linkText]}>
                  Repeat last order
                </Text>
                <Text variant="caption" color="ink2">
                  {formatDayMonth(lastOrder.order_date)} · {formatMoney(lastOrder.total_amount, currency)}
                </Text>
              </ListRow>
            </>
          ) : null}
        </Card>

        <View style={styles.headRow}>
          <Text variant="label" color="ink2" accessibilityRole="header">
            Products
          </Text>
          {/* "product", as the total under the list says: "line" is the office's word, not the rep's. */}
          <Text variant="label" color="ink2" style={styles.light}>
            {plural(active.length, 'product')}
          </Text>
        </View>
        <Card style={styles.linesCard}>
          <View>
            {lines.map((l) => (
              <OrderLineRow key={l.product.id} line={l} currency={currency} onQty={(q) => setQty(l.product.id, q)} />
            ))}
            <ListRow onPress={() => picker.current?.open()} divider={false} accessibilityLabel="Add a product">
              <Icon name="plus" size={20} color={colors.link} strokeWidth={2.4} />
              <Text variant="captionStrong" color="link" style={styles.linkText}>
                Add a product
              </Text>
            </ListRow>
          </View>
        </Card>

        <View style={styles.remark}>
          <TextField label="Remark" optional value={remark} onChangeText={setRemark} multiline placeholder="Delivery notes for the office" />
        </View>
      </DetailScreen>

      <BottomBar>
        <View style={styles.flex}>
          <View style={styles.totalRow}>
            <Text variant="subhead" color="ink2">
              {plural(active.length, 'product')}
            </Text>
            <Text variant="title2" style={styles.total}>
              {formatMoney(total, currency)}
            </Text>
          </View>
          {/* The label says what a tap does: with no outlet yet, it opens the outlet list instead of sending. */}
          <Button label={outletId ? 'Send order' : 'Choose the outlet'} loading={send.isPending} onPress={confirmSend} />
        </View>
      </BottomBar>

      {showToast ? (
        <Animated.View entering={SlideInUp.springify(GLIDE.duration).dampingRatio(GLIDE.dampingRatio)} exiting={FadeOutUp} style={[styles.toast, { top: insets.top + 8, backgroundColor: colors.toast.bg }]} accessibilityRole="alert">
          <View style={[styles.toastTick, { backgroundColor: '#17B26A' }]}>
            <Icon name="check" size={15} color="#FFFFFF" strokeWidth={3} />
          </View>
          <Text variant="bodyStrong" color={colors.toast.fg} style={styles.toastText}>
            Visit submitted. Good work!
          </Text>
        </Animated.View>
      ) : null}

      <ProductPicker
        ref={picker}
        products={products.data?.products ?? []}
        loading={products.isPending}
        suggestedIds={new Set(recByProduct.keys())}
        boughtBefore={boughtBefore}
        onPick={addProduct}
        currency={currency}
      />
    </View>
  );
}

function OrderLineRow({ line, currency, onQty }: { line: Line; currency: string; onQty: (q: number) => void }) {
  const colors = useColors();
  const p = line.product;
  const unitLabel = p.unit;
  return (
    <View style={[styles.line, { borderBottomColor: colors.divider }]}>
      {/* The name has the full width; the amount and its total sit on their own row under it.
          Beside a 162 pt stepper, a name like "Monin Caramel Syrup 700ml" had 140 pt and broke into three lines. */}
      <Text variant="bodyStrong">{p.name}</Text>
      <Text variant="footnote" color="ink2">
        {formatMoney(p.unit_price, currency)} a {p.unit}
      </Text>
      {line.suggested ? (
        <View style={styles.tagGap}>
          <Tag size="small" text="Suggested" ink={colors.tones.suggest.ink} bg={colors.tones.suggest.tile} />
        </View>
      ) : null}
      <View style={styles.lineBottom}>
        <Text variant="subhead" style={[styles.flex, styles.lineTotal]}>
          {formatMoney(line.qty * p.unit_price, currency)}
        </Text>
        <View style={[styles.stepper, { backgroundColor: colors.scheme === 'dark' ? colors.raised : colors.divider }]}>
          <PressableScale onPress={() => onQty(line.qty - 1)} accessibilityLabel={line.qty <= 1 ? `Remove ${p.name}` : `One less ${p.name}`} style={styles.step} hitSlop={4}>
            <Icon name={line.qty <= 1 ? 'trash' : 'minus'} size={18} color={colors.ink} strokeWidth={2.4} />
          </PressableScale>
          <QtyField qty={line.qty} unit={unitLabel} name={p.name} onQty={onQty} />
          <PressableScale onPress={() => onQty(line.qty + 1)} accessibilityLabel={`One more ${p.name}`} style={styles.step} hitSlop={4}>
            <Icon name="plus" size={18} color={colors.ink} strokeWidth={2.4} />
          </PressableScale>
        </View>
      </View>
      {line.tip && line.qty < line.tip ? (
        <View style={[styles.tip, { backgroundColor: colors.brandTint }]}>
          <Text variant="footnote" color={colors.brandInk} style={styles.flex}>
            The suggestion starts at {line.tip} {p.unit} a month.
          </Text>
          <PressableScale onPress={() => onQty(line.tip!)} accessibilityRole="button" style={[styles.tipButton, { backgroundColor: colors.panel }]}>
            <Text variant="label" color={colors.brandInk}>
              Use {line.tip} {p.unit}
            </Text>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The amount between − and +. Tap it to type a number, so 48 cans is one
 * entry, not 47 taps. Empty or not a number keeps the old amount; 0 takes
 * the product off, as − does.
 */
function QtyField({ qty, unit, name, onQty }: { qty: number; unit: string; name: string; onQty: (q: number) => void }) {
  const colors = useColors();
  const [draft, setDraft] = useState<string | null>(null);
  const label = quantityLabel(qty, unit);

  if (draft === null) {
    return (
      <Pressable
        onPress={() => setDraft(String(qty))}
        accessibilityRole="button"
        accessibilityLabel={`${label} of ${name}`}
        accessibilityHint="Type a quantity"
        hitSlop={2}
        style={({ pressed }) => [styles.qtyTap, pressed && { opacity: 0.5 }]}
      >
        <Text variant="captionStrong" align="center" style={styles.qty}>
          {label}
        </Text>
      </Pressable>
    );
  }

  const done = () => {
    const n = Number(draft.replace(',', '.'));
    if (draft.trim() && Number.isFinite(n) && n >= 0 && n !== qty) onQty(n);
    setDraft(null);
  };
  const typed = Number(draft.replace(',', '.'));
  return (
    <View style={[styles.qtyTap, styles.qtyEditing]}>
      <TextInput
        autoFocus
        selectTextOnFocus
        value={draft}
        onChangeText={(t) => setDraft(t.replace(/[^\d.,]/g, ''))}
        // Done on the keyboard blurs a one-line field, so this one handler covers both.
        onBlur={done}
        keyboardType="decimal-pad"
        returnKeyType="done"
        maxLength={7}
        accessibilityLabel={`Quantity of ${name}`}
        selectionColor={colors.brand}
        style={[styles.qtyInput, { color: colors.ink }]}
      />
      {/* The unit stays in view while typing, in the form the number needs. */}
      <Text variant="captionStrong" style={styles.qtyUnit}>
        {quantityLabel(Number.isFinite(typed) ? typed : qty, unit).replace(/^\S+\s/, '')}
      </Text>
    </View>
  );
}

interface PickerProps {
  products: Product[];
  loading: boolean;
  suggestedIds: Set<number>;
  /** Products this outlet ordered before, by how many orders each was on. */
  boughtBefore: Map<number, number>;
  onPick: (p: Product) => void;
  currency: string;
}

const ProductPicker = forwardRef<SheetHandle, PickerProps>(
  function ProductPicker({ products, loading, suggestedIds, boughtBefore, onPick, currency }, ref) {
    const colors = useColors();
    const [query, setQuery] = useState('');
    const q = query.trim().toLowerCase();
    // Before a search, what the outlet bought before comes first, most often first (as the web's picker).
    const before = q ? [] : products.filter((p) => boughtBefore.has(p.id)).sort((a, b) => boughtBefore.get(b.id)! - boughtBefore.get(a.id)!);
    const shown = products
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      .filter((p) => q || !boughtBefore.has(p.id))
      .sort((a, b) => Number(suggestedIds.has(b.id)) - Number(suggestedIds.has(a.id)));
    const sub = (p: Product) => `${formatMoney(p.unit_price, currency)} a ${p.unit}`;
    const row = (p: Product, times?: number) => (
      <ListRow key={p.id} onPress={() => onPick(p)} accessibilityLabel={`${p.name}, ${times ? `ordered ${plural(times, 'time')}, ` : ''}${sub(p)}`} style={styles.pickRow}>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{p.name}</Text>
          <Text variant="footnote" color="ink2">
            {times ? (
              `Ordered ${plural(times, 'time')} · ${sub(p)}`
            ) : (
              <>
                <Text variant="mono" color="ink2" style={styles.sku}>
                  {p.sku}
                </Text>
                {` · ${sub(p)}`}
              </>
            )}
          </Text>
        </View>
        {suggestedIds.has(p.id) ? <Tag size="small" text="Suggested" ink={colors.tones.suggest.ink} bg={colors.tones.suggest.tile} /> : null}
      </ListRow>
    );
    return (
      <Sheet ref={ref} title="Add a product" snapPoints={['70%', '92%']} onDismiss={() => setQuery('')}>
        <View style={styles.pickerSearch}>
          <TextField
            inSheet
            value={query}
            onChangeText={setQuery}
            placeholder="Search name or SKU"
            accessibilityLabel="Search products"
            leading={<Icon name="search" size={20} color={colors.muted} strokeWidth={2} />}
          />
        </View>
        {loading ? <ListSkeleton label="Loading products" rows={4} shape={rowShapes.product} bare /> : null}
        {before.length ? (
          <>
            <Text variant="label" color="ink2" accessibilityRole="header" style={styles.pickGroup}>
              Bought before
            </Text>
            {before.map((p) => row(p, boughtBefore.get(p.id)))}
            {shown.length ? (
              <Text variant="label" color="ink2" accessibilityRole="header" style={styles.pickGroup}>
                Other products
              </Text>
            ) : null}
          </>
        ) : null}
        {shown.map((p) => row(p))}
        {!loading && q && shown.length === 0 ? (
          <Text variant="subhead" color="ink2" style={styles.noMatch}>
            No products match “{query}”.
          </Text>
        ) : null}
      </Sheet>
    );
  },
);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  block: { marginTop: 8, marginHorizontal: space.gutter, borderRadius: radius.card },
  outletRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  emptyTile: { width: 40, height: 40, borderRadius: 12 },
  small: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  divider: { height: 1, marginLeft: 16 },
  linkText: { fontSize: 15 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 22, marginBottom: 8, marginHorizontal: 20 },
  light: { fontFamily: fonts.regular },
  line: { paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1 },
  tagGap: { marginTop: 6, flexDirection: 'row' },
  lineBottom: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: 40, borderRadius: 12 },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // Wide enough for "12 bottles" or "24 litre", so the steppers in the list line up.
  qty: { minWidth: 74, fontSize: 15 },
  // As tall as the − and + targets, so the amount is as easy to hit.
  qtyTap: { minHeight: 44, justifyContent: 'center' },
  qtyEditing: { minWidth: 74, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  qtyInput: { minWidth: 24, minHeight: 44, padding: 0, includeFontPadding: false, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 15 },
  qtyUnit: { fontSize: 15 },
  lineTotal: { fontFamily: fonts.semibold },
  tip: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, borderRadius: 12 },
  tipButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 9, justifyContent: 'center' },
  linesCard: { marginHorizontal: space.gutter, borderRadius: radius.card },
  remark: { marginTop: 22, marginHorizontal: space.gutter },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 },
  total: { fontSize: 24, lineHeight: 28 },
  toast: {
    position: 'absolute',
    left: space.gutter,
    right: space.gutter,
    minHeight: 52,
    borderRadius: radius.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    shadowColor: '#101828',
    shadowOpacity: 0.3,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  toastTick: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  toastText: { fontSize: 15 },
  pickerSearch: { marginTop: 12, marginBottom: 6 },
  pickRow: { paddingHorizontal: 0 },
  pickGroup: { marginTop: 16, marginBottom: 2 },
  sku: { fontSize: 12 },
  noMatch: { marginTop: 12 },
});
