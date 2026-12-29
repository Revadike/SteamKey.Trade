const EMPTY_OPTIONS = Object.freeze([]);

const BOOLEAN_FILTER_OPTIONS = Object.freeze([
  { title: 'Yes', value: true },
  { title: 'No', value: false }
]);

const NULL_VALUE_OPTIONS = Object.freeze([
  { value: 'null', title: 'unknown' },
  { value: 'not.null', title: 'known' }
]);

const FILTER_OPERATIONS = Object.freeze({
  String: Object.freeze([
    { value: 'eq', title: 'equals' },
    { value: 'neq', title: 'not equal' },
    { value: 'ilike', title: 'contains' },
    { value: 'like', title: 'matches pattern' },
    { value: 'is', title: 'is (known/unknown)' },
    { value: 'in', title: 'in (multiple values)' }
  ]),
  Number: Object.freeze([
    { value: 'eq', title: 'equals' },
    { value: 'neq', title: 'not equal' },
    { value: 'gt', title: 'greater than' },
    { value: 'gte', title: 'greater than or equal' },
    { value: 'lt', title: 'less than' },
    { value: 'lte', title: 'less than or equal' },
    { value: 'is', title: 'is (known/unknown)' },
    { value: 'in', title: 'in (multiple values)' }
  ]),
  Boolean: Object.freeze([
    { value: 'eq', title: 'equals' },
    { value: 'is', title: 'is (known/unknown)' }
  ]),
  Array: Object.freeze([
    { value: 'cs', title: 'contains' },
    { value: 'cd', title: 'contained by' },
    { value: 'ov', title: 'overlaps' },
    { value: 'is', title: 'is (known/unknown)' }
  ]),
  Object: Object.freeze([
    { value: 'is', title: 'is (known/unknown)' }
  ]),
  Date: Object.freeze([
    { value: 'eq', title: 'equals' },
    { value: 'neq', title: 'not equal' },
    { value: 'gt', title: 'greater than' },
    { value: 'gte', title: 'greater than or equal' },
    { value: 'lt', title: 'less than' },
    { value: 'lte', title: 'less than or equal' },
    { value: 'is', title: 'is (known/unknown)' }
  ])
});

const cloneValue = value => (
  value instanceof Date ? new Date(value) : (Array.isArray(value) ? [...value] : value)
);

const createEmptyFilters = () => ({
  fields: [],
  collections: {
    any: false,
    only: [],
    exclude: []
  }
});

const normalizeFilters = (filters = {}, { fieldFilters = [], includeCollections = true } = {}) => {
  const fieldTypes = new Map(fieldFilters.map(filter => [filter.value, filter.type?.name || 'String']));

  return {
    fields: (filters.fields || []).map((filter) => {
      const value = cloneValue(filter.value);
      const isArrayValue = fieldTypes.get(filter.field) === 'Array'
        && filter.operation !== 'is'
        && value !== null
        && value !== undefined;

      return {
        ...filter,
        value: isArrayValue && !Array.isArray(value) ? [value] : value
      };
    }),
    collections: includeCollections
      ? {
        any: Boolean(filters.collections?.any),
        only: [...(filters.collections?.only || [])],
        exclude: [...(filters.collections?.exclude || [])]
      }
      : createEmptyFilters().collections
  };
};

const getActiveFilterCount = (filters = {}) => (
  (filters.fields?.length || 0)
  + (filters.collections?.only?.length || 0)
  + (filters.collections?.exclude?.length || 0)
);

const hasFilterValue = (value) => {
  if (value === null || value === undefined) {
    return false;
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (typeof value === 'string') {
    return value.trim().length > 0;
  }

  return true;
};

const isFilterComplete = filter => (
  Boolean(filter?.field)
  && Boolean(filter?.operation)
  && hasFilterValue(filter?.value)
);

const getFilterDefinition = (fieldFilters, field) => (
  fieldFilters.find(filter => filter.value === field)
);

const getOperationOptions = (fieldFilters, field) => {
  if (!field) {
    return EMPTY_OPTIONS;
  }

  const typeName = getFilterDefinition(fieldFilters, field)?.type?.name || 'String';
  return FILTER_OPERATIONS[typeName] || EMPTY_OPTIONS;
};

const getFilterValueKind = (fieldFilters, field, operation) => {
  if (operation === 'is') {
    return 'null';
  }

  if (['in', 'cs', 'cd', 'ov'].includes(operation)) {
    return 'multiple';
  }

  const filterDef = getFilterDefinition(fieldFilters, field);
  if (filterDef?.options?.length) {
    return 'options';
  }

  const typeName = filterDef?.type?.name || 'String';
  if (typeName === 'Boolean') {
    return 'boolean';
  }

  if (typeName === 'Date') {
    return 'date';
  }

  if (typeName === 'Number') {
    return 'number';
  }

  return 'text';
};

const getFilterValueOptions = (filterDef = {}) => {
  if (Array.isArray(filterDef.options) && filterDef.options.length > 0) {
    if (typeof filterDef.options[0] === 'object' && filterDef.options[0] !== null) {
      return filterDef.options;
    }

    return filterDef.options
      .filter(option => option !== null && option !== undefined && option !== '')
      .map(option => ({
        title: option.toString(),
        value: option
      }));
  }

  if (filterDef.type?.name === 'Boolean') {
    return BOOLEAN_FILTER_OPTIONS;
  }

  return EMPTY_OPTIONS;
};

const filterHelpers = Object.freeze({
  NULL_VALUE_OPTIONS,
  createEmptyFilters,
  normalizeFilters,
  getActiveFilterCount,
  isFilterComplete,
  getFilterDefinition,
  getOperationOptions,
  getFilterValueKind,
  getFilterValueOptions
});

/**
 * Shared table filter configuration and normalization helpers.
 *
 * @returns {Object} Filter option config and pure filter helpers.
 */
export const useFilters = () => filterHelpers;
