import React, { useRef, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { countServices, getCoveredRows, isSameTarget, type OfferTarget, type ServiceRow } from '../lib/bannerOffer';
import { useSheetBottom } from '../lib/useSheetBottom';

type Option = { key: string; label: string; detail?: string | null; isSelected: boolean; onPick: () => void };

type Step = { key: string; title: string; value: string; options: Option[] };

const unique = <T,>(items: T[]) => [...new Set(items)];

type PickerProps = {
  rows: ServiceRow[];
  // What the offer covers already
  chosen: OfferTarget[];
  onAdd: (target: OfferTarget) => void;
  onClose: () => void;
};

const PickerSheet = ({ rows, chosen, onAdd, onClose }: PickerProps) => {
  const { top } = useSafeAreaInsets();
  const sheetBottom = useSheetBottom();
  // As it was on opening, so "already in the offer" doesn't flash up while the
  // pop-up slides away after adding.
  const [alreadyChosen] = useState(chosen);
  const [target, setTarget] = useState<OfferTarget>({});
  const [openStep, setOpenStep] = useState<string | null>('type');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const choose = (next: OfferTarget) => {
    // Drops the stylist or option if what's chosen now doesn't come with it.
    const keepsRole = !next.role || getCoveredRows(rows, next).length > 0;
    setTarget(keepsRole ? next : { ...next, role: undefined });
    setOpenStep(null);
  };

  const { main_category, service_category, service, role } = target;
  const typeRows = rows.filter((row) => row.main_category === main_category);
  const sections = unique(typeRows.map((row) => row.service_category));
  const sectionRows = service_category ? typeRows.filter((row) => row.service_category === service_category) : typeRows;
  // One line per service and section: Ladies and Gents can share a name.
  const services = sectionRows.filter(
    (row, index) =>
      sectionRows.findIndex((other) => other.service === row.service && other.service_category === row.service_category) === index
  );
  const roles = unique(getCoveredRows(rows, { main_category, service_category, service }).map((row) => row.role));

  const steps: Step[] = [
    {
      key: 'type',
      title: 'Service type',
      value: main_category ?? 'Choose one',
      options: unique(rows.map((row) => row.main_category)).map((name) => ({
        key: name,
        label: name,
        isSelected: name === main_category,
        onPick: () => {
          choose({ main_category: name });
          // On a small phone the list was scrolled, which would hide the choice.
          scrollRef.current?.scrollTo({ y: 0, animated: false });
        },
      })),
    },
  ];

  if (main_category) {
    // A step with only one answer is left out.
    if (sections.length > 1) {
      steps.push({
        key: 'section',
        title: 'Section',
        value: service_category ?? 'Every section',
        options: [
          { key: 'any', label: 'Every section', isSelected: !service_category, onPick: () => choose({ main_category, role }) },
          ...sections.flatMap((name) =>
            name
              ? [{
                  key: `section-${name}`,
                  label: name,
                  isSelected: name === service_category,
                  onPick: () => choose({ main_category, service_category: name, role }),
                }]
              : []
          ),
        ],
      });
    }

    steps.push({
      key: 'service',
      title: 'Service',
      value: service ?? 'Every service',
      options: [
        {
          key: 'any',
          label: 'Every service',
          isSelected: !service,
          onPick: () => choose({ main_category, service_category, role }),
        },
        ...services.map((row) => ({
          key: `service-${row.service_category}-${row.service}`,
          label: row.service,
          detail: sections.length > 1 && !service_category ? row.service_category : null,
          isSelected: row.service === service && (row.service_category ?? undefined) === service_category,
          onPick: () =>
            choose({ main_category, service_category: row.service_category ?? undefined, service: row.service, role }),
        })),
      ],
    });

    if (roles.length > 1 || role) {
      steps.push({
        key: 'role',
        title: 'Stylist or option',
        value: role ?? 'Any',
        options: [
          { key: 'any', label: 'Any', isSelected: !role, onPick: () => choose({ main_category, service_category, service }) },
          ...roles.map((name) => ({
            key: `role-${name}`,
            label: name,
            isSelected: name === role,
            onPick: () => choose({ main_category, service_category, service, role: name }),
          })),
        ],
      });
    }
  }

  const coveredCount = countServices(getCoveredRows(rows, target));
  const isAdded = alreadyChosen.some((other) => isSameTarget(other, target));
  const canAdd = !!main_category && !isAdded;

  return (
    <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)', paddingTop: top + 12 }}>
      <View className="bg-card rounded-t-2xl px-5 pt-5" style={{ flexShrink: 1, paddingBottom: sheetBottom }}>
        <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
        <Text className="text-ink font-psemibold text-xl mb-4">Which services?</Text>

        <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
          {steps.map((step) => {
            const isOpen = openStep === step.key;

            return (
              <View key={step.key} className="bg-field rounded-xl mb-3 overflow-hidden">
                <TouchableOpacity
                  onPress={() => setOpenStep(isOpen ? null : step.key)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${step.title}: ${step.value}`}
                  accessibilityState={{ expanded: isOpen }}
                  className="px-4 py-3 flex-row items-center"
                  style={{ minHeight: 56 }}
                >
                  <View className="flex-1 mr-3">
                    <Text className="text-muted font-pregular text-xs">{step.title}</Text>
                    <Text className="text-ink font-psemibold text-base">{step.value}</Text>
                  </View>
                  <Text className="text-ink font-psemibold text-sm">{isOpen ? 'Close' : 'Change'}</Text>
                </TouchableOpacity>

                {isOpen &&
                  step.options.map((option) => (
                    <TouchableOpacity
                      key={option.key}
                      onPress={option.onPick}
                      activeOpacity={0.8}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: option.isSelected }}
                      className="px-4 py-3 flex-row items-center border-t border-line"
                      style={{ minHeight: 48 }}
                    >
                      <View className="flex-1 mr-3">
                        <Text className={`text-ink text-sm ${option.isSelected ? 'font-psemibold' : 'font-pregular'}`}>
                          {option.label}
                        </Text>
                        {option.detail ? (
                          <Text className="text-muted font-pregular text-xs mt-0.5">{option.detail}</Text>
                        ) : null}
                      </View>
                      {option.isSelected && <View className="w-2 h-2 rounded-full bg-ink" />}
                    </TouchableOpacity>
                  ))}
              </View>
            );
          })}
        </ScrollView>

        <Text className="text-muted font-pregular text-sm text-center mt-1 mb-3">
          {!main_category
            ? 'Choose a service type first.'
            : isAdded
            ? 'This is already in the offer.'
            : `Covers ${coveredCount} ${coveredCount === 1 ? 'service' : 'services'}${role ? `, only ${role}` : ''}`}
        </Text>

        <TouchableOpacity
          onPress={() => onAdd(target)}
          disabled={!canAdd}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canAdd }}
          className="bg-ink rounded-xl py-4 items-center"
          style={{ opacity: canAdd ? 1 : 0.4 }}
        >
          <Text className="text-cream font-psemibold text-base">Add to the offer</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          className="items-center justify-center mt-1"
          style={{ minHeight: 44 }}
        >
          <Text className="text-danger font-pregular">Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// The pop-up for choosing what a discount covers: a service type, then
// optionally one section, one service and one stylist or session option.
// It goes inside the banner's own pop-up: an iPhone only shows a pop-up on top
// of another one when it sits inside it.
const OfferServicePicker = ({ visible, ...props }: PickerProps & { visible: boolean }) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={props.onClose}>
    {/* Starts fresh each time: a Modal removes what's inside when it closes. */}
    <PickerSheet {...props} />
  </Modal>
);

export default OfferServicePicker;
