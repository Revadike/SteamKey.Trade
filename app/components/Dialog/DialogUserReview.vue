<script setup>
  const props = defineProps({
    userId: {
      type: String,
      required: true
    }
  });

  const emit = defineEmits(['submit']);

  const internalValue = defineModel({
    type: Boolean,
    default: false
  });
  const { Review } = useORM();
  const { close, loading, onSubmit } = useDialog('dialog');
  const formValid = ref(true);
  const maxBodyLength = Review.schema.properties.body.maxLength;

  const { data: review, status, error } = useSupabaseData('user-review', { subjectId: props.userId });
  const isLoading = computed(() => loading.value || status.value === 'pending');
  const hasAllRatings = computed(() => Boolean(
    review.value && Object.values(Review.enums.metric).every(key => Boolean(review.value[key]))
  ));
  const isValid = computed(() => Boolean(formValid.value && hasAllRatings.value));

  const snackbarStore = useSnackbarStore();
  watch(() => error.value, (error) => {
    if (error) {
      snackbarStore.set('error', 'Failed to load review');
    }
  });

  const submit = onSubmit(async () => {
    if (!hasAllRatings.value) {
      snackbarStore.set('error', 'Please fill out all required fields');
      return false;
    }

    if (!formValid.value) {
      return false;
    }

    review.value.body = review.value.body || null; // Ensure body is null if empty
    const instance = new Review(review.value.id ?? undefined);
    Object.assign(instance, review.value);
    await instance.save();
    review.value = instance.toObject();
    emit('submit');
  }, {
    success: 'Review submitted',
    error: 'Failed to submit review'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    v-model="internalValue"
    width="500"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card :loading="isLoading">
      <v-form
        v-model="formValid"
        @submit.prevent="submit"
      >
        <v-card-title>
          <span>
            Review of
            <rich-profile-link
              class="ml-2"
              :user-id="props.userId"
            />
          </span>
        </v-card-title>
        <v-card-text v-if="review">
          <p class="mb-8">
            Rate your <strong>honest</strong> experience with this user.
          </p>
          <v-row
            v-for="key in Review.enums.metric"
            :key="key"
          >
            <v-col
              v-tooltip:left="Review.descriptions[key]"
              class="d-flex align-center justify-start"
              cols="12"
              md="4"
            >
              <v-icon
                class="mr-2"
                :icon="Review.icons[key]"
                :size="32"
              />
              <strong>{{ Review.labels[key] }}:</strong>
            </v-col>
            <v-col
              class="d-flex align-end justify-center"
              cols="12"
              md="8"
            >
              <v-rating
                v-model="review[key]"
                class="rating"
                color="yellow"
                density="compact"
                hover
                :item-labels="[Review.labels.min[key], '', '', '', Review.labels.max[key]]"
                :length="5"
                size="32"
              />
            </v-col>
          </v-row>
          <v-expansion-panels>
            <v-expansion-panel
              bg-color="secondary"
              class="mt-6 review-body"
              elevation="0"
              static
            >
              <v-expansion-panel-title>
                <v-icon
                  icon="mdi-note-edit"
                  start
                />
                <strong>{{ Review.labels.body }}:</strong>
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <v-textarea
                  v-model="review.body"
                  auto-grow
                  autofocus
                  clearable
                  hide-details="auto"
                  :placeholder="Review.descriptions.body"
                  :rules="[v => !v || v.length <= maxBodyLength || `Maximum ${maxBodyLength} characters`]"
                />
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-btn
            :disabled="loading"
            variant="text"
            @click="close"
          >
            Cancel
          </v-btn>
          <v-spacer />
          <v-btn
            :disabled="!isValid || isLoading"
            :loading="loading"
            type="submit"
            variant="tonal"
          >
            Submit
          </v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </s-dialog>
</template>

<style lang="scss" scoped>
  .rating {
    ::v-deep(.v-rating__wrapper > span) {
      font-size: .8rem;
      margin-top: -1rem;
      opacity: .6;
      position: absolute;
    }
  }

  .review-body {
    ::v-deep(.v-expansion-panel-text__wrapper) {
      padding: 0;
    }
  }
</style>
