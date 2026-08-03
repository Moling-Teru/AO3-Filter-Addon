/**
 * AO3 Search Query Builder
 * Builds output URL based on specifications in preset.txt
 */

const DEFAULT_FILTERS = {
  sort_column: 'revised_at',
  include_rating_ids: '',
  exclude_rating_ids: '',
  include_archive_warning_ids: [],
  exclude_archive_warning_ids: [],
  include_category_ids: [],
  exclude_category_ids: [],
  other_tag_names: [],
  excluded_tag_names: [],
  crossover: '',
  complete: '',
  words_from: '',
  words_to: '',
  date_from: '',
  date_to: '',
  query: '',
  language_id: ''
};

/**
 * Extracts tag_id from an AO3 works URL or returns input if it's already tag_id
 * Input formats:
 * - https://archiveofourown.org/tags/Lappland*s*Texas%20(Arknights)/works
 * - Lappland*s*Texas%20(Arknights)
 */
function extractTagId(urlOrTagId) {
  if (!urlOrTagId) return '';
  const trimmed = urlOrTagId.trim();
  const match = trimmed.match(/\/tags\/(.+?)\/works/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

/**
 * Unescapes AO3 encoded tag_id into human readable format for UI display.
 * Rules (from development/escape.txt):
 *   *a* -> &
 *   *d* -> .
 *   *s* -> /
 *   *q* -> ?
 */
function unescapeTagId(tagId) {
  if (!tagId) return '';
  let str = tagId.trim();
  str = extractTagId(str);
  try {
    str = decodeURIComponent(str);
  } catch (e) {}
  return str
    .replace(/\*a\*/g, '&')
    .replace(/\*d\*/g, '.')
    .replace(/\*s\*/g, '/')
    .replace(/\*q\*/g, '?');
}

/**
 * Escapes human readable tag text back into AO3 encoded tag_id for requests.
 * Rules (from development/escape.txt):
 *   & -> *a*
 *   . -> *d*
 *   / -> *s*
 *   ? -> *q*
 */
function escapeTagId(text) {
  if (!text) return '';
  let str = text.trim();
  str = extractTagId(str);

  // Replace unescaped special characters with AO3 escape codes
  str = str
    .replace(/&/g, '*a*')
    .replace(/\./g, '*d*')
    .replace(/\//g, '*s*')
    .replace(/\?/g, '*q*');

  // If str is not already percent-encoded, encode spaces and special characters for URL parameter
  if (!/%[0-9A-Fa-f]{2}/.test(str)) {
    str = encodeURIComponent(str);
  }

  return str;
}

/**
 * Builds the URL query string according to preset.txt rules
 * @param {string} tagId - tag ID extracted from original URL or user readable input
 * @param {Object} filters - filter settings
 * @returns {string} Full destination URL: /works?...
 */
function buildAO3QueryString(tagId, filters = {}) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const cleanTagId = escapeTagId(tagId);

  const params = [];

  // 12. commit: Default key-value pair
  params.push(`commit=${encodeURIComponent('Sort and Filter')}`);

  // 1. work_search[sort_column]: Default 'revised_at'
  const sortCol = f.sort_column || 'revised_at';
  params.push(`work_search[sort_column]=${encodeURIComponent(sortCol)}`);

  // 5.1 work_search[other_tag_names]: Keep empty
  const otherTags = Array.isArray(f.other_tag_names) ? f.other_tag_names.join(',') : (f.other_tag_names || '');
  params.push(`work_search[other_tag_names]=${encodeURIComponent(otherTags)}`);

  // 5.2 work_search[excluded_tag_names]: Keep empty
  const excludedTags = Array.isArray(f.excluded_tag_names) ? f.excluded_tag_names.join(',') : (f.excluded_tag_names || '');
  params.push(`work_search[excluded_tag_names]=${encodeURIComponent(excludedTags)}`);

  // 6. work_search[crossover]: Keep empty
  params.push(`work_search[crossover]=${encodeURIComponent(f.crossover || '')}`);

  // 7. work_search[complete]: Keep empty
  params.push(`work_search[complete]=${encodeURIComponent(f.complete || '')}`);

  // 8.1 work_search[words_from]: Keep empty
  params.push(`work_search[words_from]=${encodeURIComponent(f.words_from ?? '')}`);

  // 8.2 work_search[words_to]: Keep empty
  params.push(`work_search[words_to]=${encodeURIComponent(f.words_to ?? '')}`);

  // 9.1 work_search[date_from]: Keep empty
  params.push(`work_search[date_from]=${encodeURIComponent(f.date_from || '')}`);

  // 9.2 work_search[date_to]: Keep empty
  params.push(`work_search[date_to]=${encodeURIComponent(f.date_to || '')}`);

  // 10. work_search[query]: Keep empty
  params.push(`work_search[query]=${encodeURIComponent(f.query || '')}`);

  // 11. work_search[language_id]: Keep empty
  params.push(`work_search[language_id]=${encodeURIComponent(f.language_id || '')}`);

  // 2.1 include_work_search[rating_ids][]: Remove if empty (single value)
  const incRating = Array.isArray(f.include_rating_ids) ? f.include_rating_ids[0] : f.include_rating_ids;
  if (incRating) {
    params.push(`include_work_search[rating_ids][]=${encodeURIComponent(incRating)}`);
  }

  // 3.1 include_work_search[archive_warning_ids][]: Remove if empty, repeat key if multiple
  if (Array.isArray(f.include_archive_warning_ids)) {
    f.include_archive_warning_ids.forEach(id => {
      if (id !== undefined && id !== null && id !== '') {
        params.push(`include_work_search[archive_warning_ids][]=${encodeURIComponent(id)}`);
      }
    });
  }

  // 4.1 include_work_search[category_ids][]: Remove if empty, repeat key if multiple
  if (Array.isArray(f.include_category_ids)) {
    f.include_category_ids.forEach(id => {
      if (id !== undefined && id !== null && id !== '') {
        params.push(`include_work_search[category_ids][]=${encodeURIComponent(id)}`);
      }
    });
  }

  // 2.2 exclude_work_search[rating_ids][]: Remove if empty, repeat key if multiple
  const excRatings = Array.isArray(f.exclude_rating_ids) ? f.exclude_rating_ids : (f.exclude_rating_ids ? [f.exclude_rating_ids] : []);
  excRatings.forEach(id => {
    if (id !== undefined && id !== null && id !== '') {
      params.push(`exclude_work_search[rating_ids][]=${encodeURIComponent(id)}`);
    }
  });

  // 3.2 exclude_work_search[archive_warning_ids][]: Remove if empty, repeat key if multiple
  if (Array.isArray(f.exclude_archive_warning_ids)) {
    f.exclude_archive_warning_ids.forEach(id => {
      if (id !== undefined && id !== null && id !== '') {
        params.push(`exclude_work_search[archive_warning_ids][]=${encodeURIComponent(id)}`);
      }
    });
  }

  // 4.2 exclude_work_search[category_ids][]: Remove if empty, repeat key if multiple
  if (Array.isArray(f.exclude_category_ids)) {
    f.exclude_category_ids.forEach(id => {
      if (id !== undefined && id !== null && id !== '') {
        params.push(`exclude_work_search[category_ids][]=${encodeURIComponent(id)}`);
      }
    });
  }

  // 13. tag_id
  params.push(`tag_id=${cleanTagId}`);

  return `/works?${params.join('&')}`;
}

// Support CommonJS & Browser environment
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_FILTERS,
    extractTagId,
    unescapeTagId,
    escapeTagId,
    buildAO3QueryString
  };
}
