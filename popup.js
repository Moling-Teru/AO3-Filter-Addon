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
  let presets = [];   // [{ id, name, filters }]
  let activePresetId = '';  // id of the currently selected preset
  let renameMode = '';   // 'rename' | 'new'

  let state = {
    other_tag_names: [],
    excluded_tag_names: []
  };

  // ── Shadow-root-scoped DOM helpers ────────────────────────────────────────
  function $id(id) { return root.getElementById(id); }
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
    checkMirrorNotice();
  }

  function checkMirrorNotice() {
    if (window.location.hostname.includes('nlzq.one')) {
      showStatus('提示：当前站点 (nlzq.one) 缺少 CSRF Token，不支持 Additional Tag 筛选与自动联想。', 'error');
    }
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

    // Fixed "None" sentinel at the top — selected whenever no preset is active
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = presets.length === 0
      ? 'None (no presets, click + to create one)'
      : 'None';
    noneOpt.selected = activePresetId === '';
    sel.appendChild(noneOpt);

    presets.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      opt.selected = p.id === activePresetId;
      sel.appendChild(opt);
    });
  }

  /** Switch the active preset to "None" and reflect it in the dropdown. */
  function setActivePresetNone() {
    activePresetId = '';
    const sel = $id('preset-select');
    if (sel) sel.value = '';
  }

  function applyPresetToForm(presetId) {
    const preset = presets.find(p => p.id === presetId);
    if (!preset || !preset.filters) return;
    applyFiltersToForm(preset.filters);
  }

  function applyFiltersToForm(f) {
    if (!f) return;

    if (f.sort_column) $id('sort_column').value = f.sort_column;
    if (f.include_rating_ids) $id('include_rating_ids').value = f.include_rating_ids;

    const setChecked = (name, vals) => {
      if (!Array.isArray(vals)) return;
      $all(`input[name="${name}"]`).forEach(cb => { cb.checked = vals.includes(cb.value); });
    };
    setChecked('exclude_rating_ids', f.exclude_rating_ids);
    setChecked('include_archive_warning_ids', f.include_archive_warning_ids);
    setChecked('exclude_archive_warning_ids', f.exclude_archive_warning_ids);
    setChecked('include_category_ids', f.include_category_ids);
    setChecked('exclude_category_ids', f.exclude_category_ids);

    if (Array.isArray(f.other_tag_names)) {
      state.other_tag_names = [...f.other_tag_names];
      renderChips('other_tag_names', 'include_tags_chips');
    }
    if (Array.isArray(f.excluded_tag_names)) {
      state.excluded_tag_names = [...f.excluded_tag_names];
      renderChips('excluded_tag_names', 'exclude_tags_chips');
    }

    if (f.crossover !== undefined) $id('crossover').value = f.crossover;
    if (f.complete !== undefined) $id('complete').value = f.complete;
    if (f.words_from) $id('words_from').value = f.words_from;
    if (f.words_to) $id('words_to').value = f.words_to;
    if (f.date_from) $id('date_from').value = f.date_from;
    if (f.date_to) $id('date_to').value = f.date_to;
    if (f.query) $id('query').value = f.query;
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

  // ── Save Preset Modal ───────────────────────────────────────────────────────
  function openSaveModal() {
    const modal = $id('preset-save-modal');
    if (!modal) return;

    const radioExisting = $id('radio-save-existing');
    const radioNew = $id('radio-save-new');
    const selectElem = $id('save-preset-select');
    const inputElem = $id('save-preset-name-input');

    selectElem.innerHTML = '';
    presets.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === activePresetId) {
        opt.selected = true;
      }
      selectElem.appendChild(opt);
    });

    if (presets.length > 0) {
      radioExisting.disabled = false;
      radioExisting.checked = true;
      radioNew.checked = false;
      selectElem.disabled = false;
      inputElem.disabled = true;
      inputElem.value = '';
    } else {
      radioExisting.disabled = true;
      radioExisting.checked = false;
      radioNew.checked = true;
      selectElem.disabled = true;
      inputElem.disabled = false;
      inputElem.value = 'Preset 1';
    }

    modal.classList.remove('hidden');
    if (radioNew.checked) {
      inputElem.focus();
      inputElem.select();
    }
  }

  function closeSaveModal() {
    const modal = $id('preset-save-modal');
    if (modal) modal.classList.add('hidden');
  }

  function onSaveRadioChange(mode) {
    const selectElem = $id('save-preset-select');
    const inputElem = $id('save-preset-name-input');

    if (mode === 'existing') {
      selectElem.disabled = false;
      inputElem.disabled = true;
    } else {
      selectElem.disabled = true;
      inputElem.disabled = false;
      if (!inputElem.value.trim()) {
        inputElem.value = `Preset ${presets.length + 1}`;
      }
      inputElem.focus();
      inputElem.select();
    }
  }

  function confirmSaveModal() {
    const radioExisting = $id('radio-save-existing');
    const isExisting = radioExisting && radioExisting.checked;

    if (isExisting) {
      const selectElem = $id('save-preset-select');
      const targetId = selectElem.value;
      const preset = presets.find(p => p.id === targetId);
      if (!preset) {
        showStatus('Please select a preset to save to.', 'error');
        return;
      }
      preset.filters = getFormData();
      activePresetId = targetId;
      savePresetsToStorage();
      renderPresetDropdown();
      closeSaveModal();
      showStatus(`Saved to "${preset.name}"`, 'success');
    } else {
      const inputElem = $id('save-preset-name-input');
      const name = inputElem.value.trim();
      if (!name) {
        showStatus('Please enter a preset name.', 'error');
        return;
      }
      if (name.toLowerCase() === 'none') {
        showStatus('"None" is a reserved name. Please choose a different name.', 'error');
        return;
      }
      const newPreset = {
        id: generateId(),
        name: name,
        filters: getFormData()
      };
      presets.push(newPreset);
      activePresetId = newPreset.id;
      savePresetsToStorage();
      renderPresetDropdown();
      closeSaveModal();
      showStatus(`Created and saved to "${name}"`, 'success');
    }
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
    if (name.toLowerCase() === 'none') {
      showStatus('"None" is a reserved name. Please choose a different name.', 'error');
      return;
    }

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

  // "↓" button — export all presets to a JSON file
  function exportPresets() {
    if (presets.length === 0) {
      showStatus('No presets to export.', 'error');
      return;
    }
    const payload = JSON.stringify({ version: 1, presets }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ts = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ao3-presets-${ts}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus(`Exported ${presets.length} preset(s).`, 'success');
  }

  // "↑" button — import presets from a JSON file
  function importPresets(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      let parsed;
      try {
        parsed = JSON.parse(e.target.result);
      } catch {
        showStatus('Import failed: invalid JSON file.', 'error');
        return;
      }

      // Accept both { version, presets: [...] } and bare array
      const incoming = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.presets) ? parsed.presets : null);

      if (!incoming || incoming.length === 0) {
        showStatus('Import failed: no valid presets found.', 'error');
        return;
      }

      // Normalise — ensure every entry has id, name, filters
      const normalised = incoming
        .filter(p => p && p.name && p.filters)
        .map(p => ({ id: generateId(), name: String(p.name), filters: p.filters }));

      if (normalised.length === 0) {
        showStatus('Import failed: preset entries missing name or filters.', 'error');
        return;
      }

      // Merge strategy: append, deduplicating by name (imported wins)
      const existing = presets.filter(
        ex => !normalised.some(n => n.name === ex.name)
      );
      presets = [...existing, ...normalised];
      if (!presets.find(p => p.id === activePresetId)) {
        activePresetId = presets[0].id;
      }
      savePresetsToStorage();
      renderPresetDropdown();
      applyPresetToForm(activePresetId);
      showStatus(`Imported ${normalised.length} preset(s). Duplicates (by name) were overwritten.`, 'success');
    };
    reader.readAsText(file);
  }

  // ── Event bindings ────────────────────────────────────────────────────────
  function bindEvents() {
    setupAutocomplete('include_tags_search', 'include_tags_btn',
      'include_tags_results', 'other_tag_names', 'include_tags_chips');
    setupAutocomplete('exclude_tags_search', 'exclude_tags_btn',
      'exclude_tags_results', 'excluded_tag_names', 'exclude_tags_chips');

    $id('btn-search').addEventListener('click', handleSearch);
    $id('btn-save').addEventListener('click', openSaveModal);
    $id('btn-reset').addEventListener('click', resetFilters);

    // Save Modal controls
    if ($id('btn-save-modal-close')) $id('btn-save-modal-close').addEventListener('click', closeSaveModal);
    if ($id('btn-save-modal-cancel')) $id('btn-save-modal-cancel').addEventListener('click', closeSaveModal);
    if ($id('btn-save-modal-confirm')) $id('btn-save-modal-confirm').addEventListener('click', confirmSaveModal);

    if ($id('radio-save-existing')) {
      $id('radio-save-existing').addEventListener('change', () => onSaveRadioChange('existing'));
    }
    if ($id('radio-save-new')) {
      $id('radio-save-new').addEventListener('change', () => onSaveRadioChange('new'));
    }
    if ($id('save-preset-name-input')) {
      $id('save-preset-name-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); confirmSaveModal(); }
        if (e.key === 'Escape') { closeSaveModal(); }
      });
    }
    if ($id('preset-save-modal')) {
      $id('preset-save-modal').addEventListener('click', (e) => {
        if (e.target === $id('preset-save-modal')) closeSaveModal();
      });
    }

    // Preset controls
    $id('preset-select').addEventListener('change', onPresetSelectChange);
    $id('btn-preset-rename').addEventListener('click', startRenamePreset);
    $id('btn-preset-new').addEventListener('click', startNewPreset);
    $id('btn-preset-delete').addEventListener('click', deleteActivePreset);
    $id('btn-preset-name-ok').addEventListener('click', confirmRenameRow);
    $id('btn-preset-name-cancel').addEventListener('click', hideRenameRow);
    $id('preset-name-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); confirmRenameRow(); }
      if (e.key === 'Escape') { hideRenameRow(); }
    });

    // Export / Import
    $id('btn-preset-export').addEventListener('click', exportPresets);
    $id('btn-preset-import').addEventListener('click', () => {
      $id('preset-import-input').value = '';
      $id('preset-import-input').click();
    });
    $id('preset-import-input').addEventListener('change', (e) => {
      importPresets(e.target.files[0]);
    });

    // Refresh tag from URL + parse current filter params into UI
    $id('btn-refresh-tag').addEventListener('click', () => {
      setTagInput(detectedTagId);
      const parsed = parseFiltersFromUrl(window.location.search);
      if (parsed) {
        applyFiltersToForm(parsed);
        setActivePresetNone();
        showStatus('Tag and filters refreshed from current URL.', 'success');
      } else {
        showStatus('Tag refreshed from current URL.', 'success');
      }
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
      // Skip the preset-select itself — switching presets should NOT mark as None
      if (elem.id === 'preset-select') {
        elem.addEventListener('change', updateBadges);
        return;
      }
      elem.addEventListener('change', () => {
        setActivePresetNone();
        updateBadges();
      });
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
    const input = $id(inputId);
    const btn = $id(btnId);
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
    if (window.location.hostname.includes('nlzq.one')) {
      showStatus('提示：当前站点 (nlzq.one) 缺少 CSRF Token，不支持 Additional Tag 自动搜索与联想。', 'error');
      return;
    }
    const tagId = $id('tag_id_input').value.trim() || 'all';
    const origin = window.location.origin;
    const url = `${origin}/autocomplete/tag?term=${encodeURIComponent(term)}`;
    try {
      // HTTP headers must be ISO-8859-1 safe — percent-encode the tag ID.
      const safeTagId = encodeURIComponent(tagId);
      // Read the CSRF token AO3 embeds in every page:
      //   <meta name="csrf-token" content="…">
      const csrfMeta = document.querySelector('meta[name="csrf-token"]');
      const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Referer': `${origin}/tags/${safeTagId}/works`,
          'X-CSRF-Token': csrfToken,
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
      setActivePresetNone();
      renderChips(stateKey, chipsId);
      updateBadges();
    }
  }

  function removeTagChip(tagName, stateKey, chipsId) {
    state[stateKey] = state[stateKey].filter(t => t !== tagName);
    setActivePresetNone();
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
      sort_column: $id('sort_column').value,
      include_rating_ids: $id('include_rating_ids').value,
      exclude_rating_ids: getChecked('exclude_rating_ids'),
      include_archive_warning_ids: getChecked('include_archive_warning_ids'),
      exclude_archive_warning_ids: getChecked('exclude_archive_warning_ids'),
      include_category_ids: getChecked('include_category_ids'),
      exclude_category_ids: getChecked('exclude_category_ids'),
      other_tag_names: [...state.other_tag_names],
      excluded_tag_names: [...state.excluded_tag_names],
      crossover: $id('crossover').value,
      complete: $id('complete').value,
      words_from: $id('words_from').value,
      words_to: $id('words_to').value,
      date_from: $id('date_from').value,
      date_to: $id('date_to').value,
      query: $id('query').value,
      language_id: $id('language_id').value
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
    state.other_tag_names = [];
    state.excluded_tag_names = [];
    renderChips('other_tag_names', 'include_tags_chips');
    renderChips('excluded_tag_names', 'exclude_tags_chips');
    $id('sort_column').value = 'revised_at';
    setTagInput(detectedTagId);
    updateBadges();
    showStatus('Filters reset to default.', 'success');
  }

  // ── Parse filters from URL ────────────────────────────────────────────────
  /**
   * Parses AO3 work-search query parameters from a URL search string and
   * returns a filters object compatible with applyFiltersToForm().
   *
   * Supported params (see development/preset.txt):
   *   work_search[sort_column]
   *   include_work_search[rating_ids][]          (single value)
   *   exclude_work_search[rating_ids][]          (multiple values)
   *   include/exclude_work_search[archive_warning_ids][]
   *   include/exclude_work_search[category_ids][]
   *   work_search[other_tag_names]               (comma-separated)
   *   work_search[excluded_tag_names]            (comma-separated)
   *   work_search[crossover]
   *   work_search[complete]
   *   work_search[words_from]
   *   work_search[words_to]
   *   work_search[date_from]
   *   work_search[date_to]
   *   work_search[query]
   *   work_search[language_id]
   *
   * Returns null if the query string is empty or contains no recognisable
   * filter params (so the caller can decide whether to show a status message).
   */
  function parseFiltersFromUrl(search) {
    if (!search || search === '?') return null;

    // Use URLSearchParams for robust decoding.
    const params = new URLSearchParams(search);

    const filters = {
      sort_column: '',
      include_rating_ids: '',
      exclude_rating_ids: [],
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

    let found = false;

    params.forEach((value, key) => {
      // work_search[sort_column]
      if (key === 'work_search[sort_column]') {
        filters.sort_column = value; found = true;
      }
      // include_work_search[rating_ids][] — single select
      else if (key === 'include_work_search[rating_ids][]') {
        filters.include_rating_ids = value; found = true;
      }
      // exclude_work_search[rating_ids][] — multiple
      else if (key === 'exclude_work_search[rating_ids][]') {
        filters.exclude_rating_ids.push(value); found = true;
      }
      // include_work_search[archive_warning_ids][]
      else if (key === 'include_work_search[archive_warning_ids][]') {
        filters.include_archive_warning_ids.push(value); found = true;
      }
      // exclude_work_search[archive_warning_ids][]
      else if (key === 'exclude_work_search[archive_warning_ids][]') {
        filters.exclude_archive_warning_ids.push(value); found = true;
      }
      // include_work_search[category_ids][]
      else if (key === 'include_work_search[category_ids][]') {
        filters.include_category_ids.push(value); found = true;
      }
      // exclude_work_search[category_ids][]
      else if (key === 'exclude_work_search[category_ids][]') {
        filters.exclude_category_ids.push(value); found = true;
      }
      // work_search[other_tag_names]  — comma-separated
      else if (key === 'work_search[other_tag_names]') {
        filters.other_tag_names = value
          ? value.split(',').map(t => t.trim()).filter(Boolean)
          : [];
        found = true;
      }
      // work_search[excluded_tag_names] — comma-separated
      else if (key === 'work_search[excluded_tag_names]') {
        filters.excluded_tag_names = value
          ? value.split(',').map(t => t.trim()).filter(Boolean)
          : [];
        found = true;
      }
      // work_search[crossover]
      else if (key === 'work_search[crossover]') {
        filters.crossover = value; found = true;
      }
      // work_search[complete]
      else if (key === 'work_search[complete]') {
        filters.complete = value; found = true;
      }
      // work_search[words_from]
      else if (key === 'work_search[words_from]') {
        filters.words_from = value; found = true;
      }
      // work_search[words_to]
      else if (key === 'work_search[words_to]') {
        filters.words_to = value; found = true;
      }
      // work_search[date_from]
      else if (key === 'work_search[date_from]') {
        filters.date_from = value; found = true;
      }
      // work_search[date_to]
      else if (key === 'work_search[date_to]') {
        filters.date_to = value; found = true;
      }
      // work_search[query]
      else if (key === 'work_search[query]') {
        filters.query = value; found = true;
      }
      // work_search[language_id]
      else if (key === 'work_search[language_id]') {
        filters.language_id = value; found = true;
      }
    });

    return found ? filters : null;
  }

  // ── Utilities ─────────────────────────────────────────────────────────────
  function showStatus(msg, type = 'info') {
    const b = $id('status-banner');
    b.textContent = msg;
    b.className = `status-banner ${type}`;
  }
  function hideStatus() {
    $id('status-banner').className = 'status-banner hidden';
  }
  function tryParseJSON(str) {
    try { return JSON.parse(str); } catch { return null; }
  }
})();
