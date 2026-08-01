/**
 * AO3 Search Filter Panel Script
 * Runs as a content script alongside content.js.
 * All DOM queries operate on the Shadow Root stored in window.__ao3ShadowRoot.
 */

(function () {
  'use strict';

  let root;           // Shadow Root
  let detectedTagId;  // Tag extracted from the current page URL

  // ── Preset state ──────────────────────────────────────────────────────────
  let presets       = [];   // [{ id, name, filters }]
  let activePresetId = '';  // id of the currently selected preset
  let renameMode    = '';   // 'rename' | 'new'

  let state = {
    other_tag_names: [],
    excluded_tag_names: []
  };

  // ── Shadow-root-scoped DOM helpers ────────────────────────────────────────
  function $id(id)        { return root.getElementById(id); }
  function $all(selector) { return root.querySelectorAll(selector); }

  // ── Entry point (async to await preset loading) ───────────────────────────
  async function init(rawTagId) {
    root = window.__ao3ShadowRoot;
    if (!root) { console.error('[AO3 Filter] Shadow root not found'); return; }

    detectedTagId = rawTagId || '';

    initTabs();
    setTagInput(detectedTagId);
    await initPresets();      // load + render + apply active preset
    loadAutoRedirectSetting(); // may auto-navigate — must run after presets are loaded
    bindEvents();
  }

  // Wait for content.js to signal readiness
  if (window.__ao3PanelReady && window.__ao3ShadowRoot) {
    init(window.__ao3DetectedTag || '');
  } else {
    document.addEventListener('ao3-panel-ready', (e) => {
      init(e.detail.tagId || '');
    }, { once: true });
  }

  // ── Tab switching ─────────────────────────────────────────────────────────
  function initTabs() {
    $all('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        $all('.tab-btn').forEach(b => b.classList.remove('active'));
        $all('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = root.getElementById(target);
        if (panel) panel.classList.add('active');
      });
    });
  }

  // ── Tag ID field ──────────────────────────────────────────────────────────
  function setTagInput(rawTag) {
    const input = $id('tag_id_input');
    if (!input) return;
    input.value = rawTag
      ? decodeURIComponent(rawTag)
      : 'Lappland*s*Texas%20(Arknights)';
  }

  // ── Storage helpers ───────────────────────────────────────────────────────
  function getStorage(keys) {
    return new Promise(resolve => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(keys, resolve);
      } else {
        const result = {};
        keys.forEach(k => {
          const raw = localStorage.getItem(k);
          result[k] = raw !== null ? tryParseJSON(raw) : undefined;
        });
        resolve(result);
      }
    });
  }

  function setStorage(obj) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(obj);
    } else {
      Object.entries(obj).forEach(([k, v]) =>
        localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
      );
    }
  }

  // ── Preset management ─────────────────────────────────────────────────────
  function generateId() {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  async function initPresets() {
    const stored = await getStorage(['ao3_presets', 'ao3_active_preset_id', 'ao3_preset']);

    if (stored.ao3_presets && stored.ao3_presets.length > 0) {
      // New multi-preset format already exists
      presets = stored.ao3_presets;
      activePresetId = stored.ao3_active_preset_id || presets[0].id;
    } else if (stored.ao3_preset) {
      // Migrate old single-preset format → new format
      const migrated = {
        id: generateId(),
        name: 'Default',
        filters: stored.ao3_preset.filters
      };
      presets = [migrated];
      activePresetId = migrated.id;
      setStorage({ ao3_presets: presets, ao3_active_preset_id: activePresetId });
    } else {
      presets = [];
      activePresetId = '';
    }

    renderPresetDropdown();
    applyPresetToForm(activePresetId);
  }

  function renderPresetDropdown() {
    const sel = $id('preset-select');
    if (!sel) return;
    sel.innerHTML = '';

    if (presets.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '(No presets — click ＋ to create one)';
      sel.appendChild(opt);
      return;
    }

    presets.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      opt.selected = p.id === activePresetId;
      sel.appendChild(opt);
    });
  }

  function applyPresetToForm(presetId) {
    const preset = presets.find(p => p.id === presetId);
    if (!preset || !preset.filters) return;
    applyFiltersToForm(preset.filters);
  }

  function applyFiltersToForm(f) {
    if (!f) return;

    if (f.sort_column)        $id('sort_column').value        = f.sort_column;
    if (f.include_rating_ids) $id('include_rating_ids').value = f.include_rating_ids;

    const setChecked = (name, vals) => {
      if (!Array.isArray(vals)) return;
      $all(`input[name="${name}"]`).forEach(cb => { cb.checked = vals.includes(cb.value); });
    };
    setChecked('exclude_rating_ids',          f.exclude_rating_ids);
    setChecked('include_archive_warning_ids', f.include_archive_warning_ids);
    setChecked('exclude_archive_warning_ids', f.exclude_archive_warning_ids);
    setChecked('include_category_ids',        f.include_category_ids);
    setChecked('exclude_category_ids',        f.exclude_category_ids);

    if (Array.isArray(f.other_tag_names)) {
      state.other_tag_names = [...f.other_tag_names];
      renderChips('other_tag_names', 'include_tags_chips');
    }
    if (Array.isArray(f.excluded_tag_names)) {
      state.excluded_tag_names = [...f.excluded_tag_names];
      renderChips('excluded_tag_names', 'exclude_tags_chips');
    }

    if (f.crossover  !== undefined) $id('crossover').value  = f.crossover;
    if (f.complete   !== undefined) $id('complete').value   = f.complete;
    if (f.words_from) $id('words_from').value = f.words_from;
    if (f.words_to)   $id('words_to').value   = f.words_to;
    if (f.date_from)  $id('date_from').value  = f.date_from;
    if (f.date_to)    $id('date_to').value    = f.date_to;
    if (f.query)      $id('query').value      = f.query;
    if (f.language_id) $id('language_id').value = f.language_id;

    // Tag input must always reflect the current page URL, not the preset
    setTagInput(detectedTagId);
    updateBadges();
  }

  function savePresetsToStorage() {
    setStorage({ ao3_presets: presets, ao3_active_preset_id: activePresetId });
  }

  // Preset dropdown change
  function onPresetSelectChange() {
    const sel = $id('preset-select');
    if (!sel || !sel.value) return;
    activePresetId = sel.value;
    savePresetsToStorage();
    applyPresetToForm(activePresetId);
    hideRenameRow();
    hideStatus();
  }

  // "Save to Preset" — overwrite active preset's filters
  function saveToActivePreset() {
    if (presets.length === 0) {
      startRenameRow('new'); // no presets yet → open create flow
      return;
    }
    const idx = presets.findIndex(p => p.id === activePresetId);
    if (idx < 0) return;
    presets[idx].filters = getFormData();
    savePresetsToStorage();
    showStatus(`Saved to "${presets[idx].name}"`, 'success');
  }

  // "＋" button — create new preset
  function startNewPreset() {
    $id('preset-name-input').value = `Preset ${presets.length + 1}`;
    startRenameRow('new');
  }

  // "✏" button — rename active preset
  function startRenamePreset() {
    if (presets.length === 0) return;
    const preset = presets.find(p => p.id === activePresetId);
    if (!preset) return;
    $id('preset-name-input').value = preset.name;
    startRenameRow('rename');
  }

  function startRenameRow(mode) {
    renameMode = mode;
    $id('preset-rename-row').classList.remove('hidden');
    const input = $id('preset-name-input');
    input.focus();
    input.select();
  }

  function hideRenameRow() {
    $id('preset-rename-row').classList.add('hidden');
    renameMode = '';
  }

  function confirmRenameRow() {
    const name = $id('preset-name-input').value.trim();
    if (!name) { showStatus('Please enter a preset name.', 'error'); return; }

    if (renameMode === 'new') {
      const preset = { id: generateId(), name, filters: getFormData() };
      presets.push(preset);
      activePresetId = preset.id;
      savePresetsToStorage();
      renderPresetDropdown();
      showStatus(`Created "${name}"`, 'success');
    } else if (renameMode === 'rename') {
      const preset = presets.find(p => p.id === activePresetId);
      if (preset) {
        preset.name = name;
        savePresetsToStorage();
        renderPresetDropdown();
        showStatus(`Renamed to "${name}"`, 'success');
      }
    }
    hideRenameRow();
  }

  // "✕" button — delete active preset
  function deleteActivePreset() {
    if (presets.length === 0) return;
    if (presets.length === 1) {
      showStatus('Cannot delete the only preset.', 'error');
      return;
    }
    const idx = presets.findIndex(p => p.id === activePresetId);
    const deletedName = presets[idx].name;
    presets.splice(idx, 1);
    activePresetId = presets[Math.min(idx, presets.length - 1)].id;
    savePresetsToStorage();
    renderPresetDropdown();
    applyPresetToForm(activePresetId);
    showStatus(`Deleted "${deletedName}"`, 'success');
  }

  // ── Event bindings ────────────────────────────────────────────────────────
  function bindEvents() {
    setupAutocomplete('include_tags_search', 'include_tags_btn',
      'include_tags_results', 'other_tag_names', 'include_tags_chips');
    setupAutocomplete('exclude_tags_search', 'exclude_tags_btn',
      'exclude_tags_results', 'excluded_tag_names', 'exclude_tags_chips');

    $id('btn-search').addEventListener('click', handleSearch);
    $id('btn-save').addEventListener('click', saveToActivePreset);
    $id('btn-reset').addEventListener('click', resetFilters);

    // Preset controls
    $id('preset-select').addEventListener('change', onPresetSelectChange);
    $id('btn-preset-rename').addEventListener('click', startRenamePreset);
    $id('btn-preset-new').addEventListener('click', startNewPreset);
    $id('btn-preset-delete').addEventListener('click', deleteActivePreset);
    $id('btn-preset-name-ok').addEventListener('click', confirmRenameRow);
    $id('btn-preset-name-cancel').addEventListener('click', hideRenameRow);
    $id('preset-name-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter')  { e.preventDefault(); confirmRenameRow(); }
      if (e.key === 'Escape') { hideRenameRow(); }
    });

    // Refresh tag from URL
    $id('btn-refresh-tag').addEventListener('click', () => {
      setTagInput(detectedTagId);
      showStatus('Tag refreshed from current URL.', 'success');
    });

    // Auto-redirect toggle — saved immediately
    $id('auto-redirect-toggle').addEventListener('change', (e) => {
      const enabled = e.target.checked;
      setStorage({ ao3_auto_redirect: enabled });
      showStatus(enabled
        ? 'Auto-redirect ON — will apply selected preset on next tag page visit.'
        : 'Auto-redirect OFF.',
        'success'
      );
    });

    $all('input, select').forEach(elem => {
      elem.addEventListener('change', updateBadges);
    });
  }

  // ── Auto-redirect ─────────────────────────────────────────────────────────
  // LOOP PREVENTION: only fires on /tags/TAG/works (window.__ao3IsTagPath === true).
  // On the resulting /works?tag_id=… page the flag is false, stopping the loop.
  function checkAutoRedirect(isEnabled) {
    if (!isEnabled) return;
    if (!detectedTagId) return;
    if (!window.__ao3IsTagPath) return;

    const activePreset = presets.find(p => p.id === activePresetId);
    if (!activePreset || !activePreset.filters) {
      showStatus('Auto-redirect is ON but no preset is saved yet.', 'error');
      return;
    }
    const targetUrl = buildAO3QueryString(detectedTagId, activePreset.filters);
    showStatus('Auto-redirecting…', 'success');
    setTimeout(() => { window.location.href = targetUrl; }, 200);
  }

  function loadAutoRedirectSetting() {
    const apply = (enabled) => {
      const toggle = $id('auto-redirect-toggle');
      if (toggle) toggle.checked = !!enabled;
      checkAutoRedirect(!!enabled);
    };

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['ao3_auto_redirect'], (result) => apply(result.ao3_auto_redirect));
    } else {
      apply(localStorage.getItem('ao3_auto_redirect') === '1');
    }
  }

  // ── Autocomplete ──────────────────────────────────────────────────────────
  function setupAutocomplete(inputId, btnId, resultsId, stateKey, chipsId) {
    const input      = $id(inputId);
    const btn        = $id(btnId);
    const resultsDiv = $id(resultsId);

    const triggerSearch = async () => {
      const term = input.value.trim();
      if (!term) return;
      await fetchTagAutocomplete(term, resultsDiv, stateKey, chipsId, input);
    };

    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') { e.preventDefault(); await triggerSearch(); }
    });
    btn.addEventListener('click', triggerSearch);

    root.addEventListener('click', (e) => {
      if (!input.contains(e.target) && !resultsDiv.contains(e.target) && !btn.contains(e.target)) {
        resultsDiv.classList.add('hidden');
      }
    });
  }

  async function fetchTagAutocomplete(term, resultsDiv, stateKey, chipsId, inputElem) {
    hideStatus();
    const tagId = $id('tag_id_input').value.trim() || 'all';
    const url   = `https://archiveofourown.org/autocomplete/tag?term=${encodeURIComponent(term)}`;
    try {
      // HTTP headers must be ISO-8859-1 safe — percent-encode the tag ID.
      const safeTagId  = encodeURIComponent(tagId);
      // Read the CSRF token AO3 embeds in every page:
      //   <meta name="csrf-token" content="…">
      const csrfMeta   = document.querySelector('meta[name="csrf-token"]');
      const csrfToken  = csrfMeta ? csrfMeta.getAttribute('content') : '';

      const res = await fetch(url, {
        headers: {
          'Accept':           'application/json, text/javascript, */*; q=0.01',
          'Referer':          `https://archiveofourown.org/tags/${safeTagId}/works`,
          'X-CSRF-Token':     csrfToken,
          'X-Requested-With': 'XMLHttpRequest',
        }
      });
      if (!res.ok) { showStatus(`Autocomplete: HTTP ${res.status}`, 'error'); return; }
      displayAutocompleteResults(await res.json(), resultsDiv, stateKey, chipsId, inputElem);
    } catch (err) {
      showStatus(`Network error: ${err.message}`, 'error');
    }
  }

  function displayAutocompleteResults(items, resultsDiv, stateKey, chipsId, inputElem) {
    resultsDiv.innerHTML = '';
    if (!items || items.length === 0) {
      resultsDiv.innerHTML = '<div class="autocomplete-item">No matching tags found</div>';
      resultsDiv.classList.remove('hidden');
      return;
    }
    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'autocomplete-item';
      div.textContent = item.name || item.id;
      div.addEventListener('click', () => {
        addTagChip(item.name || item.id, stateKey, chipsId);
        resultsDiv.classList.add('hidden');
        inputElem.value = '';
      });
      resultsDiv.appendChild(div);
    });
    resultsDiv.classList.remove('hidden');
  }

  function addTagChip(tagName, stateKey, chipsId) {
    if (!state[stateKey].includes(tagName)) {
      state[stateKey].push(tagName);
      renderChips(stateKey, chipsId);
      updateBadges();
    }
  }

  function removeTagChip(tagName, stateKey, chipsId) {
    state[stateKey] = state[stateKey].filter(t => t !== tagName);
    renderChips(stateKey, chipsId);
    updateBadges();
  }

  function renderChips(stateKey, chipsId) {
    const container = $id(chipsId);
    container.innerHTML = '';
    state[stateKey].forEach(tagName => {
      const chip = document.createElement('div');
      chip.className = 'tag-chip';
      const text = document.createElement('span');
      text.textContent = tagName;
      const removeBtn = document.createElement('button');
      removeBtn.className = 'tag-chip-remove';
      removeBtn.innerHTML = '&times;';
      removeBtn.title = 'Remove';
      removeBtn.addEventListener('click', () => removeTagChip(tagName, stateKey, chipsId));
      chip.appendChild(text);
      chip.appendChild(removeBtn);
      container.appendChild(chip);
    });
  }

  // ── Form data ─────────────────────────────────────────────────────────────
  function getFormData() {
    const getChecked = (name) =>
      Array.from($all(`input[name="${name}"]:checked`)).map(el => el.value);
    return {
      sort_column:                  $id('sort_column').value,
      include_rating_ids:           $id('include_rating_ids').value,
      exclude_rating_ids:           getChecked('exclude_rating_ids'),
      include_archive_warning_ids:  getChecked('include_archive_warning_ids'),
      exclude_archive_warning_ids:  getChecked('exclude_archive_warning_ids'),
      include_category_ids:         getChecked('include_category_ids'),
      exclude_category_ids:         getChecked('exclude_category_ids'),
      other_tag_names:              [...state.other_tag_names],
      excluded_tag_names:           [...state.excluded_tag_names],
      crossover:    $id('crossover').value,
      complete:     $id('complete').value,
      words_from:   $id('words_from').value,
      words_to:     $id('words_to').value,
      date_from:    $id('date_from').value,
      date_to:      $id('date_to').value,
      query:        $id('query').value,
      language_id:  $id('language_id').value
    };
  }

  function updateBadges() {
    const d = getFormData();
    $id('include-count').textContent =
      (d.include_rating_ids ? 1 : 0) +
      d.include_archive_warning_ids.length +
      d.include_category_ids.length +
      d.other_tag_names.length;
    $id('exclude-count').textContent =
      d.exclude_rating_ids.length +
      d.exclude_archive_warning_ids.length +
      d.exclude_category_ids.length +
      d.excluded_tag_names.length;
  }

  // ── Search & navigate ─────────────────────────────────────────────────────
  function handleSearch() {
    const tagInput = $id('tag_id_input').value.trim();
    if (!tagInput) { showStatus('Please enter a Tag ID or URL.', 'error'); return; }
    const targetUrl = buildAO3QueryString(tagInput, getFormData());
    showStatus('Redirecting…', 'success');
    setTimeout(() => { window.location.href = targetUrl; }, 120);
  }

  // ── Reset ─────────────────────────────────────────────────────────────────
  function resetFilters() {
    $all('input[type="checkbox"]').forEach(cb => cb.checked = false);
    $all('input[type="text"], input[type="number"], input[type="date"]').forEach(i => i.value = '');
    $all('select').forEach(sel => sel.selectedIndex = 0);
    state.other_tag_names    = [];
    state.excluded_tag_names = [];
    renderChips('other_tag_names',    'include_tags_chips');
    renderChips('excluded_tag_names', 'exclude_tags_chips');
    $id('sort_column').value = 'revised_at';
    setTagInput(detectedTagId);
    updateBadges();
    showStatus('Filters reset to default.', 'success');
  }

  // ── Utilities ─────────────────────────────────────────────────────────────
  function showStatus(msg, type = 'info') {
    const b = $id('status-banner');
    b.textContent = msg;
    b.className   = `status-banner ${type}`;
  }
  function hideStatus() {
    $id('status-banner').className = 'status-banner hidden';
  }
  function tryParseJSON(str) {
    try { return JSON.parse(str); } catch { return null; }
  }
})();
