import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../lib/supabase';
import {
  describeTarget,
  getCoveredRows,
  isSameTarget,
  parsePercent,
  type OfferDraft,
  type OfferTarget,
  type ServiceRow,
} from '../lib/bannerOffer';
import LastDayPicker from './LastDayPicker';
import OfferServicePicker from './OfferServicePicker';

// Why a chosen service takes nothing off in the customer app, or null.
function getTargetWarning(rows: ServiceRow[], target: OfferTarget): string | null {
  const covered = getCoveredRows(rows, target);

  if (covered.length === 0) {
    return 'Nothing on the price list matches this now, so it takes nothing off. Remove it and choose again.';
  }

  if (covered.every((row) => !row.price)) {
    return 'This is "Price on consultation", so the app has no price to take money off.';
  }

  return null;
}

// The discount part of the Add and Edit banner pop-ups. They only show this
// while they're open, so it starts fresh and loads the price list each time.
const OfferFields = ({
  locationId,
  offer,
  onChange,
}: {
  locationId: string | null;
  offer: OfferDraft;
  onChange: (changes: Partial<OfferDraft>) => void;
}) => {
  const [rows, setRows] = useState<ServiceRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);

  const loadServices = async () => {
    setLoadFailed(false);
    // The same rows and order as the Services page.
    const { data, error } = await supabase
      .from('services')
      .select('main_category, service_category, service, role, price')
      .eq('location_id', locationId)
      .or('is_active.is.null,is_active.eq.true')
      .order('sort_order', { ascending: true, nullsFirst: false });

    if (error) {
      console.error('Error fetching services for the offer:', error.message);
      setLoadFailed(true);
      return;
    }

    setRows(data as ServiceRow[]);
  };

  useEffect(() => {
    void loadServices();
  }, [locationId]);

  const hasDiscount = offer.percent.trim() !== '';

  return (
    <View className="border-t border-line pt-4">
      <Text className="text-ink font-psemibold text-base">Discount (optional)</Text>
      <Text className="text-muted font-pregular text-xs mt-0.5 mb-2">
        Comes off the price in the customer app. Leave it empty if this banner is only an announcement.
      </Text>
      <View className="bg-field rounded-xl px-4 flex-row items-center mb-4">
        <TextInput
          value={offer.percent}
          onChangeText={(percent) => onChange({ percent })}
          placeholder="For example 20"
          placeholderTextColor="#8A8178"
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={4}
          accessibilityLabel="Discount in percent"
          className="flex-1 text-ink font-pregular py-3"
        />
        <Text className="text-ink font-psemibold text-base ml-2">% off</Text>
      </View>

      {hasDiscount && (
        <>
          {parsePercent(offer.percent) === null && (
            <Text className="text-danger font-pregular text-xs mb-4" style={{ marginTop: -8 }}>
              Enter a whole number from 1 to 100.
            </Text>
          )}

          <Text className="text-ink font-psemibold text-base mb-2">Which services</Text>

          {offer.targets.map((target, index) => {
            const { title, detail } = describeTarget(target);
            const warning = rows ? getTargetWarning(rows, target) : null;

            return (
              <View key={index} className="bg-field rounded-xl pl-4 mb-2 flex-row items-center">
                <View className="flex-1 py-3">
                  <Text className="text-ink font-psemibold text-sm">{title}</Text>
                  <Text className="text-muted font-pregular text-xs mt-0.5">{detail}</Text>
                  {warning && <Text className="text-danger font-pregular text-xs mt-1">{warning}</Text>}
                </View>
                <TouchableOpacity
                  onPress={() => onChange({ targets: offer.targets.filter((_, other) => other !== index) })}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${title}, ${detail}`}
                  className="px-4 items-center justify-center"
                  style={{ minHeight: 48 }}
                >
                  <Text className="text-danger font-psemibold text-xs">Remove</Text>
                </TouchableOpacity>
              </View>
            );
          })}

          {loadFailed ? (
            <TouchableOpacity
              onPress={() => void loadServices()}
              accessibilityRole="button"
              className="bg-field rounded-xl px-4 py-3 items-center justify-center mb-4"
              style={{ minHeight: 48 }}
            >
              <Text className="text-danger font-pregular text-sm text-center">
                Couldn't load the services. Tap to try again.
              </Text>
            </TouchableOpacity>
          ) : rows?.length === 0 ? (
            <Text className="text-muted font-pregular text-sm mb-4">
              This salon has no services yet. Add them on the Services page first.
            </Text>
          ) : (
            <TouchableOpacity
              onPress={() => {
                Keyboard.dismiss();
                setPickerVisible(true);
              }}
              disabled={!rows}
              accessibilityRole="button"
              className="border border-ink rounded-xl px-4 py-3 items-center justify-center mb-4"
              style={{ minHeight: 48 }}
            >
              {rows ? (
                <Text className="text-ink font-psemibold text-sm">
                  {offer.targets.length > 0 ? '+ Add more services' : '+ Choose services'}
                </Text>
              ) : (
                <ActivityIndicator color="#1A1817" />
              )}
            </TouchableOpacity>
          )}

          <View className="flex-row items-center mb-4">
            <View className="flex-1 mr-3">
              <Text className="text-ink font-psemibold text-base">New clients only</Text>
              <Text className="text-muted font-pregular text-xs mt-0.5">
                Customers say themselves that they're new, so check before you confirm the booking.
              </Text>
            </View>
            <Switch
              value={offer.newClientsOnly}
              onValueChange={(newClientsOnly) => onChange({ newClientsOnly })}
              accessibilityLabel="New clients only"
              trackColor={{ false: '#D5CDC2', true: '#1A1817' }}
              thumbColor={offer.newClientsOnly ? '#F4F1EC' : '#8A8178'}
            />
          </View>
        </>
      )}

      <LastDayPicker value={offer.endsOn} onChange={(endsOn) => onChange({ endsOn })} />

      <OfferServicePicker
        visible={pickerVisible}
        rows={rows ?? []}
        chosen={offer.targets}
        onAdd={(target) => {
          // A second tap while the pop-up slides away doesn't add it twice.
          if (!offer.targets.some((other) => isSameTarget(other, target))) {
            onChange({ targets: [...offer.targets, target] });
          }
          setPickerVisible(false);
        }}
        onClose={() => setPickerVisible(false)}
      />
    </View>
  );
};

export default OfferFields;
