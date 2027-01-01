/**
 * Resolve a collection's effective type for tag and stock context, matching the
 * server's tradelist hierarchy definition (`get_tradelist_collection_ids`).
 *
 * @param {import('vue').MaybeRefOrGetter<Object|null>} collection - Collection record (or getter/ref).
 * @param {import('vue').MaybeRefOrGetter<string|null>} collectionId - Collection ID (or getter/ref).
 * @returns {{ isTradelistContext: import('vue').ComputedRef<boolean>, effectiveCollectionType: import('vue').ComputedRef<string|undefined> }}
 */
export const useCollectionContext = (collection, collectionId) => {
  const { Collection } = useORM();
  const { data: tradelistCollectionIds } = useSupabaseData('tradelist-collection-ids', {
    userId: () => toValue(collection)?.userId
  });

  const isTradelistContext = computed(() => {
    const current = toValue(collection);
    const id = toValue(collectionId) ?? current?.id;

    return (
      (Boolean(current?.master) && current?.type === Collection.enums.type.tradelist)
      || (id != null && (tradelistCollectionIds.value || []).some(cid => String(cid) === String(id)))
    );
  });

  const effectiveCollectionType = computed(() => {
    if (isTradelistContext.value) {
      return Collection.enums.type.tradelist;
    }

    const type = toValue(collection)?.type;
    return type === Collection.enums.type.tradelist
      ? Collection.enums.type.custom
      : type;
  });

  return {
    isTradelistContext,
    effectiveCollectionType
  };
};
