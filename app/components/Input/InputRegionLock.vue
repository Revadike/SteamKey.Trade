<script setup>
  const { getRegionLabel, getRegionTokenOptions, normalizeRegionToken } = useRegions();

  defineProps({
    disabled: {
      type: Boolean,
      default: false
    },
    hideDetails: {
      type: Boolean,
      default: false
    }
  });

  const model = defineModel({
    type: Array,
    default: () => []
  });

  const normalizeTokens = (tokens) => {
    const unique = [...new Set((Array.isArray(tokens) ? tokens : []).map(normalizeRegionToken).filter(Boolean))];
    return [
      ...unique.filter(token => !token.startsWith('!')).sort(),
      ...unique.filter(token => token.startsWith('!')).sort()
    ];
  };

  const tokens = computed(() => normalizeTokens(model.value));
  const positiveCodes = computed(() => tokens.value.filter(token => !token.startsWith('!')));
  const negativeCodes = computed(() => tokens.value.filter(token => token.startsWith('!')).map(token => token.slice(1)));

  // Steam packages are either allow-listed or block-listed, not both; disable the opposite field once one is active.
  const positiveDisabled = computed(() => negativeCodes.value.length > 0 && positiveCodes.value.length === 0);
  const negativeDisabled = computed(() => positiveCodes.value.length > 0 && negativeCodes.value.length === 0);

  const baseOptions = getRegionTokenOptions();
  const baseValueSet = new Set(baseOptions.map(option => option.value));

  const regionItems = computed(() => {
    const extras = [...positiveCodes.value, ...negativeCodes.value]
      .filter(code => !baseValueSet.has(code))
      .map(code => ({ title: getRegionLabel(code), value: code }));

    return extras.length ? [...baseOptions, ...extras] : baseOptions;
  });

  const matchesRegion = (item, queryText) => {
    const query = String(queryText ?? '').trim()
      .toLowerCase();
    if (!query) {
      return true;
    }

    const title = String(item.title ?? item.raw?.title ?? '').toLowerCase();
    const value = String(item.value ?? item.raw?.value ?? '').toLowerCase();
    return title.includes(query) || value.includes(query);
  };

  const updateCodes = (values, negated) => {
    const codes = (Array.isArray(values) ? values : [])
      .map(value => normalizeRegionToken(value).replace(/^!/, ''))
      .filter(Boolean);
    const next = negated
      ? [...positiveCodes.value, ...codes.map(code => `!${code}`)]
      : [...codes, ...negativeCodes.value.map(code => `!${code}`)];

    model.value = normalizeTokens(next);
  };
</script>

<template>
  <div class="d-flex flex-column ga-2 w-100">
    <v-autocomplete
      chips
      clearable
      closable-chips
      :custom-filter="matchesRegion"
      density="compact"
      :disabled="disabled || positiveDisabled"
      :hide-details="hideDetails"
      item-title="title"
      item-value="value"
      :items="regionItems"
      label="Allowed in"
      :menu-props="{ maxHeight: 320 }"
      :model-value="positiveCodes"
      multiple
      no-data-text="No matching regions"
      @update:model-value="values => updateCodes(values, false)"
    />

    <v-autocomplete
      chips
      clearable
      closable-chips
      :custom-filter="matchesRegion"
      density="compact"
      :disabled="disabled || negativeDisabled"
      :hide-details="hideDetails"
      item-title="title"
      item-value="value"
      :items="regionItems"
      label="Blocked in"
      :menu-props="{ maxHeight: 320 }"
      :model-value="negativeCodes"
      multiple
      no-data-text="No matching regions"
      @update:model-value="values => updateCodes(values, true)"
    />
  </div>
</template>
