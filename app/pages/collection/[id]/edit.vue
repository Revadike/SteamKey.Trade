<script setup>
  const route = useRoute();
  const { id } = route.params;

  definePageMeta({
    middleware: 'authenticated'
  });
</script>

<template>
  <collection-edit
    :id="id"
    :copy-id="route.query.copy"
  />
</template>
