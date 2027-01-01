<script setup>
  const { Tag } = useORM();
  const snackbarStore = useSnackbarStore();

  const props = defineProps({
    tag: {
      type: String,
      required: true
    },
    disabled: {
      type: Boolean,
      default: false
    }
  });

  const model = defineModel({
    type: [String, Number, Boolean, Array, Date],
    default: null
  });

  const definition = computed(() => Tag.getBySlug(props.tag));
  const isPlaytime = computed(() => props.tag === Tag.enums.slug.playtime);

  const packageIdInput = ref('');
  watch(() => props.tag, () => {
    packageIdInput.value = '';
  });

  const normalizedPackageId = computed(() => {
    const text = String(packageIdInput.value ?? '').trim();
    if (!/^\d+$/.test(text)) {
      return null;
    }

    const normalized = text.replace(/^0+(?=\d)/, '');
    return Number(normalized) > 0 ? normalized : null;
  });

  const packageIdValues = computed(() => (
    Array.isArray(model.value) ? model.value.map(String).filter(id => /^\d+$/.test(id)) : []
  ));

  const addPackageId = () => {
    if (props.disabled) {
      return;
    }

    const packageId = normalizedPackageId.value;
    if (!packageId) {
      snackbarStore.set('warning', 'Enter a valid package ID');
      return;
    }

    if (!packageIdValues.value.includes(packageId)) {
      model.value = [...packageIdValues.value, packageId];
    }

    packageIdInput.value = '';
  };

  const removePackageId = (packageId) => {
    if (!props.disabled) {
      model.value = packageIdValues.value.filter(item => item !== String(packageId));
    }
  };
</script>

<template>
  <template v-if="definition && definition.valueType !== Tag.enums.valueType.boolean">
    <v-number-input
      v-if="definition.valueType === Tag.enums.valueType.number"
      v-model="model"
      density="compact"
      :disabled="disabled"
      hide-details
      :label="definition.title"
      :min="0"
      :precision="isPlaytime ? 2 : 0"
      :step="isPlaytime ? 0.5 : 1"
      :suffix="isPlaytime ? 'h' : undefined"
    />
    <input-date
      v-else-if="definition.valueType === Tag.enums.valueType.date"
      v-model="model"
      clearable
      density="compact"
      :disabled="disabled"
      hide-details
      :label="definition.title"
    />
    <v-select
      v-else-if="definition.valueType === Tag.enums.valueType.select || definition.valueType === Tag.enums.valueType.multiSelect"
      v-model="model"
      :chips="definition.valueType === Tag.enums.valueType.multiSelect"
      clearable
      :closable-chips="definition.valueType === Tag.enums.valueType.multiSelect"
      density="compact"
      :disabled="disabled"
      hide-details
      item-title="title"
      item-value="value"
      :items="definition.options || []"
      :label="definition.title"
      :multiple="definition.valueType === Tag.enums.valueType.multiSelect"
    />
    <input-region-lock
      v-else-if="definition.valueType === Tag.enums.valueType.regionList"
      v-model="model"
      :disabled="disabled"
      hide-details
    />
    <template v-else-if="definition.valueType === Tag.enums.valueType.packageId">
      <v-text-field
        v-model="packageIdInput"
        density="compact"
        :disabled="disabled"
        hide-details
        inputmode="numeric"
        :label="definition.title"
        @keydown.enter.prevent="addPackageId"
      >
        <template #append-inner>
          <v-btn
            density="compact"
            :disabled="disabled || !normalizedPackageId"
            size="small"
            variant="text"
            @click="addPackageId"
          >
            Add
          </v-btn>
        </template>
      </v-text-field>
      <div
        v-if="packageIdValues.length"
        class="d-flex flex-wrap ga-1 mt-2"
      >
        <v-chip
          v-for="packageId in packageIdValues"
          :key="packageId"
          v-tooltip:top="`View package ${packageId} on SteamDB`"
          :aria-label="`View package ${packageId} on SteamDB`"
          closable
          density="compact"
          :disabled="disabled"
          rel="noopener noreferrer"
          size="small"
          target="_blank"
          :to="`//steamdb.info/sub/${packageId}/`"
          @click:close.stop.prevent="removePackageId(packageId)"
        >
          {{ packageId }}
        </v-chip>
      </div>
    </template>
    <template v-else>
      <v-text-field
        v-model="model"
        clearable
        density="compact"
        :disabled="disabled"
        hide-details
        :label="definition.title"
      />
      <div
        v-if="definition.suggestions?.length"
        class="d-flex flex-wrap ga-1 mt-2"
      >
        <v-chip
          v-for="suggestion in definition.suggestions"
          :key="suggestion"
          :color="model === suggestion ? 'primary' : undefined"
          density="compact"
          :disabled="disabled"
          size="small"
          :variant="model === suggestion ? 'flat' : 'outlined'"
          @click="!disabled && (model = suggestion)"
        >
          {{ suggestion }}
        </v-chip>
      </div>
    </template>
  </template>
</template>
