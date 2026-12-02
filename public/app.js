'use strict';

(() => {
  const STORAGE_KEYS = {
    entries: 'dataEntryLite.entries.v1',
    draft: 'dataEntryLite.draft.v1',
    adminEmail: 'dataEntryLite.adminEmail.v1',
    colorScheme: 'color-scheme'
  };

  // DOM references
  const themeToggle = document.getElementById('themeToggle');
  const smtpStatusBtn = document.getElementById('smtpStatusBtn');
  const smtpStatusText = document.getElementById('smtpStatusText');
  const dataForm = document.getElementById('dataForm');
  const formHeading = document.getElementById('form-heading');
  const draftIndicator = document.getElementById('draftIndicator');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const submitBtn = document.getElementById('submitBtn');
  const submitBtnLabel = document.getElementById('submitBtnLabel');
  const saveLocalBtn = document.getElementById('saveLocalBtn');
  const saveLocalLabel = document.getElementById('saveLocalLabel');
  const exportSingleBtn = document.getElementById('exportSingleBtn');
  const clearBtn = document.getElementById('clearBtn');

  const ledgerStats = document.getElementById('ledgerStats');
  const searchInput = document.getElementById('searchInput');
  const categoryFilter = document.getElementById('categoryFilter');
  const clearAllEntriesBtn = document.getElementById('clearAllEntriesBtn');
  const emptyState = document.getElementById('emptyState');
  const tableWrapper = document.getElementById('tableWrapper');
  const entriesBody = document.getElementById('entriesBody');

  const exportAllXlsxBtn = document.getElementById('exportAllXlsxBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const importBtn = document.getElementById('importBtn');
  const importFileInput = document.getElementById('importFileInput');

  const confirmDialog = document.getElementById('confirmDialog');
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmMessage = document.getElementById('confirmMessage');
  const confirmOkBtn = document.getElementById('confirmOkBtn');

  const smtpDialog = document.getElementById('smtpDialog');
  const smtpDialogBody = document.getElementById('smtpDialogBody');
  const sendTestEmailBtn = document.getElementById('sendTestEmailBtn');

  const toastRegion = document.getElementById('toastRegion');
  const srAnnouncer = document.getElementById('srAnnouncer');

  // Application state
  let entries = loadEntries();
  let editingId = null;
  let smtpState = { emailConfigured: false, smtpVerified: false };

  // =========================================================================
  // 1. Two-State Dark Mode Toggle (respecting system preference & cross-tab sync)
  // =========================================================================
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

  function getStoredScheme() {
    try {
      const val = localStorage.getItem(STORAGE_KEYS.colorScheme);
      return val === 'light' || val === 'dark' ? val : null;
    } catch {
      return null;
    }
  }

  function applyScheme(scheme) {
    if (colorSchemeMeta) {
      colorSchemeMeta.content = scheme || 'light dark';
    }
  }

  function toggleTheme() {
    const systemScheme = darkMedia.matches ? 'dark' : 'light';
    const renderedScheme = getStoredScheme() || systemScheme;
    const targetScheme = renderedScheme === 'dark' ? 'light' : 'dark';

    try {
      if (targetScheme === systemScheme) {
        localStorage.removeItem(STORAGE_KEYS.colorScheme);
        applyScheme(null);
      } else {
        localStorage.setItem(STORAGE_KEYS.colorScheme, targetScheme);
        applyScheme(targetScheme);
      }
    } catch {
      applyScheme(targetScheme);
    }
  }

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEYS.colorScheme) {
      applyScheme(getStoredScheme());
    }
  });

  themeToggle.addEventListener('click', toggleTheme);

  // =========================================================================
  // 2. Native <dialog> light-dismiss fallback & confirmation helper
  // =========================================================================
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    }
  }

  function askConfirm({ title, message, confirmLabel = 'Confirm' }) {
    return new Promise((resolve) => {
      confirmTitle.textContent = title;
      confirmMessage.textContent = message;
      confirmOkBtn.textContent = confirmLabel;
      confirmDialog.returnValue = '';

      const onClose = () => {
        const result = confirmDialog.returnValue === 'confirm';
        confirmDialog.returnValue = '';
        resolve(result);
      };

      confirmDialog.addEventListener('close', onClose, { once: true });
      confirmDialog.showModal();
    });
  }

  // =========================================================================
  // 3. Top-Layer Popover Toast Notifications with ariaNotify() fallback
  // =========================================================================
  const activeToasts = [];
  let lastTriggerBeforeToast = null;

  function announceText(text) {
    if (typeof document.ariaNotify === 'function') {
      document.ariaNotify(text);
    } else if (srAnnouncer) {
      srAnnouncer.textContent = '';
      setTimeout(() => {
        srAnnouncer.textContent = text;
      }, 40);
    }
  }

  function layoutToasts() {
    let offset = 20;
    for (let i = activeToasts.length - 1; i >= 0; i--) {
      const el = activeToasts[i];
      el.style.setProperty('--toast-offset', `${offset}px`);
      offset += (el.offsetHeight || 52) + 10;
    }
  }

  function dismissToast(toast, wasManual = false) {
    const idx = activeToasts.indexOf(toast);
    if (idx === -1) return;
    activeToasts.splice(idx, 1);

    if (toast._timer) clearTimeout(toast._timer);
    const hadFocus = toast.contains(document.activeElement);

    if (typeof toast.hidePopover === 'function' && toast.matches(':popover-open')) {
      try {
        toast.hidePopover();
      } catch {
        toast.classList.remove('toast-open');
      }
    } else {
      toast.classList.remove('toast-open');
    }

    if (wasManual && hadFocus) {
      const nextToast = activeToasts[activeToasts.length - 1];
      if (nextToast) {
        nextToast.querySelector('.toast-close')?.focus();
      } else if (lastTriggerBeforeToast && document.contains(lastTriggerBeforeToast)) {
        lastTriggerBeforeToast.focus();
      }
    }

    setTimeout(() => {
      toast.remove();
      layoutToasts();
    }, 220);
  }

  function showToast(message, type = 'success') {
    if (document.querySelector('dialog[open]')) {
      announceText(message);
      return;
    }

    lastTriggerBeforeToast = document.activeElement;
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const toast = document.createElement('div');
    toast.id = id;
    toast.className = 'toast';
    toast.dataset.type = type;
    toast.setAttribute('popover', 'manual');

    const textSpan = document.createElement('span');
    textSpan.className = 'toast-text';
    textSpan.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.setAttribute('popovertarget', id);
    closeBtn.setAttribute('popovertargetaction', 'hide');
    closeBtn.textContent = '×';

    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      dismissToast(toast, true);
    });

    toast.append(textSpan, closeBtn);
    toastRegion.append(toast);
    activeToasts.push(toast);

    if (typeof toast.showPopover === 'function') {
      try {
        toast.showPopover();
      } catch {
        toast.classList.add('toast-open');
      }
    } else {
      toast.classList.add('toast-open');
    }

    layoutToasts();
    announceText(message);

    // Pause auto-dismiss while focused or hovered
    const startTimer = () => {
      toast._timer = setTimeout(() => {
        if (!toast.contains(document.activeElement) && !toast.matches(':hover')) {
          dismissToast(toast, false);
        }
      }, type === 'error' ? 7000 : 4500);
    };

    toast.addEventListener('mouseenter', () => clearTimeout(toast._timer));
    toast.addEventListener('focusin', () => clearTimeout(toast._timer));
    toast.addEventListener('mouseleave', startTimer);
    toast.addEventListener('focusout', startTimer);
    startTimer();
  }

  // =========================================================================
  // 4. Accessible Deferred Validation (:user-invalid + ARIA sync + fallback)
  // =========================================================================
  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyMap = new WeakMap();
  const flaggedSet = new WeakSet();
  const announcedSet = new WeakSet();
  let errorAnnounceTimer;
  let lastAnnouncedField;

  function linkError(el, shown) {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  }

  function spokenText(node) {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy
      .querySelectorAll('[role="img"][aria-label]')
      .forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
    return copy.textContent.replace(/\s+/g, ' ').trim();
  }

  function announceFieldError(el) {
    const errEl = document.getElementById(el.dataset.error);
    if (!errEl) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(errorAnnounceTimer);
    lastAnnouncedField = el;
    errorAnnounceTimer = setTimeout(() => {
      announceText(label + spokenText(errEl));
    }, 450);
  }

  function syncFieldAria(el, announce = false) {
    if (!el.matches?.('input, select, textarea')) return;
    const isInvalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : el.classList.contains('user-invalid-fallback');

    if (isInvalid) {
      if (announce && !announcedSet.has(el)) {
        announceFieldError(el);
        announcedSet.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flaggedSet.add(el);
    } else if (flaggedSet.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flaggedSet.delete(el);
      announcedSet.delete(el);
      if (lastAnnouncedField === el) {
        clearTimeout(errorAnnounceTimer);
      }
    }
  }

  function setupValidation() {
    dataForm.querySelectorAll('input, select, textarea').forEach((el) => {
      el.setAttribute('aria-invalid', 'false');
    });

    if (!supportsUserInvalid) {
      const updateFallback = (el) => {
        const valid = el.validity.valid;
        el.classList.toggle('user-invalid-fallback', !valid);
        el.classList.toggle('user-valid-fallback', valid);
        syncFieldAria(el, !valid);
      };

      dataForm.addEventListener(
        'blur',
        (e) => {
          const el = e.target;
          if (!el.checkValidity) return;
          const st = dirtyMap.get(el) || { interacted: false, blurred: false };
          st.blurred = true;
          dirtyMap.set(el, st);
          if (st.interacted) updateFallback(el);
        },
        true
      );

      dataForm.addEventListener('input', (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyMap.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirtyMap.set(el, st);
        if (st.blurred) updateFallback(el);
      });

      dataForm.addEventListener(
        'invalid',
        (e) => {
          dirtyMap.set(e.target, { interacted: true, blurred: true });
          updateFallback(e.target);
        },
        true
      );
    } else {
      dataForm.addEventListener('blur', (e) => syncFieldAria(e.target, true), true);
      dataForm.addEventListener('input', (e) => {
        if (e.target.hasAttribute('aria-invalid')) syncFieldAria(e.target);
      });
      dataForm.addEventListener('change', (e) => syncFieldAria(e.target, true), true);
      dataForm.addEventListener(
        'invalid',
        (e) => {
          announcedSet.add(e.target);
          syncFieldAria(e.target);
        },
        true
      );
    }

    dataForm.addEventListener('reset', () => {
      setTimeout(() => {
        dataForm.querySelectorAll('input, select, textarea').forEach((el) => {
          dirtyMap.delete(el);
          el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
          syncFieldAria(el);
        });
      });
    });
  }

  function validateFormFields({ requireYourEmail = true } = {}) {
    const yourEmailInput = dataForm.elements.yourEmail;
    const prevRequired = yourEmailInput.required;
    yourEmailInput.required = requireYourEmail;

    let firstInvalid = null;
    for (const el of dataForm.elements) {
      if (!el.matches?.('input, select, textarea')) continue;
      if (!el.checkValidity()) {
        el.dispatchEvent(new Event('invalid', { cancelable: true }));
        if (!supportsUserInvalid) {
          el.classList.add('user-invalid-fallback');
        }
        syncFieldAria(el);
        if (!firstInvalid) firstInvalid = el;
      }
    }

    yourEmailInput.required = prevRequired;
    if (firstInvalid) {
      firstInvalid.focus();
      showToast('Please fix the highlighted fields before continuing.', 'error');
      return false;
    }
    return true;
  }

  // =========================================================================
  // 5. Storage & Form Helpers
  // =========================================================================
  function loadEntries() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.entries);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveEntries() {
    try {
      localStorage.setItem(STORAGE_KEYS.entries, JSON.stringify(entries));
    } catch {
      showToast('Could not persist entries to browser storage.', 'warning');
    }
  }

  function collectFormData() {
    const fd = new FormData(dataForm);
    return {
      firstName: String(fd.get('firstName') || '').trim(),
      lastName: String(fd.get('lastName') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      company: String(fd.get('company') || '').trim(),
      position: String(fd.get('position') || '').trim(),
      category: String(fd.get('category') || 'General').trim() || 'General',
      address: String(fd.get('address') || '').trim(),
      yourEmail: String(fd.get('yourEmail') || '').trim(),
      clientEmail: String(fd.get('clientEmail') || '').trim(),
      notes: String(fd.get('notes') || '').trim(),
      attachExcel: Boolean(dataForm.elements.attachExcel?.checked)
    };
  }

  function populateForm(record) {
    const fields = [
      'firstName',
      'lastName',
      'email',
      'phone',
      'company',
      'position',
      'category',
      'address',
      'yourEmail',
      'clientEmail',
      'notes'
    ];
    for (const key of fields) {
      const el = dataForm.elements[key];
      if (el && record[key] !== undefined) {
        el.value = record[key];
      }
    }
  }

  function saveDraft() {
    if (editingId) return;
    try {
      const data = collectFormData();
      localStorage.setItem(STORAGE_KEYS.draft, JSON.stringify(data));
      if (data.yourEmail) {
        localStorage.setItem(STORAGE_KEYS.adminEmail, data.yourEmail);
      }
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      draftIndicator.textContent = `Draft saved at ${time}`;
    } catch {
      /* Ignore storage quota errors */
    }
  }

  function restoreDraft() {
    try {
      const rawDraft = localStorage.getItem(STORAGE_KEYS.draft);
      if (rawDraft) {
        populateForm(JSON.parse(rawDraft));
        draftIndicator.textContent = 'Restored saved draft';
      }
      const rememberedAdmin = localStorage.getItem(STORAGE_KEYS.adminEmail);
      if (rememberedAdmin && !dataForm.elements.yourEmail.value) {
        dataForm.elements.yourEmail.value = rememberedAdmin;
      }
    } catch {
      /* Ignore corrupted draft */
    }
  }

  function resetFormPreservingAdmin() {
    const adminEmail = dataForm.elements.yourEmail.value.trim();
    const attachChecked = dataForm.elements.attachExcel.checked;
    dataForm.reset();
    if (adminEmail) {
      dataForm.elements.yourEmail.value = adminEmail;
      try {
        localStorage.setItem(STORAGE_KEYS.adminEmail, adminEmail);
      } catch {}
    }
    dataForm.elements.attachExcel.checked = attachChecked;
    try {
      localStorage.removeItem(STORAGE_KEYS.draft);
    } catch {}
    exitEditMode();
    draftIndicator.textContent = 'Draft auto-saves locally';
  }

  function enterEditMode(entry) {
    editingId = entry.id;
    populateForm(entry);
    formHeading.textContent = `Editing: ${entry.firstName} ${entry.lastName}`;
    draftIndicator.textContent = 'Updating saved record';
    cancelEditBtn.classList.remove('hidden');
    saveLocalLabel.textContent = 'Update Local';
    submitBtnLabel.textContent = smtpState.emailConfigured ? 'Update & Email' : 'Update Entry';
    dataForm.elements.firstName.focus();
  }

  function exitEditMode() {
    editingId = null;
    formHeading.textContent = 'New Entry';
    cancelEditBtn.classList.add('hidden');
    saveLocalLabel.textContent = 'Save Locally';
    submitBtnLabel.textContent = smtpState.emailConfigured ? 'Save & Email' : 'Save Entry';
  }

  function upsertEntry(data, emailed) {
    const now = new Date().toISOString();
    if (editingId) {
      const idx = entries.findIndex((item) => item.id === editingId);
      if (idx !== -1) {
        entries[idx] = {
          ...entries[idx],
          ...data,
          emailed: emailed || entries[idx].emailed,
          updatedAt: now
        };
        saveEntries();
        renderLedger();
        return entries[idx];
      }
    }

    const record = {
      id: (crypto.randomUUID && crypto.randomUUID()) || `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...data,
      emailed: Boolean(emailed),
      createdAt: now,
      updatedAt: now
    };
    entries.unshift(record);
    saveEntries();
    renderLedger();
    return record;
  }

  // =========================================================================
  // 6. Export / Import Helpers (Zero external dependencies)
  // =========================================================================
  const EXPORT_HEADERS = [
    'First Name',
    'Last Name',
    'Email',
    'Phone',
    'Company',
    'Role / Title',
    'Category',
    'Address',
    'Notes',
    'Notification Email',
    'Client Email',
    'Emailed',
    'Created At'
  ];

  function entryToRow(item) {
    return [
      item.firstName || '',
      item.lastName || '',
      item.email || '',
      item.phone || '',
      item.company || '',
      item.position || '',
      item.category || 'General',
      item.address || '',
      item.notes || '',
      item.yourEmail || '',
      item.clientEmail || '',
      item.emailed ? 'Yes' : 'No',
      item.createdAt ? new Date(item.createdAt).toLocaleString() : new Date().toLocaleString()
    ];
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function fileTimestamp() {
    return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  }

  function exportRecordsToXlsx(records, sheetName = 'Data Entries', prefix = 'data-entries') {
    const rows = [EXPORT_HEADERS, ...records.map(entryToRow)];
    const bytes = window.XlsxLite.createWorkbook(rows, { sheetName });
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    downloadBlob(blob, `${prefix}-${fileTimestamp()}.xlsx`);
  }

  function sanitizeCsvCell(val) {
    let str = String(val ?? '');
    // Guard against spreadsheet formula injection while allowing standard phone numbers (+1...)
    if (/^[=@\t\r]/.test(str) || (/^[+-]/.test(str) && !/^[+-][\d\s().-]+$/.test(str))) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportRecordsToCsv(records) {
    const lines = [
      EXPORT_HEADERS.map(sanitizeCsvCell).join(','),
      ...records.map((r) => entryToRow(r).map(sanitizeCsvCell).join(','))
    ];
    // UTF-8 BOM ensures Excel opens accented/Unicode characters accurately
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `data-entries-${fileTimestamp()}.csv`);
  }

  function exportRecordsToJson(records) {
    const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `data-entries-${fileTimestamp()}.json`);
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const clean = text.replace(/^\uFEFF/, '');

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(field);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    return rows;
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      let imported = [];

      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        imported = list
          .filter((item) => item && (item.firstName || item.email))
          .map((item) => ({
            id: item.id || `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            firstName: String(item.firstName || '').trim(),
            lastName: String(item.lastName || '').trim(),
            email: String(item.email || '').trim(),
            phone: String(item.phone || '').trim(),
            company: String(item.company || '').trim(),
            position: String(item.position || '').trim(),
            category: String(item.category || 'General').trim() || 'General',
            address: String(item.address || '').trim(),
            notes: String(item.notes || '').trim(),
            yourEmail: String(item.yourEmail || '').trim(),
            clientEmail: String(item.clientEmail || '').trim(),
            emailed: Boolean(item.emailed),
            createdAt: item.createdAt || new Date().toISOString()
          }));
      } else {
        const rows = parseCsv(text);
        if (rows.length < 2) throw new Error('CSV file has no data rows.');
        const headers = rows[0].map((h) => h.trim().toLowerCase());
        const idx = (names) => headers.findIndex((h) => names.includes(h));

        const map = {
          firstName: idx(['first name', 'firstname', 'first_name']),
          lastName: idx(['last name', 'lastname', 'last_name']),
          email: idx(['email', 'contact email']),
          phone: idx(['phone', 'phone number']),
          company: idx(['company', 'company name']),
          position: idx(['role / title', 'position', 'title', 'role']),
          category: idx(['category']),
          address: idx(['address']),
          notes: idx(['notes', 'comments']),
          yourEmail: idx(['notification email', 'your email']),
          clientEmail: idx(['client email', 'cc / client email'])
        };

        for (let r = 1; r < rows.length; r++) {
          const cols = rows[r];
          const get = (k) => (map[k] >= 0 ? String(cols[map[k]] || '').trim() : '');
          const firstName = get('firstName');
          const email = get('email');
          if (!firstName && !email) continue;
          imported.push({
            id: `imp-${Date.now()}-${r}`,
            firstName,
            lastName: get('lastName'),
            email,
            phone: get('phone'),
            company: get('company'),
            position: get('position'),
            category: get('category') || 'General',
            address: get('address'),
            notes: get('notes'),
            yourEmail: get('yourEmail'),
            clientEmail: get('clientEmail'),
            emailed: false,
            createdAt: new Date().toISOString()
          });
        }
      }

      if (!imported.length) {
        showToast('No valid records found in file.', 'warning');
        return;
      }

      entries = [...imported, ...entries];
      saveEntries();
      renderLedger();
      showToast(`Imported ${imported.length} record${imported.length > 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'error');
    } finally {
      importFileInput.value = '';
    }
  }

  // =========================================================================
  // 7. Ledger Rendering & Filtering
  // =========================================================================
  function getFilteredEntries() {
    const query = searchInput.value.trim().toLowerCase();
    const cat = categoryFilter.value;
    return entries.filter((item) => {
      if (cat !== 'all' && (item.category || 'General') !== cat) return false;
      if (!query) return true;
      const haystack = [
        item.firstName,
        item.lastName,
        item.email,
        item.phone,
        item.company,
        item.position,
        item.category,
        item.notes
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderLedger() {
    const filtered = getFilteredEntries();
    const emailedCount = entries.filter((e) => e.emailed).length;
    ledgerStats.textContent =
      entries.length === 0
        ? '0 entries stored locally'
        : `${entries.length} stored (${emailedCount} emailed)${filtered.length !== entries.length ? ` · showing ${filtered.length}` : ''}`;

    clearAllEntriesBtn.classList.toggle('hidden', entries.length === 0);
    const hasRows = filtered.length > 0;
    emptyState.classList.toggle('hidden', hasRows);
    tableWrapper.classList.toggle('hidden', !hasRows);

    if (!hasRows) {
      emptyState.querySelector('h3').textContent = entries.length ? 'No matching entries' : 'No entries yet';
      emptyState.querySelector('p').textContent = entries.length
        ? 'Try clearing your search or choosing another category.'
        : 'Submit the form to save records locally, send email notifications, or batch-export spreadsheets.';
      entriesBody.replaceChildren();
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of filtered) {
      const tr = document.createElement('tr');

      // Row header (Contact)
      const th = document.createElement('th');
      th.scope = 'row';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'contact-name';
      nameSpan.textContent = `${item.firstName} ${item.lastName}`.trim() || 'Unnamed';
      const emailSpan = document.createElement('span');
      emailSpan.className = 'contact-sub';
      emailSpan.textContent = item.email;
      th.append(nameSpan, emailSpan);

      // Company
      const tdCompany = document.createElement('td');
      const compName = document.createElement('span');
      compName.textContent = item.company || '—';
      tdCompany.append(compName);
      if (item.position) {
        const roleSub = document.createElement('span');
        roleSub.className = 'contact-sub';
        roleSub.textContent = item.position;
        tdCompany.append(roleSub);
      }

      // Category
      const tdCategory = document.createElement('td');
      const catBadge = document.createElement('span');
      catBadge.className = 'badge';
      catBadge.textContent = item.category || 'General';
      tdCategory.append(catBadge);

      // Status
      const tdStatus = document.createElement('td');
      const statusBadge = document.createElement('span');
      statusBadge.className = `badge ${item.emailed ? 'badge-emailed' : ''}`;
      statusBadge.textContent = item.emailed ? 'Emailed' : 'Saved';
      tdStatus.append(statusBadge);

      // Actions
      const tdActions = document.createElement('td');
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'row-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => enterEditMode(item));

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-ghost btn-sm';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => copyEntrySummary(item));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger-ghost btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        const ok = await askConfirm({
          title: 'Delete Entry?',
          message: `Remove ${item.firstName} ${item.lastName} from your local ledger?`,
          confirmLabel: 'Delete'
        });
        if (!ok) return;
        entries = entries.filter((e) => e.id !== item.id);
        if (editingId === item.id) resetFormPreservingAdmin();
        saveEntries();
        renderLedger();
        showToast('Entry deleted.', 'success');
      });

      actionsWrap.append(editBtn, copyBtn, delBtn);
      tdActions.append(actionsWrap);

      tr.append(th, tdCompany, tdCategory, tdStatus, tdActions);
      fragment.append(tr);
    }

    entriesBody.replaceChildren(fragment);
  }

  async function copyEntrySummary(item) {
    const summary = [
      `Name: ${item.firstName} ${item.lastName}`,
      `Email: ${item.email}`,
      item.phone ? `Phone: ${item.phone}` : null,
      item.company ? `Company: ${item.company}` : null,
      item.position ? `Role: ${item.position}` : null,
      `Category: ${item.category || 'General'}`,
      item.address ? `Address: ${item.address}` : null,
      item.notes ? `Notes: ${item.notes}` : null
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      showToast('Summary copied to clipboard.', 'success');
    } catch {
      showToast('Clipboard access unavailable.', 'warning');
    }
  }

  // =========================================================================
  // 8. SMTP Health Check & Form Submission
  // =========================================================================
  async function checkSmtpHealth() {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error('Health check unavailable');
      smtpState = await res.json();
    } catch {
      smtpState = { emailConfigured: false, smtpVerified: false };
    }

    smtpStatusBtn.classList.toggle('is-ready', smtpState.emailConfigured);
    smtpStatusBtn.classList.toggle('is-local', !smtpState.emailConfigured);

    if (smtpState.emailConfigured) {
      smtpStatusText.textContent = smtpState.smtpVerified ? 'SMTP Ready' : 'SMTP Configured';
      submitBtnLabel.textContent = editingId ? 'Update & Email' : 'Save & Email';
    } else {
      smtpStatusText.textContent = 'Local Mode';
      submitBtnLabel.textContent = editingId ? 'Update Entry' : 'Save Entry';
    }
  }

  smtpStatusBtn.addEventListener('click', () => {
    smtpDialogBody.replaceChildren();
    if (smtpState.emailConfigured) {
      const p = document.createElement('p');
      p.textContent = smtpState.smtpVerified
        ? 'SMTP credentials are verified. Submissions will save locally and dispatch email notifications with an optional Excel attachment.'
        : 'SMTP credentials are present in .env. Click "Send Test Email" to verify delivery to your configured inbox.';
      smtpDialogBody.append(p);
      sendTestEmailBtn.classList.remove('hidden');
    } else {
      const p = document.createElement('p');
      p.textContent =
        'No SMTP credentials detected. You can still save entries locally and export Excel/CSV/JSON files. To enable email notifications, create a .env file from .env.example:';
      const pre = document.createElement('pre');
      pre.textContent = 'EMAIL_USER=your-email@gmail.com\nEMAIL_PASS=your-16-char-app-password';
      smtpDialogBody.append(p, pre);
      sendTestEmailBtn.classList.add('hidden');
    }
    smtpDialog.showModal();
  });

  sendTestEmailBtn.addEventListener('click', async () => {
    sendTestEmailBtn.disabled = true;
    sendTestEmailBtn.textContent = 'Sending...';
    try {
      const res = await fetch('/api/test-email', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send test email');
      smtpState.smtpVerified = true;
      smtpStatusText.textContent = 'SMTP Ready';
      smtpDialog.close();
      showToast(data.message || 'Test email sent!', 'success');
    } catch (err) {
      smtpDialog.close();
      showToast(err.message, 'error');
    } finally {
      sendTestEmailBtn.disabled = false;
      sendTestEmailBtn.textContent = 'Send Test Email';
    }
  });

  async function handleSubmit(event) {
    event.preventDefault();
    const shouldEmail = smtpState.emailConfigured;
    if (!validateFormFields({ requireYourEmail: shouldEmail })) return;

    const data = collectFormData();

    if (!shouldEmail) {
      upsertEntry(data, false);
      resetFormPreservingAdmin();
      showToast('Entry saved locally (configure .env to enable email delivery).', 'success');
      return;
    }

    submitBtn.disabled = true;
    const prevLabel = submitBtnLabel.textContent;
    submitBtnLabel.textContent = 'Sending...';

    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formData: data, attachExcel: data.attachExcel })
      });
      const result = await res.json();
      if (!res.ok) {
        const msg = result.details?.map((d) => d.msg).join(', ') || result.error || 'Email delivery failed';
        throw new Error(msg);
      }

      upsertEntry(data, true);
      resetFormPreservingAdmin();
      showToast(result.message || 'Entry saved and email sent!', 'success');
    } catch (err) {
      upsertEntry(data, false);
      showToast(`Saved locally, but email failed: ${err.message}`, 'warning');
    } finally {
      submitBtn.disabled = false;
      submitBtnLabel.textContent = prevLabel;
    }
  }

  function handleSaveLocalOnly() {
    if (!validateFormFields({ requireYourEmail: false })) return;
    const data = collectFormData();
    const wasEditing = Boolean(editingId);
    upsertEntry(data, false);
    resetFormPreservingAdmin();
    showToast(wasEditing ? 'Entry updated locally.' : 'Entry saved locally.', 'success');
  }

  function handleExportSingle() {
    const data = collectFormData();
    if (!data.firstName && !data.lastName && !data.email) {
      showToast('Fill in at least a name or email before exporting.', 'warning');
      return;
    }
    exportRecordsToXlsx(
      [{ ...data, emailed: false, createdAt: new Date().toISOString() }],
      'Single Entry',
      'data-entry'
    );
    showToast('Exported entry to Excel (.xlsx).', 'success');
  }

  async function handleClearForm() {
    const data = collectFormData();
    const hasContent = Boolean(data.firstName || data.lastName || data.email || data.company || data.notes);
    if (hasContent) {
      const ok = await askConfirm({
        title: 'Clear Form?',
        message: 'This will clear the current form fields and unsaved draft.',
        confirmLabel: 'Clear Form'
      });
      if (!ok) return;
    }
    resetFormPreservingAdmin();
    showToast('Form cleared.', 'success');
  }

  // =========================================================================
  // 9. Event Listeners & Keyboard Shortcuts
  // =========================================================================
  dataForm.addEventListener('submit', handleSubmit);
  dataForm.addEventListener('input', saveDraft);
  saveLocalBtn.addEventListener('click', handleSaveLocalOnly);
  exportSingleBtn.addEventListener('click', handleExportSingle);
  clearBtn.addEventListener('click', handleClearForm);
  cancelEditBtn.addEventListener('click', () => {
    resetFormPreservingAdmin();
    showToast('Edit cancelled.', 'success');
  });

  searchInput.addEventListener('input', renderLedger);
  categoryFilter.addEventListener('change', renderLedger);

  exportAllXlsxBtn.addEventListener('click', () => {
    const list = getFilteredEntries();
    if (!list.length) return showToast('No entries to export.', 'warning');
    exportRecordsToXlsx(list, 'Data Entries', 'data-entries');
    showToast(`Exported ${list.length} entr${list.length === 1 ? 'y' : 'ies'} to Excel (.xlsx).`, 'success');
  });

  exportCsvBtn.addEventListener('click', () => {
    const list = getFilteredEntries();
    if (!list.length) return showToast('No entries to export.', 'warning');
    exportRecordsToCsv(list);
    showToast(`Exported ${list.length} entr${list.length === 1 ? 'y' : 'ies'} to CSV.`, 'success');
  });

  exportJsonBtn.addEventListener('click', () => {
    const list = getFilteredEntries();
    if (!list.length) return showToast('No entries to export.', 'warning');
    exportRecordsToJson(list);
    showToast(`Exported ${list.length} entr${list.length === 1 ? 'y' : 'ies'} to JSON.`, 'success');
  });

  importBtn.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => handleImportFile(e.target.files?.[0]));

  clearAllEntriesBtn.addEventListener('click', async () => {
    const ok = await askConfirm({
      title: 'Delete All Saved Entries?',
      message: `This will permanently remove all ${entries.length} locally stored entries. Export a backup first if needed.`,
      confirmLabel: 'Delete All'
    });
    if (!ok) return;
    entries = [];
    saveEntries();
    renderLedger();
    showToast('All local entries cleared.', 'success');
  });

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'enter') {
      e.preventDefault();
      dataForm.requestSubmit();
    } else if (key === 's') {
      e.preventDefault();
      handleSaveLocalOnly();
    } else if (key === 'e') {
      e.preventDefault();
      handleExportSingle();
    } else if (key === 'k') {
      e.preventDefault();
      handleClearForm();
    }
  });

  // Boot
  setupValidation();
  restoreDraft();
  renderLedger();
  checkSmtpHealth();
})();
