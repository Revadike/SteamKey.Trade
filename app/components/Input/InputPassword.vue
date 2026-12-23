<script setup>
  const password = defineModel({
    type: String,
    default: ''
  });

  defineProps({
    label: {
      type: String,
      default: 'Password'
    },
    rules: {
      type: Array,
      default: () => [v => !!v || 'Password is required']
    },
    autocomplete: {
      type: String,
      default: 'current-password'
    },
    prependInnerIcon: {
      type: String,
      default: 'mdi-lock'
    }
  });

  const show = ref(false);
</script>

<template>
  <v-text-field
    v-model="password"
    :append-inner-icon="show ? 'mdi-eye-off' : 'mdi-eye'"
    :autocomplete="autocomplete"
    :label="label"
    :prepend-inner-icon="prependInnerIcon"
    :rules="rules"
    :type="show ? 'text' : 'password'"
    @click:append-inner="show = !show"
  />
</template>
