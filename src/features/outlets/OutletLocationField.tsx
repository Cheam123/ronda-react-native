import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { errorMessage } from "../../api/client";
import {
  fetchPlace,
  fetchPlaceAt,
  searchPlaces,
  type GpsStamp,
  type MapPlace,
  type PlaceSuggestion,
} from "../../api/outlets";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { PressableScale } from "../../components/Pressable";
import { SearchBox } from "../../components/SearchBox";
import { Text } from "../../components/Text";
import { formatDate, formatTime } from "../../lib/format";
import { haptic } from "../../lib/haptics";
import { stampLocation } from "../../lib/location";
import { useColors } from "../../theme/ThemeProvider";
import { dark, radius, space } from "../../theme/tokens";

type LatLng = { lat: number; lng: number };

/** A pin the rep placed on the map by hand: no GPS accuracy. */
const placed = (at: LatLng): GpsStamp => ({
  lat: at.lat,
  lng: at.lng,
  accuracy: null,
  captured_at: new Date().toISOString(),
});

/**
 * Where the outlet is, on the outlet form: a card that opens a full-screen
 * map. The map is the server's map page (Amazon Location, /map-frame) in a
 * WebView; searching and "Use my location" run here and move its pin. Until
 * the server has a map key (no `mapFrame`), the card is the plain Stamp
 * location button it replaced.
 */
