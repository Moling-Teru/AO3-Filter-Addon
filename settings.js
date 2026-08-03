/**
 * AO3 Filter — Settings Page Script (popup.html)
 * Manages extension settings accessible from the browser toolbar popup.
 * Currently supports: button position selection.
 */

(function () {
  'use strict';

  // ── Storage helpers ────────────────────────────────────────────────────────
  function getStorage(keys) {
    return new Promise(resolve => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(keys, resolve);
      } else {
        const result = {};
        keys.forEach(k => {
          const raw = localStorage.getItem(k);
          try { result[k] = raw !== null ? JSON.parse(raw) : undefined; } catch { result[k] = raw; }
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

  // ── Status banner ──────────────────────────────────────────────────────────
  function showStatus(msg, type = 'success') {
    const b = document.getElementById('status-banner');
    if (!b) return;
    b.textContent = msg;
    b.className = `status-banner ${type}`;
    clearTimeout(b._hideTimer);
    b._hideTimer = setTimeout(() => {
      b.className = 'status-banner hidden';
    }, 2500);
  }

  // ── Position picker ────────────────────────────────────────────────────────
  function applyPositionUI(pos) {
    document.querySelectorAll('.pos-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.pos === pos);
    });
  }

  async function initPositionPicker() {
    const stored = await getStorage(['ao3_btn_position']);
    const currentPos = stored.ao3_btn_position || 'bottom-right';
    applyPositionUI(currentPos);

    document.querySelectorAll('.pos-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const pos = btn.dataset.pos;
        applyPositionUI(pos);
        setStorage({ ao3_btn_position: pos });
        showStatus('Button position saved. Reload the page to take effect.', 'success');
      });
    });
  }

  // ── Preset Import/Export ───────────────────────────────────────────────────
  function generateId() {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function initPresetIO() {
    const exportBtn = document.getElementById('export-presets-btn');
    const importBtn = document.getElementById('import-presets-btn');
    const fileInput = document.getElementById('import-presets-file');

    if (exportBtn) {
      exportBtn.addEventListener('click', async () => {
        const stored = await getStorage(['ao3_presets', 'ao3_active_preset_id']);
        const presets = stored.ao3_presets || [];
        if (!presets.length) {
          showStatus('No presets to export.', 'error');
          return;
        }

        const data = {
          version: 1,
          exportedAt: new Date().toISOString(),
          presets: presets,
          activePresetId: stored.ao3_active_preset_id || ''
        };

        const jsonStr = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = new Date().toISOString().slice(0, 10);
        a.download = `ao3_filter_presets_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showStatus(`Exported ${presets.length} preset(s) successfully!`, 'success');
      });
    }

    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => {
        fileInput.click();
      });

      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
          try {
            const text = event.target.result;
            const parsed = JSON.parse(text);

            let incomingPresets = [];

            if (Array.isArray(parsed)) {
              incomingPresets = parsed;
            } else if (parsed && typeof parsed === 'object') {
              if (Array.isArray(parsed.presets)) {
                incomingPresets = parsed.presets;
              } else if (parsed.filters) {
                incomingPresets = [parsed];
              }
            }

            if (!incomingPresets.length) {
              showStatus('Failed to import: Invalid preset file format.', 'error');
              return;
            }

            const stored = await getStorage(['ao3_presets', 'ao3_active_preset_id']);
            let currentPresets = stored.ao3_presets || [];
            const existingIds = new Set(currentPresets.map(p => p.id));

            let addedCount = 0;
            incomingPresets.forEach(p => {
              if (!p || typeof p !== 'object' || !p.filters) return;
              let id = p.id;
              if (!id || existingIds.has(id)) {
                id = generateId();
              }
              existingIds.add(id);
              const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Imported Preset';
              currentPresets.push({
                id: id,
                name: name,
                filters: p.filters
              });
              addedCount++;
            });

            if (addedCount === 0) {
              showStatus('No valid presets found in file.', 'error');
              return;
            }

            const newActiveId = stored.ao3_active_preset_id || (currentPresets[0] ? currentPresets[0].id : '');
            setStorage({
              ao3_presets: currentPresets,
              ao3_active_preset_id: newActiveId
            });

            showStatus(`Successfully imported ${addedCount} preset(s)!`, 'success');
          } catch (err) {
            console.error('[AO3 Filter] Import error:', err);
            showStatus('Failed to import: Invalid JSON file.', 'error');
          } finally {
            fileInput.value = '';
          }
        };
        reader.readAsText(file);
      });
    }
  }

  // ── Init ───────────────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    initPositionPicker();
    initPresetIO();
  });

})();
