<script setup>
  defineProps({
    title: {
      type: String,
      default: 'Select app'
    },
    selectText: {
      type: String,
      default: 'Select'
    }
  });

  const emit = defineEmits(['select:app']);

  const selectedApp = ref(null);
  const { close } = useDialog('dialog');

  const selectApp = () => {
    close();
    emit('select:app', selectedApp.value);
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    width="500"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card>
      <v-card-title>
        {{ title }}
      </v-card-title>
      <v-card-text>
        <input-app-search v-model="selectedApp" />
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          variant="text"
          @click="close"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <v-btn
          :disabled="!selectedApp"
          variant="tonal"
          @click="selectApp"
        >
          {{ selectText }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
