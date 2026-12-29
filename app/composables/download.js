const INVALID_FILENAME_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);

const sanitizeFilename = (filename, extension = 'txt') => {
  const cleanExtension = `${extension ?? ''}`.replace(/^\./, '');
  const suffix = cleanExtension ? `.${cleanExtension}` : '';
  const raw = `${filename ?? ''}`.trim();
  const base = suffix && raw.toLowerCase().endsWith(suffix.toLowerCase())
    ? raw.slice(0, -suffix.length)
    : raw;
  const safeBase = [...base]
    .map(char => (INVALID_FILENAME_CHARS.has(char) || char.charCodeAt(0) < 32 ? '-' : char))
    .join('')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');

  return `${safeBase || 'export'}${suffix}`;
};

export const escapeCsvValue = (value, delimiter = ',') => {
  const stringValue = value === null || value === undefined ? '' : String(value);
  const needsQuoting = stringValue.includes(delimiter)
    || stringValue.includes('"')
    || stringValue.includes('\n')
    || stringValue.includes('\r');

  if (!needsQuoting) {
    return stringValue;
  }

  return `"${stringValue.replace(/"/g, '""')}"`;
};

const renderCsv = (rows = [], columns = [], { delimiter = ',', includeHeader = true } = {}) => {
  const lines = [];

  if (includeHeader) {
    lines.push(columns.map(column => escapeCsvValue(column.label, delimiter)).join(delimiter));
  }

  rows.forEach((row) => {
    lines.push(columns
      .map(column => escapeCsvValue(row?.[column.key], delimiter))
      .join(delimiter));
  });

  return lines.join('\n');
};

const downloadTextFile = ({ filename, extension = 'txt', text, mime = 'text/plain', includeBom = false }) => {
  const blob = new Blob([includeBom ? `\uFEFF${text}` : text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = sanitizeFilename(filename, extension);
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 1000);
};

/**
 * Client-side download helpers for CSV/text exports.
 *
 * @returns {Object} Filename sanitizing, CSV escaping/rendering, and file download helpers.
 */
export const useDownload = () => ({
  sanitizeFilename,
  escapeCsvValue,
  renderCsv,
  downloadTextFile
});
