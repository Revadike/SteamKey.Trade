import { escapeCsvValue } from './download.js';
import { formatDate, formatNumber } from '~/assets/js/format';

const EXPORT_FORMATS = Object.freeze([
  {
    id: 'plain',
    label: 'Plain text',
    description: 'One row per line with a custom template',
    icon: 'mdi-format-list-bulleted',
    extension: 'txt',
    mime: 'text/plain',
    kind: 'template',
    defaultTemplate: '{title}',
    allowsFreeformHeader: true
  },
  {
    id: 'markdown-list',
    label: 'Markdown list',
    description: 'Bulleted Markdown list with linked titles',
    icon: 'mdi-language-markdown',
    extension: 'md',
    mime: 'text/markdown',
    kind: 'template',
    defaultTemplate: '- [{title}](https://store.steampowered.com/app/{id})',
    allowsFreeformHeader: true
  },
  {
    id: 'markdown-table',
    label: 'Markdown table',
    description: 'Table using the columns enabled in the table',
    icon: 'mdi-table',
    extension: 'md',
    mime: 'text/markdown',
    kind: 'table',
    allowsFreeformHeader: true
  },
  {
    id: 'bbcode-list',
    label: 'BBCode list',
    description: 'Forum-friendly links using BBCode',
    icon: 'mdi-forum',
    extension: 'txt',
    mime: 'text/plain',
    kind: 'template',
    defaultTemplate: '[url=https://store.steampowered.com/app/{id}]{title}[/url]',
    allowsFreeformHeader: true
  },
  {
    id: 'csv',
    label: 'CSV',
    description: 'Spreadsheet-friendly comma-separated values',
    icon: 'mdi-file-delimited',
    extension: 'csv',
    mime: 'text/csv',
    kind: 'table',
    supportsHeaderOption: true,
    supportsDelimiter: true,
    supportsBom: true
  },
  {
    id: 'tsv',
    label: 'TSV',
    description: 'Tab-separated values for spreadsheets',
    icon: 'mdi-table-large',
    extension: 'tsv',
    mime: 'text/tab-separated-values',
    kind: 'table',
    supportsHeaderOption: true,
    supportsBom: true
  },
  {
    id: 'json',
    label: 'JSON',
    description: 'Structured data preserving raw field values',
    icon: 'mdi-code-json',
    extension: 'json',
    mime: 'application/json',
    kind: 'table',
    supportsPrettyJson: true
  }
]);

const EXPORT_OPTION_CHOICES = Object.freeze({
  emptyValue: [
    { title: 'Empty', value: '' },
    { title: 'Dash (-)', value: '-' },
    { title: 'N/A', value: 'N/A' }
  ],
  booleanStyle: [
    { title: 'Yes / No', value: 'yes-no' },
    { title: 'true / false', value: 'true-false' },
    { title: '✓ / ✗', value: 'icons' }
  ],
  dateFormat: [
    { title: 'YYYY-MM-DD', value: 'iso' },
    { title: 'Month day, year', value: 'locale' }
  ],
  delimiter: [
    { title: 'Comma (,)', value: ',' },
    { title: 'Semicolon (;)', value: ';' },
    { title: 'Pipe (|)', value: '|' }
  ]
});

const normalizeExportOptions = (options = {}) => ({
  includeHeader: options?.includeHeader !== false,
  delimiter: options?.delimiter || ',',
  includeBom: Boolean(options?.includeBom),
  prettyJson: options?.prettyJson !== false,
  emptyValue: options?.emptyValue ?? '',
  booleanStyle: options?.booleanStyle || 'yes-no',
  dateFormat: options?.dateFormat || 'iso',
  includeCurrency: options?.includeCurrency !== false,
  singleLine: Boolean(options?.singleLine),
  singleLineDelimiter: typeof options?.singleLineDelimiter === 'string' ? options.singleLineDelimiter : ',',
  customColumns: Array.isArray(options?.customColumns)
    ? options.customColumns
      .map(column => ({
        title: typeof column?.title === 'string' ? column.title.trim() : '',
        template: typeof column?.template === 'string' ? column.template : ''
      }))
      .filter(column => column.title && column.template.trim())
    : []
});

const getExportFormat = formatId => EXPORT_FORMATS.find(format => format.id === formatId) || EXPORT_FORMATS[0];

