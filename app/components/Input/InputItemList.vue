<script setup>
  const props = defineProps({
    fields: {
      type: Array,
      required: true
    },
    createItem: {
      type: Function,
      required: true
    },
    validate: {
      type: Function,
      default: () => true
    }
  });

  const items = defineModel({
    type: Array,
    default: () => []
  });

  const newItem = ref(props.createItem());
  const gridTemplateColumns = computed(() => `${props.fields.map(field => `${field.cols || 6}fr`).join(' ')} 40px`);
  const rows = computed(() => [
    ...items.value.map((item, index) => ({ item, index, isNew: false })),
    { item: newItem.value, index: -1, isNew: true }
  ]);

  const updateItem = (index, key, value) => {
    items.value = items.value.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [key]: value } : item
    ));
  };

  const updateField = (row, key, value) => {
    if (row.isNew) {
      newItem.value = { ...newItem.value, [key]: value };
      return;
    }

    updateItem(row.index, key, value);
  };

  const appendToken = (row, field, token) => {
    const current = row.item[field.key] || '';
    const separator = field.tokenSeparator ?? (field.key === 'url' ? '' : ' ');
    const needsSeparator = separator && current && !current.endsWith(separator) && !/\s$/.test(current);
    updateField(row, field.key, `${current}${needsSeparator ? separator : ''}{${token}}`);
  };

  const removeItem = (index) => {
    items.value = items.value.filter((_, itemIndex) => itemIndex !== index);
  };

  const addItem = () => {
    if (!props.validate(newItem.value)) {
      return;
    }

    items.value = [...items.value, { ...newItem.value }];
    newItem.value = props.createItem();
  };
</script>

<template>
  <div class="d-flex flex-column ga-1">
    <s-list-row
      v-for="row in rows"
      :key="row.isNew ? 'new' : `item-${row.index}`"
      :is-new="row.isNew"
      :style="{ gridTemplateColumns }"
    >
      <template
        v-for="field in fields"
        :key="field.key"
      >
        <v-select
          v-if="field.type === 'select'"
          density="compact"
          hide-details
          :item-title="field.itemTitle || 'title'"
          :item-value="field.itemValue || 'value'"
          :items="field.items"
          :label="field.label"
          :model-value="row.item[field.key]"
          @update:model-value="value => updateField(row, field.key, value)"
        />
        <v-text-field
          v-else
          density="compact"
          hide-details
          :label="field.label"
          :model-value="row.item[field.key]"
          :placeholder="field.placeholder"
          @update:model-value="value => updateField(row, field.key, value)"
        >
          <template
            v-if="field.tokens?.length"
            #append-inner
          >
            <input-token-menu
              icon-only
              :label="`Insert token into ${field.label}`"
              :tokens="field.tokens"
              variant="text"
              @insert="token => appendToken(row, field, token)"
            />
          </template>
        </v-text-field>
      </template>
      <v-btn
        v-if="row.isNew"
        v-tooltip:top="'Add'"
        aria-label="Add"
        color="success"
        :disabled="!validate(newItem)"
        icon="mdi-plus"
        rounded="lg"
        size="small"
        variant="text"
        @click="addItem"
      />
      <v-btn
        v-else
        v-tooltip:top="'Remove'"
        aria-label="Remove"
        color="error"
        icon="mdi-close"
        rounded="lg"
        size="small"
        variant="text"
        @click="removeItem(row.index)"
      />
    </s-list-row>
  </div>
</template>
