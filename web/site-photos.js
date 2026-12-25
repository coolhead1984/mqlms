'use strict';

window.installQuoteStudioSitePhotos = ({client, userId, workspace, isAdmin}) => {
  if (!SETTINGS_PAGES.some(([id]) => id === 'site-photo-categories')) {
    SETTINGS_PAGES.splice(-2, 0, ['site-photo-categories', 'Site photo categories']);
  }
  const allowed = () => isAdmin() && workspace() === 'real';
  window.quoteStudioCanConfigureSitePhotos = allowed;
  const identity = () => `${workspace()}:${userId()}`;
  let owner = '', generation = 0, categories = [], loaded = false, loading = false, error = '';

  const refresh = async () => {
    const requestOwner = identity(), requestGeneration = ++generation;
    loading = true;
    error = '';
    try {
      const rows = await client.listSitePhotoCategories();
      if (requestOwner !== identity() || requestGeneration !== generation || !allowed()) return;
      if (!Array.isArray(rows) || rows.some((row) => !row || typeof row.id !== 'string'
        || typeof row.name !== 'string' || typeof row.active !== 'boolean'
        || !Number.isSafeInteger(Number(row.revision)) || Number(row.revision) < 1)) {
        throw new Error('The site photo categories service returned invalid data.');
      }
      categories = rows.map((row) => ({...row, revision:Number(row.revision)}));
      loaded = true;
    } catch (failure) {
      if (requestOwner === identity() && requestGeneration === generation && allowed()) {
        error = failure instanceof Error ? failure.message : 'Site photo categories could not be loaded.';
      }
    } finally {
      if (requestOwner === identity() && requestGeneration === generation) {
        loading = false;
        if (currentView === 'settings' && settingsPage === 'site-photo-categories') showView('settings', {syncDrive:false});
      }
    }
  };
  const form = (category = {}) => `<form data-site-photo-category-form class="form-grid form-grid-three">
    <input type="hidden" name="id" value="${escapeHtml(category.id || '')}">
    <input type="hidden" name="revision" value="${category.revision || ''}">
    <label class="field-group"><span class="field-label">Category name</span><input class="form-control" name="name" required maxlength="80" placeholder="e.g. Master bedroom" value="${escapeHtml(category.name || '')}"></label>
    <label class="field-group"><span class="field-label">Availability</span><span><input type="checkbox" name="active" ${category.active !== false ? 'checked' : ''}> Active</span></label>
    <button class="button button-secondary" type="submit" ${!loaded || loading ? 'disabled' : ''}>${category.id ? 'Save category' : 'Add category'}</button>
  </form>`;
  const originalSettings = renderSettings;
  renderSettings = () => {
    const base = originalSettings();
    if (settingsPage !== 'site-photo-categories') return base;
    const currentOwner = allowed() ? identity() : '';
    if (owner !== currentOwner) {
      owner = currentOwner;
      generation++;
      categories = [];
      loaded = false;
      loading = false;
      error = '';
    }
    if (!allowed()) return base + '<p class="report-notice" role="alert">Only real-workspace Admins can configure site photo categories.</p>';
    if (!loaded && !loading && !error) void refresh();
    const notice = loading ? '<p role="status">Loading site photo categories...</p>' : error
      ? `<p class="report-notice" role="alert">${escapeHtml(error)}</p>` : '';
    return base + `<section class="section-card"><div class="section-card-heading"><div><h2>Site photo categories</h2>
      <p>Configure labels for site progress photos, such as Before work, Master bedroom or Kids room. Disable a category instead of deleting it so existing references can be retained.</p>
      <p>Photo uploads and the customer portal are not available yet.</p></div></div>
      <div class="section-card-body settings-stack">${notice}
      <button class="button button-secondary button-small" type="button" data-site-photo-categories-refresh ${loading ? 'disabled' : ''}>Reload categories</button>
      ${form()}${loaded && !categories.length ? '<p>No categories configured yet.</p>' : ''}
      ${categories.map((category) => `<details><summary>${escapeHtml(category.name)}${category.active ? '' : ' (inactive)'}</summary>${form(category)}</details>`).join('')}
      </div></section>`;
  };
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-site-photo-categories-refresh]') && allowed()) void refresh();
  });
  document.addEventListener('submit', (event) => {
    const target = event.target;
    if (!target.matches('[data-site-photo-category-form]')) return;
    event.preventDefault();
    if (!allowed()) return showToast('Only real-workspace Admins can configure site photo categories.', true);
    const values = new FormData(target), requestOwner = identity();
    const button = target.querySelector('button[type="submit"]');
    button.disabled = true;
    void (async () => {
      try {
        const id = values.get('id');
        await client.saveSitePhotoCategory(id || null, values.get('name').trim(), values.get('active') === 'on',
          id ? Number(values.get('revision')) : null);
        if (requestOwner !== identity() || !allowed()) return;
        showToast('Site photo category saved.');
        await refresh();
      } catch (failure) {
        if (requestOwner === identity() && allowed()) {
          showToast(failure instanceof Error ? failure.message : 'The site photo category could not be saved.', true);
        }
      } finally { button.disabled = false; }
    })();
  }, true);
};
