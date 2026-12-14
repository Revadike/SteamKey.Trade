<script setup>
  const emit = defineEmits(['import']);

  const { close, isOpen, loading: isLoading } = useDialog('dialog');
  const topics = ref([]);
  const selectedTopics = ref([]);

  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();

  watch(isOpen, async (value) => {
    if (value && !topics.value.length) {
      isLoading.value = true;
      const { data, error } = await supabase.functions.invoke('thirdparty-import', {
        body: {
          source: 'steamtrades'
        }
      });

      if (error) {
        snackbarStore.set('error', 'Error loading SteamTrades trade topics');
      } else {
        topics.value = data;
      }

      isLoading.value = false;
    }
  });

  const { searchMany, MATCH_QUALITIES, getTopMatch } = useSearchApps();
  const { getTitleTags } = useImportTags();
  const queried = ref(0);
  const importToVault = async () => {
    isLoading.value = true;

    const appIdCounts = new Map();
    const queryCounts = new Map();
    for (const { appids = [], queries = [] } of selectedTopics.value) {
      for (const appid of appids) {
        const id = Number(appid);
        if (Number.isInteger(id) && id > 0) {
          appIdCounts.set(id, (appIdCounts.get(id) ?? 0) + 1);
        }
      }

      for (const query of queries) {
        const text = `${query ?? ''}`.trim();
        if (text) {
          queryCounts.set(text, (queryCounts.get(text) ?? 0) + 1);
        }
      }
    }

    const imports = [...appIdCounts].map(([appid, count]) => ({
      query: appid,
      values: [''],
      suggestions: [],
      appid,
      name: null,
      score: 0,
      quality: MATCH_QUALITIES.appid,
      count
    }));

    const uniqueQueries = [...queryCounts.keys()];
    for (let i = 0; i < uniqueQueries.length; i += 20) {
      if (!isOpen.value) {
        break;
      }

      const batch = uniqueQueries.slice(i, i + 20);
      const batchResults = await searchMany(batch);

      for (let j = 0; j < batchResults.length; j++) {
        if (!isOpen.value) {
          break;
        }

        const query = batch[j];
        const { results } = batchResults[j];
        queried.value++;
        const top = getTopMatch(results);
        imports.push({
          query,
          values: [''],
          tags: getTitleTags(query, top?.item?.names?.[0]),
          count: queryCounts.get(query) ?? 1,
          suggestions: results.slice(0, 100),
          appid: top?.item?.appid ?? null,
          name: top?.item?.names?.[0] ?? query,
          score: top?.score ?? 1,
          quality: top?.quality ?? null
        });
      }
    }

    emit('import', imports);

    selectedTopics.value = [];
    queried.value = 0;
    close();
    isLoading.value = false;
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    :persistent="isLoading"
    width="720"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>

    <template #default>
      <v-card :loading="isLoading">
        <v-card-title>
          SteamTrades import
          <template v-if="isLoading && selectedTopics.length">
            ({{ queried }}/{{ selectedTopics.map(({ queries }) => queries.length).reduce((a, b) => a + b, 0) }})
          </template>
        </v-card-title>
        <v-card-text>
          <p v-if="isLoading && topics.length === 0">
            Loading SteamTrades trade topics...
          </p>
          <p v-else-if="!isLoading && topics.length === 0">
            No SteamTrades trade topics found.
          </p>
          <p
            v-else
            class="mb-4"
          >
            Select your SteamTrades trade topics to import:
          </p>

          <v-checkbox
            v-for="topic in topics"
            :key="topic.url"
            v-model="selectedTopics"
            :disabled="isLoading"
            hide-details
            multiple
            :value="topic"
          >
            <template #label>
              <span>
                <a
                  :href="topic.url"
                  rel="noopener"
                  target="_blank"
                >
                  {{ topic.title }}
                </a>
                {{ ' ' }}
                (found
                {{ (topic.appids?.length ?? 0) + (topic.queries?.length ?? 0) }}
                apps)
              </span>
            </template>
          </v-checkbox>
        </v-card-text>
        <v-card-actions>
          <v-btn
            :color="isLoading ? 'error' : 'disabled'"
            @click="close"
          >
            {{ isLoading ? 'Abort' : 'Close' }}
          </v-btn>

          <v-spacer />

          <v-btn
            :disabled="isLoading"
            variant="tonal"
            @click="importToVault"
          >
            Import
          </v-btn>
        </v-card-actions>
      </v-card>
    </template>
  </s-dialog>
</template>
