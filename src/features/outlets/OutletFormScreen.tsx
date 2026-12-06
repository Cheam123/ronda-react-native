import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { errorMessage, isApiError, type LocalFile } from '../../api/client';
import { fetchOutlet, fetchOutletOptions, outletKeys, saveOutlet, type GpsStamp, type MapPlace, type OutletDetail } from '../../api/outlets';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { FormSkeleton } from '../../components/LoadingSkeletons';
import { PhotoStrip } from '../../components/PhotoStrip';
import { DetailScreen, useFieldScroll } from '../../components/Screen';
import { SelectField } from '../../components/SelectField';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { haptic } from '../../lib/haptics';
import type { RootScreenProps } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { radius, space } from '../../theme/tokens';
import { OutletLocationField } from './OutletLocationField';

/** Add an outlet, or change one. The server calls it a lead. */
/** Fields that can carry an error, top to bottom, so a failed save shows the first. */
const FIELD_ORDER = ['business_name', 'name', 'seats', 'mobile', 'email', 'address', 'typical_drink_price'];

/** A typical drink price as typed: digits and one decimal point, at most 2 decimals. */
const priceText = (t: string) => t.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').replace(/(\.\d{2})\d+$/, '$1');

export function OutletFormScreen({ route, navigation }: RootScreenProps<'OutletForm'>) {
  const id = route.params?.id;
  const existing = useQuery({ queryKey: outletKeys.detail(id ?? 0), queryFn: () => fetchOutlet(id!), enabled: !!id });

  // Changing an outlet: fill the form once, from the outlet as it loaded.
  if (id && !existing.data) {
    return (
      <DetailScreen modalHeader={{ title: 'Edit outlet', onCancel: () => navigation.goBack() }}>
        <FormSkeleton variant="card" fields={4} label="Loading the outlet" />
      </DetailScreen>
    );
  }
  return <OutletFormBody id={id} initial={existing.data ?? null} navigation={navigation} />;
}

