<script setup>
  import { getPasswordStrength } from '~/assets/js/validate';

  const props = defineProps({
    password: {
      type: String,
      default: ''
    }
  });

  const strength = computed(() => getPasswordStrength(props.password));
</script>

<template>
  <div
    v-if="password"
    class="d-flex align-center ga-3"
  >
    <v-progress-linear
      :color="strength.color"
      height="6"
      :model-value="strength.percent"
      rounded
    />
    <span class="text-caption text-no-wrap text-medium-emphasis">
      {{ strength.label }}
    </span>
  </div>
</template>