export function OutletLocationField({
  stamp,
  mapFrame,
  canSearch,
  onChange,
  onPlace,
}: {
  stamp: GpsStamp | null;
  mapFrame: string | null;
  canSearch: boolean;
  onChange: (stamp: GpsStamp) => void;
  /** The address at the new pin, when one was found. */
  onPlace: (place: MapPlace) => void;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

  const stampHere = async () => {
    const s = await stampLocation();
    if (s) {
      haptic.light();
      onChange(s);
    }
  };

  const byHand = !!stamp && stamp.accuracy == null;
  const title = stamp
    ? byHand
      ? "Pinned on the map"
      : "Location stamped"
    : mapFrame
      ? "Pin the outlet on the map"
      : "Stamp the outlet’s location";
  const detail = stamp
    ? `${stamp.lat.toFixed(5)}, ${stamp.lng.toFixed(5)} · ${formatDate(stamp.captured_at)}, ${formatTime(stamp.captured_at)}. ${mapFrame ? "Tap to move the pin." : "Tap to stamp again while you are at the outlet."}`
    : mapFrame
      ? "Search for it, or drag the pin to where it is. You can also use your location at the outlet."
      : "Do this while you are at the outlet. We only store your location when you stamp.";

  return (
    <>
      <PressableScale
        onPress={mapFrame ? () => setOpen(true) : stampHere}
        accessibilityRole="button"
        accessibilityHint={
          mapFrame
            ? "Opens a map to place the outlet’s pin."
            : "We only store your GPS location when you stamp."
        }
        style={[
          styles.card,
          {
            borderColor: stamp ? colors.tones.good.dot : "#84ADC2",
            backgroundColor: stamp ? colors.tones.good.tile : colors.panel,
          },
        ]}
      >
        <Icon
          name={mapFrame ? "map" : "pin"}
          size={22}
          color={stamp ? colors.tones.good.ink : colors.brand}
        />
        <View style={styles.flex}>
          <Text
            variant="bodyStrong"
            color={stamp ? colors.tones.good.ink : colors.ink}
          >
            {title}
          </Text>
          <Text variant="footnote" color="ink2">
            {detail}
          </Text>
        </View>
      </PressableScale>
      {/* Mounted only while open, so every opening starts again from the saved pin. */}
      {mapFrame && open ? (
        <MapPickerModal
          mapFrame={mapFrame}
          canSearch={canSearch}
          initial={stamp}
          onClose={() => setOpen(false)}
          onDone={(next, place) => {
            setOpen(false);
            haptic.success();
            onChange(next);
            if (place) onPlace(place);
          }}
        />
      ) : null}
    </>
  );
}

function MapPickerModal({
  mapFrame,
  canSearch,
  initial,
  onClose,
  onDone,
}: {
  mapFrame: string;
  canSearch: boolean;
  initial: GpsStamp | null;
  onClose: () => void;
  onDone: (stamp: GpsStamp, place: MapPlace | null) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pin, setPin] = useState<GpsStamp | null>(initial);
  const [place, setPlace] = useState<MapPlace | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [locating, setLocating] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRun = useRef(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Searches favour places near the pin, or near where the map is looking.
  const near = useRef<LatLng | null>(initial);
  // A pin asked for before the map page said it was ready.
  const pending = useRef<LatLng | null>(null);

  // The map page, opened on the pin saved when the picker opened.
  const [source] = useState(() => {
    const params = [`theme=${colors === dark ? "dark" : "light"}`];
    if (initial) params.push(`lat=${initial.lat}`, `lng=${initial.lng}`);
    return {
      uri: `${mapFrame}${mapFrame.includes("?") ? "&" : "?"}${params.join("&")}`,
    };
  });

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const showOnMap = (at: LatLng) => {
    web.current?.injectJavaScript(
      `window.rondaMap && window.rondaMap.setPin(${Number(at.lat)}, ${Number(at.lng)}); true;`,
    );
  };

  const movePin = (at: LatLng) => {
    if (ready) showOnMap(at);
    else pending.current = at;
  };

  const lookUp = async (at: LatLng) => {
    setLookingUp(true);
    try {
      setPlace(await fetchPlaceAt(at.lat, at.lng));
    } catch {
      setPlace(null);
    } finally {
      setLookingUp(false);
    }
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let message: {
      type?: string;
      lat?: unknown;
      lng?: unknown;
      center?: LatLng;
    };
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message.type === "ready") {
      setReady(true);
      if (!near.current && message.center) near.current = message.center;
      if (pending.current) {
        showOnMap(pending.current);
        pending.current = null;
      }
    } else if (
      message.type === "moved" &&
      typeof message.lat === "number" &&
      typeof message.lng === "number"
    ) {
      haptic.light();
      const at = { lat: message.lat, lng: message.lng };
      near.current = at;
      setPin(placed(at));
      void lookUp(at);
    }
  };

  // Type-ahead search, a moment after typing stops.
  const onQuery = (next: string) => {
    setQuery(next);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const run = ++searchRun.current;
    const text = next.trim();
    if (!canSearch || text.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const found = await searchPlaces(text, near.current);
        if (run !== searchRun.current) return;
        setResults(found);
        setSearchError(null);
      } catch (e) {
        if (run === searchRun.current) setSearchError(errorMessage(e));
      } finally {
        if (run === searchRun.current) setSearching(false);
      }
    }, 350);
  };

  const choose = async (suggestion: PlaceSuggestion) => {
    Keyboard.dismiss();
    onQuery("");
    try {
      const found = await fetchPlace(suggestion.id);
      if (found.lat == null || found.lng == null)
        throw new Error("That place has no position on the map.");
      const at = { lat: found.lat, lng: found.lng };
      near.current = at;
      movePin(at);
      setPin(placed(at));
      setPlace(found);
      haptic.light();
    } catch (e) {
      setSearchError(errorMessage(e));
    }
  };

  const locate = async () => {
    setLocating(true);
    try {
      const here = await stampLocation();
      if (here) {
        near.current = here;
        movePin(here);
        setPin(here);
        void lookUp(here);
      }
    } finally {
      setLocating(false);
    }
  };

  const listShown = canSearch && query.trim().length >= 2;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.screen,
          { backgroundColor: colors.ground, paddingTop: insets.top },
        ]}
      >
        <View style={styles.header}>
          <IconButton
            tone="plain"
            onPress={onClose}
            accessibilityLabel="Close the map without changing the pin"
          >
            <Icon name="close" size={22} color={colors.ink} strokeWidth={2.2} />
          </IconButton>
          <Text variant="title2" style={styles.flex} accessibilityRole="header">
            Pin the outlet
          </Text>
          <Button
            label="Done"
            size="medium"
            variant="brand"
            disabled={!pin}
            onPress={() => pin && onDone(pin, place)}
            style={styles.done}
          />
        </View>

        {canSearch ? (
          <SearchBox
            value={query}
            onChange={onQuery}
            placeholder="Search for the outlet or a place near it"
            accessibilityLabel="Search the map"
            style={styles.search}
          />
        ) : null}

        <View style={styles.mapWrap}>
          <WebView
            ref={web}
            source={source}
            onMessage={onMessage}
            originWhitelist={["https://*", "http://*"]}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            nestedScrollEnabled
            onError={() => setFailed(true)}
            style={styles.map}
          />
          {!ready && !failed ? (
            <View
              style={[styles.overlay, { backgroundColor: colors.ground }]}
              pointerEvents="none"
            >
              <ActivityIndicator color={colors.brand} />
            </View>
          ) : null}
          {failed ? (
            <View style={[styles.overlay, { backgroundColor: colors.ground }]}>
              <Text variant="body" color="ink2" align="center">
                The map could not load. Check your connection, or use your
                location at the outlet.
              </Text>
            </View>
          ) : null}

          {listShown ? (
            <View
              style={[
                styles.results,
                { backgroundColor: colors.raised, borderColor: colors.line },
              ]}
            >
              {searchError ? (
                <Text
                  variant="footnote"
                  color="danger"
                  style={styles.resultNote}
                >
                  {searchError}
                </Text>
              ) : searching && results.length === 0 ? (
                <ActivityIndicator
                  color={colors.brand}
                  style={styles.resultNote}
                />
              ) : results.length === 0 ? (
                <Text variant="footnote" color="ink2" style={styles.resultNote}>
                  No places found. Try another name, or move the pin by hand.
                </Text>
              ) : (
                results.map((r) => (
                  <PressableScale
                    key={r.id}
                    onPress={() => choose(r)}
                    accessibilityRole="button"
                    style={styles.result}
                  >
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {r.title}
                    </Text>
                    {r.address ? (
                      <Text variant="footnote" color="ink2" numberOfLines={2}>
                        {r.address}
                      </Text>
                    ) : null}
                  </PressableScale>
                ))
              )}
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.footer,
            {
              paddingBottom: insets.bottom + 12,
              backgroundColor: colors.panel,
              borderTopColor: colors.line,
            },
          ]}
        >
          <Text variant="footnote" color="ink2">
            {pin
              ? `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}${pin.accuracy != null ? ` · your location, ±${Math.round(pin.accuracy)} m` : " · placed on the map"}`
              : "Tap the map or drag the pin to where the outlet is."}
          </Text>
          {lookingUp ? (
            <Text variant="footnote" color="muted">
              Looking up the address…
            </Text>
          ) : place?.address ? (
            <Text variant="callout" color="body">
              {place.address}
            </Text>
          ) : null}
          <Button
            label="Use my location"
            variant="secondary"
            size="medium"
            loading={locating}
            onPress={locate}
            icon={<Icon name="pin" size={18} color={colors.ink} />}
            accessibilityHint="Puts the pin where you are now. Do this while you are at the outlet."
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.inner,
    borderWidth: 1.5,
    borderStyle: "dashed",
  },
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: space.gutter - 6,
    paddingVertical: 8,
  },
  done: { minWidth: 88 },
  search: { marginTop: 0, marginBottom: 10 },
  mapWrap: { flex: 1 },
  map: { flex: 1, backgroundColor: "transparent" },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  results: {
    position: "absolute",
    top: 0,
    left: space.gutter,
    right: space.gutter,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingVertical: 4,
    maxHeight: 320,
    overflow: "hidden",
  },
  result: { paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  resultNote: { padding: 14 },
  footer: {
    gap: 10,
    paddingHorizontal: space.gutter,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