const createDefaultExportConfig = (formatId = 'plain') => {
  const format = getExportFormat(formatId);
  return {
    format: format.id,
    template: format.kind === 'template' ? format.defaultTemplate : '',
    headerText: '',
    footerText: '',
    options: normalizeExportOptions()
  };
};

let cachedExportHelpers = null;

const copyTextToClipboard = async (text) => {
  if (!navigator.clipboard?.writeText) {
    throw new Error('Clipboard is not available');
  }

  await navigator.clipboard.writeText(text);
};

/**
 * Collection export format config and rendering helpers.
 *
 * @returns {Object} Export formats, option config, render/validation helpers, and clipboard copy.
 */
export const useExport = () => {
  if (cachedExportHelpers) {
    return cachedExportHelpers;
  }

  const { App, Collection, Tag } = useORM();
  const {
    APP_FIELDS,
    TAG_APP_FIELDS,
    VIRTUAL_APP_FIELDS,
    getAppFieldLabel,
    getAppFieldProperty
  } = useAppTable();

  const priceFields = new Set([
    App.fields.retailPrice,
    App.fields.discountedPrice,
    App.fields.marketPrice,
    App.fields.historicalLow
  ]);
  const dateFields = new Set([
    App.fields.removedAt,
    App.fields.releasedAt,
    App.fields.updatedAt,
    App.fields.createdAt,
    Collection.apps.fields.addedAt,
    'expiry'
  ]);
  const rawNumberFields = new Set([
    App.fields.id,
    App.fields.parentId,
    App.fields.changeNumber
  ]);
  const appFieldKeys = new Set(APP_FIELDS);

  const availableTokens = Object.freeze([
    ...Object.entries(App.fields).map(([property, field]) => Object.freeze({
      token: field,
      label: App.labels[property] || field
    })),
    ...VIRTUAL_APP_FIELDS.map(field => Object.freeze({
      token: field,
      label: getAppFieldLabel(field)
    })),
    ...TAG_APP_FIELDS.map(field => Object.freeze({
      token: field,
      label: getAppFieldLabel(field)
    })),
    Object.freeze({ token: 'tags', label: 'Tags summary' }),
    ...Tag.definitions.map(definition => Object.freeze({
      token: `tag:${definition.slug}`,
      label: `Tag: ${definition.title}`
    }))
  ]);

  const getAppFieldRawValue = (row, fieldKey) => {
    if (!row) {
      return undefined;
    }

    const property = getAppFieldProperty(fieldKey);
    return row[fieldKey] !== undefined ? row[fieldKey] : row[property];
  };

  const getTypeLabel = (value) => {
    if (value === null || value === undefined || value === '') {
      return value;
    }

    const enumKey = Object.keys(App.enums.type).find(key => App.enums.type[key] === value);
    return App.labels[enumKey] || value;
  };

  const formatBoolean = (value, style) => {
    if (style === 'true-false') {
      return value ? 'true' : 'false';
    }

    if (style === 'icons') {
      return value ? '✓' : '✗';
    }

    return value ? 'Yes' : 'No';
  };

  const formatDateValue = (value, dateFormat) => {
    if (dateFormat === 'locale') {
      return formatDate(value, false);
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
  };

  const formatPrice = (value, includeCurrency) => {
    const formatted = formatNumber(value, 2, 2);
    if (formatted === null) {
      return value;
    }

    return includeCurrency ? `$${formatted}` : formatted;
  };

  const formatAppFieldValue = (row, fieldKey, options = {}) => {
    const value = getAppFieldRawValue(row, fieldKey);
    const emptyValue = options.emptyValue ?? '';

    if (fieldKey === App.fields.title && (value === null || value === undefined || value === '') && row?.id !== undefined) {
      return `Unknown App ${row.id}`;
    }

    if (value === null || value === undefined || value === '') {
      return emptyValue;
    }

    if (fieldKey === App.fields.type) {
      return getTypeLabel(value);
    }

    if (Array.isArray(value)) {
      return value.length ? value.join(', ') : emptyValue;
    }

    if (typeof value === 'boolean') {
      return formatBoolean(value, options.booleanStyle);
    }

    if (typeof value === 'number') {
      if (priceFields.has(fieldKey)) {
        return formatPrice(value, options.includeCurrency !== false);
      }

      if (rawNumberFields.has(fieldKey)) {
        return String(value);
      }

      if (TAG_APP_FIELDS.includes(fieldKey)) {
        const display = Tag.formatDisplay(fieldKey, value, { locale: 'en' });
        return display.chipText || Tag.formatNumber(value) || String(value);
      }

      return formatNumber(value) ?? String(value);
    }

    if (dateFields.has(fieldKey)) {
      return formatDateValue(value, options.dateFormat);
    }

    return value;
  };

  const normalizeRowTag = (tag) => {
    const slug = tag?.slug;
    const meta = slug ? Tag.getBySlug(slug) : null;
    if (!meta) {
      return null;
    }

    return {
      slug,
      meta,
      value: Tag.resolveValue(tag, meta)
    };
  };

  const getRowTagEntries = (row) => {
    if (!row) {
      return [];
    }

    if (Array.isArray(row.snapshot?.tags)) {
      return row.snapshot.tags.map(normalizeRowTag).filter(Boolean);
    }

    const tags = [
      ...(row.collection?.[0]?.tags ?? []),
      ...(row[Collection.stockTags.table] ?? [])
    ];
    const seen = new Set();
    return tags.map(normalizeRowTag).filter((entry) => {
      if (!entry) {
        return false;
      }

      const key = `${entry.slug}:${JSON.stringify(entry.value)}`;
      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
  };

  const formatTagDisplayValue = (slug, value, meta, options = {}) => {
    if (meta.valueType === 'boolean') {
      return value ? 'Yes' : '';
    }

    const display = Tag.formatDisplay(slug, value, { locale: 'en' });
    if (meta.valueType === 'date') {
      return formatDateValue(value, options.dateFormat);
    }
    if (meta.valueType === 'number') {
      if (slug === 'playtime' || Tag.COUNT_SLUGS.includes(slug)) {
        return display.chipText || Tag.formatNumber(value);
      }

      return Tag.formatNumber(value);
    }

    return display.chipText || (Array.isArray(value) ? value.join(', ') : String(value ?? ''));
  };

  const formatRowTagSummary = (row, options = {}) => {
    const parts = [];
    for (const { slug, meta, value } of getRowTagEntries(row)) {
      if (meta.valueType === 'boolean' && !value) {
        continue;
      }

      const display = Tag.formatDisplay(slug, value, { locale: 'en' });
      const text = meta.valueType === 'boolean'
        ? meta.title
        : (display.tooltip || `${meta.title}: ${formatTagDisplayValue(slug, value, meta, options)}`);
      if (text && !parts.includes(text)) {
        parts.push(text);
      }
    }

    return parts.join(', ');
  };

  const formatRowTagToken = (row, slug, options = {}) => getRowTagEntries(row)
    .filter(entry => entry.slug === slug)
    .map(({ meta, value }) => formatTagDisplayValue(slug, value, meta, options))
    .filter(Boolean)
    .join(', ');

  const resolveTokenValue = (token, row, options) => {
    if (token === 'tags') {
      return formatRowTagSummary(row, options);
    }
    if (token.startsWith('tag:')) {
      return formatRowTagToken(row, token.slice(4), options);
    }

    const key = token === 'appid' ? App.fields.id : token;
    return appFieldKeys.has(key) ? formatAppFieldValue(row, key, options) ?? '' : undefined;
  };

  const getUnknownTemplateTokens = template => [...new Set((template?.match(/\{([a-zA-Z0-9_:-]+)\}/g) || [])
    .map(token => token.slice(1, -1)))]
    .filter(token => token !== 'appid' && token !== 'tags' && !token.startsWith('tag:') && !appFieldKeys.has(token));

  const renderTemplateRow = (template, row, options) => template.replace(/\{([a-zA-Z0-9_:-]+)\}/g, (match, token) => {
    const value = resolveTokenValue(token, row, options);
    return value === undefined ? match : String(value);
  });

  const getOutputColumns = (columns, options) => [
    ...columns,
    ...(options.customColumns || []).map((column, index) => ({
      key: `custom:${index}`,
      jsonKey: column.title,
      label: column.title,
      template: column.template
    }))
  ];

  const getColumnRawValue = (row, column, options) => (
    column.template
      ? renderTemplateRow(column.template, row, options)
      : getAppFieldRawValue(row, column.key) ?? null
  );

  const getColumnFormattedValue = (row, column, options) => (
    column.template
      ? renderTemplateRow(column.template, row, options)
      : formatAppFieldValue(row, column.key, options)
  );

  const escapeMarkdownCell = value => String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');

  const renderDelimited = (rows, columns, options, delimiter) => {
    const lines = [];
    const outputColumns = getOutputColumns(columns, options);
    if (!outputColumns.length) {
      return '';
    }

    if (options.includeHeader !== false) {
      lines.push(outputColumns.map(column => escapeCsvValue(column.label, delimiter)).join(delimiter));
    }

    rows.forEach((row) => {
      lines.push(outputColumns
        .map(column => escapeCsvValue(getColumnFormattedValue(row, column, options), delimiter))
        .join(delimiter));
    });

    return lines.join('\n');
  };

  const renderMarkdownTable = (rows, columns, options) => {
    const outputColumns = getOutputColumns(columns, options);
    if (!outputColumns.length) {
      return '';
    }

    const header = `| ${outputColumns.map(column => escapeMarkdownCell(column.label)).join(' | ')} |`;
    const separator = `| ${outputColumns.map(() => '---').join(' | ')} |`;
    const lines = [header, separator];

    rows.forEach((row) => {
      const cells = outputColumns.map(column => escapeMarkdownCell(getColumnFormattedValue(row, column, options)));
      lines.push(`| ${cells.join(' | ')} |`);
    });

    return lines.join('\n');
  };

  const renderJson = (rows, columns, options) => {
    const outputColumns = getOutputColumns(columns, options);
    if (!outputColumns.length) {
      return '';
    }

    const values = rows.map((row) => {
      const item = {};
      outputColumns.forEach((column) => {
        item[column.jsonKey || column.key] = getColumnRawValue(row, column, options);
      });
      return item;
    });

    return JSON.stringify(values, null, options.prettyJson === false ? 0 : 2);
  };

  const joinWithFreeform = (body, options) => [options.headerText?.trim(), body, options.footerText?.trim()]
    .filter(Boolean)
    .join('\n\n');

  /**
   * Render export text for a collection app list.
   *
   * @param {Object[]} rows - Raw app rows.
   * @param {Object} config - Export configuration.
   * @param {Object[]} config.columns - Visible app columns.
   * @param {string} config.format - Export format id.
   * @param {string} [config.template] - Row template for list formats.
   * @param {string} [config.headerText] - Optional text prepended to output.
   * @param {string} [config.footerText] - Optional text appended to output.
   * @param {Object} [config.options] - Formatting options.
   * @returns {{ text: string, mime: string, extension: string, lineCount: number, charCount: number, unknownTokens: string[] }}
   */
  const renderExport = (rows = [], config = {}) => {
    const format = getExportFormat(config.format);
    const columns = config.columns || [];
    const options = {
      ...normalizeExportOptions(config.options),
      headerText: config.headerText ?? '',
      footerText: config.footerText ?? ''
    };
    let body = '';
    let unknownTokens = [];

    if (format.kind === 'template') {
      const template = config.template ?? format.defaultTemplate ?? '';
      unknownTokens = getUnknownTemplateTokens(template);
      const separator = options.singleLine ? options.singleLineDelimiter : '\n';
      body = rows.map(row => renderTemplateRow(template, row, options)).join(separator);
      body = joinWithFreeform(body, options);
    } else if (format.id === 'markdown-table') {
      body = joinWithFreeform(renderMarkdownTable(rows, columns, options), options);
    } else if (format.id === 'csv') {
      body = renderDelimited(rows, columns, options, options.delimiter || ',');
    } else if (format.id === 'tsv') {
      body = renderDelimited(rows, columns, options, '\t');
    } else if (format.id === 'json') {
      body = renderJson(rows, columns, options);
    }

    return {
      text: body,
      mime: format.mime,
      extension: format.extension,
      lineCount: body ? body.split('\n').length : 0,
      charCount: body.length,
      unknownTokens
    };
  };

  cachedExportHelpers = Object.freeze({
    EXPORT_FORMATS,
    EXPORT_OPTION_CHOICES,
    normalizeExportOptions,
    getExportFormat,
    createDefaultExportConfig,
    getAvailableExportTokens: () => availableTokens,
    renderExport,
    copyTextToClipboard
  });

  return cachedExportHelpers;
};
