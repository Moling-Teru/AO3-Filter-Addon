/**
 * AO3 Content Script
 * Injects the filter panel directly into the page via Shadow DOM,
 * avoiding CSP restrictions that block chrome-extension:// iframes.
 */

(function () {
  const currentUrl = window.location.href;

  // Pattern 1: https://archiveofourown.org/tags/<TAG>/works
  const pathMatch  = currentUrl.match(/\/tags\/(.+?)\/works/);

  // Pattern 2: https://archiveofourown.org/works?...&tag_id=<TAG>&...
  const queryMatch = new URLSearchParams(window.location.search).get('tag_id');

  // Prefer path match; fall back to query parameter
  const rawTagId = pathMatch ? pathMatch[1] : (queryMatch || '');

  console.log('[AO3 Filter Plugin] Detected Tag:', decodeURIComponent(rawTagId) || '(none)');

  if (document.getElementById('ao3-plugin-host')) return;

  // ── Shadow DOM host ────────────────────────────────────────────────────────
  const host = document.createElement('div');
  host.id = 'ao3-plugin-host';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; top: 0; left: 0;';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  // ── Styles ─────────────────────────────────────────────────────────────────
  // NOTE: Use :host (not :root) for CSS custom properties in Shadow DOM.
  //       :root inside a shadow stylesheet doesn't match the shadow tree.
  const style = document.createElement('style');
  style.textContent = `
    :host {
      --bg-primary:   #18191c;
      --bg-secondary: #222429;
      --bg-tertiary:  #2d3037;
      --accent:       #990000;
      --accent-hover: #b30000;
      --accent-light: rgba(153,0,0,0.25);
      --text-primary: #f0f2f5;
      --text-muted:   #a0a5b1;
      --border:       #383c48;
      --danger:       #e53935;
      --success:      #43a047;
      --radius-sm:    4px;
      --radius-md:    8px;
      --font:         -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      --shadow:       0 4px 12px rgba(0,0,0,0.4);
    }

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    /* ── Trigger button ── */
    #ao3-trigger-btn {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: var(--accent);
      color: #fff;
      border: none;
      padding: 10px 16px;
      border-radius: 20px;
      font-weight: 700;
      font-size: 13px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.45);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font);
      user-select: none;
      transition: background-color 0.2s, transform 0.15s;
      z-index: 2147483647;
    }
    #ao3-trigger-btn:hover { background: var(--accent-hover); transform: translateY(-1px); }
    #ao3-trigger-btn:active { transform: translateY(0); }

    /* ── Panel ── */
    #ao3-panel {
      position: fixed;
      bottom: 74px;
      right: 24px;
      width: 440px;
      max-width: calc(100vw - 32px);
      max-height: calc(100vh - 110px);
      background-color: var(--bg-primary);
      color: var(--text-primary);
      font-family: var(--font);
      font-size: 13px;
      line-height: 1.4;
      border-radius: 12px;
      box-shadow: 0 8px 40px rgba(0,0,0,0.6);
      overflow: hidden;
      display: none;
      flex-direction: column;
      z-index: 2147483646;
    }
    #ao3-panel.open { display: flex; }

    .app-container {
      display: flex;
      flex-direction: column;
      height: 100%;
      max-height: calc(100vh - 110px);
      padding: 12px;
      gap: 10px;
      overflow: hidden;
    }

    /* Header */
    .app-header {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .header-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ao3-icon { color: var(--accent); flex-shrink: 0; }
    .header-title {
      font-weight: 700;
      font-size: 15px;
      flex: 1;
    }
    .close-btn {
      background: none;
      border: none;
      color: var(--text-muted);
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
      transition: color 0.15s, background 0.15s;
    }
    .close-btn:hover { color: #fff; background: var(--danger); }

    .tag-input-group { display: flex; align-items: center; gap: 8px; }
    .tag-input-group label { font-size: 11px; color: var(--text-muted); white-space: nowrap; flex-shrink: 0; }
    .tag-input-group .input-row { display: flex; flex: 1; gap: 5px; }
    .tag-input-group input {
      flex: 1;
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-primary);
      padding: 5px 9px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      outline: none;
    }
    .tag-input-group input:focus { border-color: var(--accent); }
    .btn-refresh {
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-muted);
      padding: 0 8px;
      border-radius: var(--radius-sm);
      font-size: 15px;
      cursor: pointer;
      line-height: 1;
      display: flex;
      align-items: center;
      transition: color 0.15s;
      flex-shrink: 0;
    }
    .btn-refresh:hover { color: var(--accent); border-color: var(--accent); }

    /* Tabs */
    .tabs-nav {
      flex-shrink: 0;
      display: flex;
      background: var(--bg-secondary);
      border-radius: var(--radius-md);
      padding: 3px;
      gap: 4px;
    }
    .tab-btn {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      background: transparent;
      border: none;
      color: var(--text-muted);
      padding: 7px 4px;
      border-radius: var(--radius-sm);
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
      transition: all 0.2s;
    }
    .tab-btn:hover { color: var(--text-primary); background: rgba(255,255,255,0.05); }
    .tab-btn.active { background: var(--accent); color: #fff; box-shadow: var(--shadow); }
    .tab-badge {
      background: rgba(255,255,255,0.2);
      border-radius: 10px;
      padding: 1px 6px;
      font-size: 10px;
      font-weight: 700;
    }

    /* Status banner */
    .status-banner { flex-shrink: 0; padding: 7px 11px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; }
    .status-banner.error   { background: rgba(229,57,53,0.15);  border: 1px solid var(--danger);  color: #ff8a80; }
    .status-banner.success { background: rgba(67,160,71,0.15);  border: 1px solid var(--success); color: #a5d6a7; }
    .status-banner.hidden  { display: none; }

    /* Scrollable content */
    .tabs-content {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding-right: 4px;
    }
    .tabs-content::-webkit-scrollbar { width: 5px; }
    .tabs-content::-webkit-scrollbar-track { background: var(--bg-primary); }
    .tabs-content::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }

    .tab-panel { display: none; flex-direction: column; gap: 12px; }
    .tab-panel.active { display: flex; }

    /* Form */
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--bg-secondary);
      padding: 10px;
      border-radius: var(--radius-md);
      border: 1px solid var(--border);
    }
    .section-label { font-weight: 600; font-size: 12px; color: var(--text-primary); }
    .label-with-link { display: flex; justify-content: space-between; align-items: center; }
    .help-link { color: #64b5f6; text-decoration: none; font-size: 11px; }
    .help-link:hover { text-decoration: underline; }

    .select-input, input[type="text"], input[type="number"], input[type="date"] {
      width: 100%;
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-primary);
      padding: 7px 10px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      outline: none;
      transition: border-color 0.2s;
    }
    .select-input:focus, input[type="text"]:focus, input[type="number"]:focus, input[type="date"]:focus {
      border-color: var(--accent);
    }
    .grid-2col { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .checkbox-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
    .checkbox-label { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-muted); cursor: pointer; user-select: none; }
    .checkbox-label:hover { color: var(--text-primary); }
    .checkbox-label input[type="checkbox"] { accent-color: var(--accent); width: 14px; height: 14px; cursor: pointer; }

    /* Autocomplete */
    .autocomplete-container { position: relative; }
    .input-with-button { display: flex; gap: 6px; }
    .input-with-button input { flex: 1; }
    .btn-sm {
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-primary);
      padding: 0 12px;
      border-radius: var(--radius-sm);
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-sm:hover { background: var(--accent); border-color: var(--accent); color: #fff; }
    .autocomplete-results {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      max-height: 150px;
      overflow-y: auto;
      z-index: 100;
      box-shadow: var(--shadow);
      margin-top: 2px;
    }
    .autocomplete-results.hidden { display: none; }
    .autocomplete-item { padding: 6px 10px; font-size: 11px; cursor: pointer; border-bottom: 1px solid rgba(255,255,255,0.05); }
    .autocomplete-item:hover { background: var(--accent); color: #fff; }

    /* Tag chips */
    .tag-chips-container { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .tag-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--accent-light); border: 1px solid var(--accent); color: #fff; padding: 2px 8px; border-radius: 12px; font-size: 11px; }
    .tag-chip-remove { background: none; border: none; color: var(--text-muted); font-weight: bold; cursor: pointer; font-size: 13px; line-height: 1; padding: 0 2px; }
    .tag-chip-remove:hover { color: #fff; }

    /* Footer */
    .app-footer {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }
    .btn { padding: 9px 16px; border-radius: var(--radius-sm); font-weight: 600; font-size: 13px; cursor: pointer; border: none; transition: all 0.2s; display: flex; align-items: center; justify-content: center; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); box-shadow: 0 2px 8px rgba(153,0,0,0.4); }
    .secondary-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .btn-secondary { background: var(--bg-secondary); border: 1px solid var(--border); color: var(--text-primary); }
    .btn-secondary:hover { background: var(--bg-tertiary); }
    .btn-outline { background: transparent; border: 1px solid var(--border); color: var(--text-muted); }
    .btn-outline:hover { color: var(--danger); border-color: var(--danger); }

    /* Auto-redirect toggle row */
    .auto-redirect-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 8px 10px;
    }
    .auto-redirect-info { display: flex; flex-direction: column; gap: 2px; }
    .auto-redirect-title { font-size: 12px; font-weight: 600; color: var(--text-primary); }
    .auto-redirect-desc  { font-size: 10px; color: var(--text-muted); }

    /* Toggle switch */
    .toggle-switch { position: relative; width: 38px; height: 22px; flex-shrink: 0; }
    .toggle-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .toggle-slider {
      position: absolute;
      inset: 0;
      background: var(--border);
      border-radius: 22px;
      cursor: pointer;
      transition: background-color 0.2s;
    }
    .toggle-slider::before {
      content: '';
      position: absolute;
      left: 3px;
      top: 3px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #fff;
      transition: transform 0.2s;
      box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    }
    .toggle-switch input:checked + .toggle-slider { background: var(--accent); }
    .toggle-switch input:checked + .toggle-slider::before { transform: translateX(16px); }

    /* ── Preset management bar ── */
    .preset-bar { display: flex; align-items: center; gap: 6px; }
    .preset-label { font-size: 11px; color: var(--text-muted); white-space: nowrap; flex-shrink: 0; }
    .preset-select {
      flex: 1;
      min-width: 0;
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-primary);
      padding: 5px 8px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      outline: none;
      cursor: pointer;
    }
    .preset-select:focus { border-color: var(--accent); }
    .btn-icon {
      background: var(--bg-tertiary);
      border: 1px solid var(--border);
      color: var(--text-muted);
      width: 28px;
      height: 28px;
      border-radius: var(--radius-sm);
      cursor: pointer;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.15s;
      padding: 0;
      line-height: 1;
    }
    .btn-icon:hover { color: #fff; border-color: var(--accent); background: var(--accent); }
    .btn-icon.btn-green:hover { background: var(--success); border-color: var(--success); color: #fff; }
    .btn-icon.btn-red:hover   { background: var(--danger);  border-color: var(--danger);  color: #fff; }
    .preset-rename-row { display: flex; gap: 6px; align-items: center; }
    .preset-rename-row.hidden { display: none; }
    .preset-rename-row input {
      flex: 1;
      background: var(--bg-tertiary);
      border: 1px solid var(--accent);
      color: var(--text-primary);
      padding: 5px 9px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      outline: none;
    }
  `;
  shadow.appendChild(style);

  // ── Trigger button ─────────────────────────────────────────────────────────
  const triggerBtn = document.createElement('button');
  triggerBtn.id = 'ao3-trigger-btn';
  triggerBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="18" height="18" style="vertical-align:middle;fill:currentColor;">
      <path d="M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z"/>
    </svg>
    <span>AO3 Quick Filter</span>
  `;
  shadow.appendChild(triggerBtn);

  // ── Panel ──────────────────────────────────────────────────────────────────
  const panel = document.createElement('div');
  panel.id = 'ao3-panel';
  panel.innerHTML = `
    <div class="app-container">
      <header class="app-header">
        <div class="header-row">
          <svg class="ao3-icon" viewBox="0 0 24 24" width="20" height="20">
            <path fill="currentColor" d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <span class="header-title">AO3 Work Search</span>
          <button id="ao3-close-btn" class="close-btn" title="Close panel">&#x2715;</button>
        </div>
        <div class="tag-input-group">
          <label for="tag_id_input">Tag&nbsp;ID:</label>
          <div class="input-row">
            <input type="text" id="tag_id_input" placeholder="e.g. Lappland*s*Texas%20(Arknights)">
            <button type="button" id="btn-refresh-tag" class="btn-refresh" title="Re-detect tag from current URL">&#x21BA;</button>
          </div>
        </div>
      </header>

      <nav class="tabs-nav">
        <button class="tab-btn active" data-tab="tab-include">
          <span>Include</span><span class="tab-badge" id="include-count">0</span>
        </button>
        <button class="tab-btn" data-tab="tab-exclude">
          <span>Exclude</span><span class="tab-badge" id="exclude-count">0</span>
        </button>
        <button class="tab-btn" data-tab="tab-more"><span>More</span></button>
      </nav>

      <div id="status-banner" class="status-banner hidden"></div>

      <main class="tabs-content">
        <!-- INCLUDE -->
        <section id="tab-include" class="tab-panel active">
          <div class="form-group">
            <label class="section-label">2.1 Include Rating</label>
            <select id="include_rating_ids" class="select-input">
              <option value="">Any Rating (Default)</option>
              <option value="9">Not Rated</option>
              <option value="10">General Audiences</option>
              <option value="11">Teen And Up Audiences</option>
              <option value="12">Mature</option>
              <option value="13">Explicit</option>
            </select>
          </div>
          <div class="form-group">
            <label class="section-label">3.1 Include Archive Warnings</label>
            <div class="checkbox-grid">
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="14"> Creator Chose Not To Use Warnings</label>
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="16"> No Archive Warnings Apply</label>
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="17"> Graphic Depictions Of Violence</label>
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="18"> Major Character Death</label>
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="19"> Rape/Non-Con</label>
              <label class="checkbox-label"><input type="checkbox" name="include_archive_warning_ids" value="20"> Underage Sex</label>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">4.1 Include Categories</label>
            <div class="checkbox-grid">
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="21"> Gen</label>
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="22"> F/M</label>
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="23"> M/M</label>
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="116"> F/F</label>
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="2246"> Multi</label>
              <label class="checkbox-label"><input type="checkbox" name="include_category_ids" value="24"> Other</label>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">5.1 Other Tags to Include</label>
            <div class="autocomplete-container">
              <div class="input-with-button">
                <input type="text" id="include_tags_search" placeholder="Type tag & press Enter…" autocomplete="off">
                <button type="button" id="include_tags_btn" class="btn-sm">Search</button>
              </div>
              <div id="include_tags_results" class="autocomplete-results hidden"></div>
            </div>
            <div id="include_tags_chips" class="tag-chips-container"></div>
          </div>
        </section>

        <!-- EXCLUDE -->
        <section id="tab-exclude" class="tab-panel">
          <div class="form-group">
            <label class="section-label">2.2 Exclude Rating</label>
            <div class="checkbox-grid">
              <label class="checkbox-label"><input type="checkbox" name="exclude_rating_ids" value="9"> Not Rated</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_rating_ids" value="10"> General Audiences</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_rating_ids" value="11"> Teen And Up Audiences</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_rating_ids" value="12"> Mature</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_rating_ids" value="13"> Explicit</label>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">3.2 Exclude Archive Warnings</label>
            <div class="checkbox-grid">
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="14"> Creator Chose Not To Use Warnings</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="16"> No Archive Warnings Apply</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="17"> Graphic Depictions Of Violence</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="18"> Major Character Death</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="19"> Rape/Non-Con</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_archive_warning_ids" value="20"> Underage Sex</label>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">4.2 Exclude Categories</label>
            <div class="checkbox-grid">
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="21"> Gen</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="22"> F/M</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="23"> M/M</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="116"> F/F</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="2246"> Multi</label>
              <label class="checkbox-label"><input type="checkbox" name="exclude_category_ids" value="24"> Other</label>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">5.2 Tags to Exclude</label>
            <div class="autocomplete-container">
              <div class="input-with-button">
                <input type="text" id="exclude_tags_search" placeholder="Type tag & press Enter…" autocomplete="off">
                <button type="button" id="exclude_tags_btn" class="btn-sm">Search</button>
              </div>
              <div id="exclude_tags_results" class="autocomplete-results hidden"></div>
            </div>
            <div id="exclude_tags_chips" class="tag-chips-container"></div>
          </div>
        </section>

        <!-- MORE -->
        <section id="tab-more" class="tab-panel">
          <div class="form-group">
            <label class="section-label">1. Sort By</label>
            <select id="sort_column" class="select-input">
              <option value="revised_at" selected>Date Updated (Default)</option>
              <option value="created_at">Date Posted</option>
              <option value="authors_to_sort_on">Creator</option>
              <option value="title_to_sort_on">Title</option>
              <option value="word_count">Word Count</option>
              <option value="hits">Hits</option>
              <option value="kudos_count">Kudos</option>
              <option value="comments_count">Comments</option>
              <option value="bookmarks_count">Bookmarks</option>
            </select>
          </div>
          <div class="grid-2col">
            <div class="form-group">
              <label class="section-label">6. Crossover</label>
              <select id="crossover" class="select-input">
                <option value="">Include Crossovers (Default)</option>
                <option value="T">Show Only Crossovers</option>
                <option value="F">Exclude Crossovers</option>
              </select>
            </div>
            <div class="form-group">
              <label class="section-label">7. Completion</label>
              <select id="complete" class="select-input">
                <option value="">All Works (Default)</option>
                <option value="T">Complete Works Only</option>
                <option value="F">Works in Progress Only</option>
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">8. Word Count Range</label>
            <div class="grid-2col">
              <input type="number" id="words_from" placeholder="From" min="0">
              <input type="number" id="words_to" placeholder="To" min="0">
            </div>
          </div>
          <div class="form-group">
            <label class="section-label">9. Date Range (YYYY-MM-DD)</label>
            <div class="grid-2col">
              <input type="date" id="date_from">
              <input type="date" id="date_to">
            </div>
          </div>
          <div class="form-group">
            <div class="label-with-link">
              <label class="section-label">10. Search Within Results</label>
              <a href="https://archiveofourown.org/help/work-search-text-help.html" target="_blank" rel="noopener" class="help-link">Search Help ?</a>
            </div>
            <input type="text" id="query" placeholder="e.g. happy ending">
          </div>
          <div class="form-group">
            <label class="section-label">11. Language</label>
            <select id="language_id" class="select-input">
              <option value="">Any Language (Default)</option>
              <option value="zh">简体中文</option>
              <option value="en">English</option>
              <option value="de">Deutsch</option>
              <option value="fr">Français</option>
              <option value="it">Italiano</option>
              <option value="ja">日本語</option>
              <option value="ru">Русский</option>
              <option value="tr">Türkçe</option>
              <option value="yue">中文-粤语</option>
            </select>
          </div>
        </section>
      </main>

      <footer class="app-footer">
        <!-- Preset selector row -->
        <div class="preset-bar">
          <span class="preset-label">Preset:</span>
          <select id="preset-select" class="preset-select"></select>
          <button type="button" id="btn-preset-rename" class="btn-icon" title="Rename preset">&#x270F;</button>
          <button type="button" id="btn-preset-new"    class="btn-icon btn-green" title="New preset from current filters">&#xFF0B;</button>
          <button type="button" id="btn-preset-delete" class="btn-icon btn-red"   title="Delete preset">&#x2715;</button>
        </div>
        <!-- Inline rename / create input (hidden until needed) -->
        <div id="preset-rename-row" class="preset-rename-row hidden">
          <input type="text" id="preset-name-input" placeholder="Preset name…" maxlength="40">
          <button type="button" id="btn-preset-name-ok"     class="btn-sm">OK</button>
          <button type="button" id="btn-preset-name-cancel" class="btn-sm">Cancel</button>
        </div>
        <!-- Main action -->
        <button type="button" id="btn-search" class="btn btn-primary">Sort and Filter</button>
        <div class="secondary-actions">
          <button type="button" id="btn-save"  class="btn btn-secondary">Save to Preset</button>
          <button type="button" id="btn-reset" class="btn btn-outline">Reset</button>
        </div>
        <!-- Auto-redirect toggle -->
        <div class="auto-redirect-row">
          <div class="auto-redirect-info">
            <span class="auto-redirect-title">Auto-redirect on page load</span>
            <span class="auto-redirect-desc">Applies the selected preset when visiting a tag page</span>
          </div>
          <label class="toggle-switch" title="Toggle auto-redirect">
            <input type="checkbox" id="auto-redirect-toggle">
            <span class="toggle-slider"></span>
          </label>
        </div>
      </footer>
    </div>
  `;
  shadow.appendChild(panel);

  // ── Toggle panel ───────────────────────────────────────────────────────────
  triggerBtn.addEventListener('click', () => panel.classList.toggle('open'));
  shadow.getElementById('ao3-close-btn').addEventListener('click', () => panel.classList.remove('open'));

  // ── Expose to popup.js ─────────────────────────────────────────────────────
  window.__ao3ShadowRoot  = shadow;
  window.__ao3DetectedTag = rawTagId; // raw encoded tag from URL (path or query)
  window.__ao3IsTagPath   = !!pathMatch; // true only for /tags/TAG/works — used to prevent auto-redirect loops
  window.__ao3PanelReady  = true;
  document.dispatchEvent(new CustomEvent('ao3-panel-ready', {
    detail: { tagId: rawTagId }
  }));
})();
