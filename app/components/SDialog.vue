<script setup>
  const model = defineModel({ type: Boolean, default: false });

  const isOpen = computed(() => model.value);

  const open = () => {
    model.value = true;
  };

  const close = () => {
    model.value = false;
  };

  const toggle = () => {
    model.value = !model.value;
  };

  defineExpose({ isOpen, open, close, toggle });
</script>

<template>
  <v-dialog v-model="model">
    <template
      v-for="(_, name) in $slots"
      #[name]="slotProps"
    >
      <slot
        :name="name"
        v-bind="slotProps ?? {}"
      />
    </template>
  </v-dialog>
</template>