function OutletFormBody({ id, initial: o, navigation }: { id?: number; initial: OutletDetail | null; navigation: RootScreenProps<'OutletForm'>['navigation'] }) {
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: outletKeys.options, queryFn: fetchOutletOptions, staleTime: 30 * 60_000 });

  const [shop, setShop] = useState(o?.business_name ?? '');
  const [company, setCompany] = useState(o?.name ?? '');
  const [mobile, setMobile] = useState(o?.mobile ?? '');
  const [email, setEmail] = useState(o?.email ?? '');
  const [address, setAddress] = useState(o?.address ?? '');
  const [postcode, setPostcode] = useState(o?.postcode ?? '');
  const [stateId, setStateId] = useState<number | null>(o?.state_id ?? null);
  const [cityId, setCityId] = useState<number | null>(o?.city_id ?? null);
  const [category, setCategory] = useState<number | null>(o?.business_category_id ?? null);
  const [source, setSource] = useState<number | null>(o?.lead_source_id ?? null);
  const [size, setSize] = useState<string | null>(o?.size_band ?? null);
  const [seats, setSeats] = useState(o?.seats ? String(o.seats) : '');
  const [segment, setSegment] = useState<string | null>(o?.segment ?? null);
  const initialHalal = o?.is_halal === true ? 'yes' : o?.is_halal === false ? 'no' : null;
  const [halal, setHalal] = useState<string | null>(initialHalal);
  const [mainCustomers, setMainCustomers] = useState<string[]>(o?.main_customers ?? []);
  const [bestSellers, setBestSellers] = useState<string[]>(o?.best_selling_kinds ?? []);
  const [goals, setGoals] = useState<string[]>(o?.improvement_goals ?? []);
  const initialPrice = o?.typical_drink_price != null ? String(o.typical_drink_price) : '';
  const [price, setPrice] = useState(initialPrice);
  const [customerId, setCustomerId] = useState(o?.customer_id ?? '');
  const [remark, setRemark] = useState(o?.remarks ?? '');
  const [stamp, setStamp] = useState<GpsStamp | null | undefined>(undefined);
  const [photos, setPhotos] = useState<LocalFile[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const scroll = useFieldScroll();
  // Anything changed from the outlet as it loaded (or from empty, for a new one).
  const changed =
    shop !== (o?.business_name ?? '') ||
    company !== (o?.name ?? '') ||
    mobile !== (o?.mobile ?? '') ||
    email !== (o?.email ?? '') ||
    address !== (o?.address ?? '') ||
    postcode !== (o?.postcode ?? '') ||
    remark !== (o?.remarks ?? '') ||
    customerId !== (o?.customer_id ?? '') ||
    seats !== (o?.seats ? String(o.seats) : '') ||
    halal !== initialHalal ||
    mainCustomers.join(',') !== (o?.main_customers ?? []).join(',') ||
    bestSellers.join(',') !== (o?.best_selling_kinds ?? []).join(',') ||
    goals.join(',') !== (o?.improvement_goals ?? []).join(',') ||
    price !== initialPrice ||
    stamp !== undefined ||
    photos.length > 0;
  const allowLeave = useConfirmLeave(changed, { title: id ? 'Discard your changes?' : 'Discard this outlet?', keep: 'Keep editing' });

  const save = useMutation({
    mutationFn: () =>
      saveOutlet({
        id,
        name: company.trim() || shop.trim(),
        business_name: shop.trim() || null,
        mobile: mobile.trim(),
        email: email.trim() || null,
        address: address.trim() || null,
        postcode: postcode.trim() || null,
        state_id: stateId,
        city_id: cityId,
        businesscat: category,
        leadsource: source,
        size_band: size,
        seats: seats ? Number(seats) : null,
        segment,
        is_halal: halal === 'yes' ? true : halal === 'no' ? false : null,
        main_customers: mainCustomers,
        best_selling_kinds: bestSellers,
        improvement_goals: goals,
        typical_drink_price: price ? Number(price) : null,
        customer_id: customerId.trim() || null,
        remark: remark.trim() || null,
        // Only send a stamp when one was taken; leaving it out keeps the saved one.
        ...(stamp !== undefined ? { gps: stamp } : {}),
        files: photos,
      }),
    onSuccess: ({ id: savedId }) => {
      haptic.success();
      queryClient.invalidateQueries({ queryKey: outletKeys.all });
      allowLeave();
      if (id) navigation.goBack();
      else navigation.replace('Outlet', { id: savedId, name: shop.trim() || company.trim() });
    },
    onError: (e) => {
      haptic.error();
      if (isApiError(e) && Object.keys(e.fieldErrors).length) {
        const map: Record<string, string> = {};
        for (const [k, v] of Object.entries(e.fieldErrors)) map[k] = v[0];
        setErrors(map);
        scroll.show(FIELD_ORDER.filter((k) => map[k]));
      }
      Alert.alert(id ? 'We could not save the outlet' : 'We could not add the outlet', errorMessage(e));
    },
  });

  const submit = () => {
    const next: Record<string, string> = {};
    if (!shop.trim() && !company.trim()) next.business_name = 'Enter the shop name.';
    if (!mobile.trim()) next.mobile = 'Enter a mobile number.';
    else if (mobile.replace(/\D/g, '').length < 8) next.mobile = 'Check the mobile number.';
    if (price && !(Number(price) >= 1 && Number(price) <= 100)) next.typical_drink_price = 'Enter a price between RM 1 and RM 100.';
    setErrors(next);
    if (Object.keys(next).length) {
      haptic.error();
      scroll.show(FIELD_ORDER.filter((k) => next[k]));
      return;
    }
    save.mutate();
  };

  /** The address found at the map pin: fills empty fields, and asks before replacing what is typed. */
  const applyPlace = (place: MapPlace) => {
    const pc = (place.postcode ?? '').replace(/\D/g, '').slice(0, 5);
    const fill = (replace: boolean) => {
      if (place.address && (replace || !address.trim())) setAddress(place.address.slice(0, 500));
      if (pc && (replace || !postcode.trim())) setPostcode(pc);
      if (place.state_id && (replace || !stateId)) {
        setStateId(place.state_id);
        setCityId(place.city_id ?? null);
      } else if (place.city_id && stateId === place.state_id && (replace || !cityId)) {
        setCityId(place.city_id);
      }
    };
    const differs =
      (!!place.address && !!address.trim() && address.trim() !== place.address) ||
      (!!pc && !!postcode.trim() && postcode.trim() !== pc) ||
      (!!place.state_id && !!stateId && stateId !== place.state_id);
    fill(false);
    if (differs) {
      Alert.alert('Use the address at the pin?', place.address ?? '', [
        { text: 'Keep what I typed', style: 'cancel' },
        { text: 'Use it', onPress: () => fill(true) },
      ]);
    }
  };

  const opts = options.data;
  const cities = (opts?.cities ?? []).filter((c) => !stateId || !c.state_id || c.state_id === stateId);
  const savedStamp = o?.location ?? null;
  const shownStamp = stamp === undefined ? savedStamp : stamp;

  return (
    <DetailScreen
      keyboard
      fieldScroll={scroll}
      modalHeader={{ title: id ? 'Edit outlet' : 'Add an outlet', onCancel: () => navigation.goBack() }}
      bottomBar={<Button label={id ? 'Save changes' : 'Add outlet'} loading={save.isPending} style={styles.flex} onPress={submit} />}
    >
      <Text variant="label" color="ink2" style={styles.section} accessibilityRole="header">
        The outlet
      </Text>
      <Card padded style={styles.card}>
        <View {...scroll.anchor('business_name')}>
          <TextField label="Shop name" value={shop} onChangeText={setShop} error={errors.business_name} placeholder="For example: Daily Grind SS2" />
        </View>
        <View {...scroll.anchor('name')}>
          <TextField label="Company" optional value={company} onChangeText={setCompany} error={errors.name} placeholder="The registered company name" />
        </View>
        <SelectField
          label="Type"
          optional
          value={category}
          onChange={setCategory}
          options={(opts?.business_category ?? []).map((o) => ({ value: Number(o.value), label: o.label }))}
          searchable
        />
        {/* One field a row: side by side, a size band like "Medium (30–60 seats)" wrapped and the labels crowded. */}
        <SelectField label="Size" optional value={size} onChange={setSize} options={(opts?.size_bands ?? []).map((o) => ({ value: String(o.value), label: o.label }))} />
        <View {...scroll.anchor('seats')}>
          <TextField label="Seats" optional value={seats} onChangeText={(t) => setSeats(t.replace(/\D/g, ''))} keyboardType="number-pad" error={errors.seats} />
        </View>
        <SelectField label="Price level" optional value={segment} onChange={setSegment} options={(opts?.segments ?? []).map((o) => ({ value: String(o.value), label: o.label }))} />
        <SelectField
          label="Only stocks halal products?"
          optional
          value={halal}
          onChange={setHalal}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ]}
          hint="Leave it empty if you don't know."
        />
        <TextField label="Customer ID" optional mono value={customerId} onChangeText={setCustomerId} autoCapitalize="characters" hint="Leave empty for a prospect." />
      </Card>

      <Text variant="label" color="ink2" style={styles.section} accessibilityRole="header">
        Contact
      </Text>
      <Card padded style={styles.card}>
        <View {...scroll.anchor('mobile')}>
          <TextField label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" error={errors.mobile} placeholder="012 345 6789" maxLength={15} />
        </View>
        <View {...scroll.anchor('email')}>
          <TextField label="Email" optional value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
        </View>
      </Card>

      <Text variant="label" color="ink2" style={styles.section} accessibilityRole="header">
        Where
      </Text>
      <Card padded style={styles.card}>
        <OutletLocationField
          stamp={shownStamp}
          mapFrame={opts?.map_frame ?? null}
          canSearch={!!opts?.map_search}
          onChange={setStamp}
          onPlace={applyPlace}
        />
        <View {...scroll.anchor('address')}>
          <TextField label="Address" optional value={address} onChangeText={setAddress} multiline error={errors.address} />
        </View>
        <TextField label="Postcode" optional value={postcode} onChangeText={setPostcode} keyboardType="number-pad" />
        <SelectField
          label="State"
          optional
          searchable
          value={stateId}
          onChange={(v) => {
            setStateId(v);
            setCityId(null);
          }}
          options={(opts?.states ?? []).map((o) => ({ value: Number(o.value), label: o.label }))}
        />
        <SelectField label="City" optional searchable value={cityId} onChange={setCityId} options={cities.map((o) => ({ value: Number(o.value), label: o.label }))} />
      </Card>

      <Text variant="label" color="ink2" style={styles.section} accessibilityRole="header">
        What the outlet needs
      </Text>
      <Text variant="footnote" color="ink2" style={styles.sectionNote}>
        What the owner tells you. Product suggestions use it. Leave anything you don’t know empty.
      </Text>
      <Card padded style={styles.card}>
        <SelectField<string>
          label="Main customers"
          optional
          multiple
          value={mainCustomers}
          onChange={(next) => setMainCustomers(next)}
          options={(opts?.customer_groups ?? []).map((o) => ({ value: String(o.value), label: o.label }))}
          hint="Who mostly buys here. Pick as many as apply."
        />
        <SelectField<string>
          label="Their best-selling drinks"
          optional
          multiple
          value={bestSellers}
          onChange={(next) => setBestSellers(next)}
          options={(opts?.drink_kinds ?? []).map((o) => ({ value: String(o.value), label: o.label }))}
          hint="The kinds of drink that sell most here."
        />
        <SelectField<string>
          label="What they want to improve"
          optional
          multiple
          value={goals}
          onChange={(next) => setGoals(next)}
          options={(opts?.goals ?? []).map((o) => ({ value: String(o.value), label: o.label }))}
          hint="Pick everything the owner mentions."
        />
        <View {...scroll.anchor('typical_drink_price')}>
          <TextField
            label="Typical drink price"
            optional
            value={price}
            onChangeText={(t) => setPrice(priceText(t))}
            keyboardType="decimal-pad"
            error={errors.typical_drink_price}
            hint="What a usual drink costs here."
            leading={
              <Text variant="body" color="ink2">
                RM
              </Text>
            }
            maxLength={6}
          />
        </View>
      </Card>

      <Text variant="label" color="ink2" style={styles.section} accessibilityRole="header">
        More
      </Text>
      <Card padded style={styles.card}>
        <SelectField label="How we found them" optional value={source} onChange={setSource} options={(opts?.lead_source ?? []).map((o) => ({ value: Number(o.value), label: o.label }))} />
        <TextField label="Remark" optional value={remark} onChangeText={setRemark} multiline />
        <View style={styles.gap}>
          <Text variant="captionStrong" color="body">
            Photos and files{' '}
            <Text variant="caption" color="muted">
              (optional)
            </Text>
          </Text>
          <PhotoStrip photos={photos} onChange={setPhotos} />
        </View>
      </Card>
    </DetailScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  section: { marginTop: 22, marginBottom: 8, marginHorizontal: 20 },
  sectionNote: { marginTop: -4, marginBottom: 10, marginHorizontal: 20 },
  card: { marginHorizontal: space.gutter, borderRadius: radius.card, gap: 16 },
  gap: { gap: 8 },
});
