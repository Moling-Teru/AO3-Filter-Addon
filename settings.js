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

  // ── Init ───────────────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    initPositionPicker();
  });

})();
