<script setup>
  const route = useRoute();

  useSeoMeta({
    title: 'New collection'
  });

  definePageMeta({
    middleware: 'authenticated'
  });
</script>

<template>
  <collection-edit :copy-id="route.query.copy" />
</template>

<style>

</style>
