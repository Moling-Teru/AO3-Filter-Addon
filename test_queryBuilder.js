const assert = require('assert');
const { extractTagId, buildAO3QueryString, DEFAULT_FILTERS } = require('./queryBuilder.js');

console.log('Running queryBuilder tests...');

// 1. Tag ID extraction
assert.strictEqual(
  extractTagId('https://archiveofourown.org/tags/Lappland*s*Texas%20(Arknights)/works'),
  'Lappland*s*Texas%20(Arknights)'
);
assert.strictEqual(
  extractTagId('Lappland*s*Texas%20(Arknights)'),
  'Lappland*s*Texas%20(Arknights)'
);

// 2. Default filters query generation
const defaultUrl = buildAO3QueryString('Lappland*s*Texas%20(Arknights)', {});
assert.strictEqual(
  defaultUrl,
  'https://archiveofourown.org/works?commit=Sort%20and%20Filter&work_search[sort_column]=revised_at&work_search[other_tag_names]=&work_search[excluded_tag_names]=&work_search[crossover]=&work_search[complete]=&work_search[words_from]=&work_search[words_to]=&work_search[date_from]=&work_search[date_to]=&work_search[query]=&work_search[language_id]=&tag_id=Lappland*s*Texas%20(Arknights)'
);

// 3. Multiple archive warnings check (repeated keys requirement)
const warningUrl = buildAO3QueryString('test_tag', {
  include_archive_warning_ids: ['14', '17', '18']
});
assert(warningUrl.includes('include_work_search[archive_warning_ids][]=14&include_work_search[archive_warning_ids][]=17&include_work_search[archive_warning_ids][]=18'));

// 4. Rating IDs check (single include, multiple exclude)
const ratingUrl = buildAO3QueryString('test_tag', {
  include_rating_ids: '13',
  exclude_rating_ids: ['9', '10']
});
assert(ratingUrl.includes('include_work_search[rating_ids][]=13'));
assert(ratingUrl.includes('exclude_work_search[rating_ids][]=9&exclude_work_search[rating_ids][]=10'));

// 5. Multiple tag names comma separated
const tagsUrl = buildAO3QueryString('test_tag', {
  other_tag_names: ['tag-a', 'tag-b'],
  excluded_tag_names: ['tag-c']
});
assert(tagsUrl.includes('work_search[other_tag_names]=tag-a%2Ctag-b'));
assert(tagsUrl.includes('work_search[excluded_tag_names]=tag-c'));

// 6. More Info fields check
const infoUrl = buildAO3QueryString('test_tag', {
  sort_column: 'kudos_count',
  crossover: 'F',
  complete: 'T',
  words_from: 1000,
  words_to: 5000,
  date_from: '2025-01-01',
  date_to: '2026-07-31',
  query: 'fluff AND angst',
  language_id: 'zh'
});
assert(infoUrl.includes('work_search[sort_column]=kudos_count'));
assert(infoUrl.includes('work_search[crossover]=F'));
assert(infoUrl.includes('work_search[complete]=T'));
assert(infoUrl.includes('work_search[words_from]=1000'));
assert(infoUrl.includes('work_search[words_to]=5000'));
assert(infoUrl.includes('work_search[date_from]=2025-01-01'));
assert(infoUrl.includes('work_search[date_to]=2026-07-31'));
assert(infoUrl.includes('work_search[query]=fluff%20AND%20angst'));
assert(infoUrl.includes('work_search[language_id]=zh'));

console.log('All queryBuilder tests PASSED successfully!');
