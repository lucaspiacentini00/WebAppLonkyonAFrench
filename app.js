// ============================================================
// CARSPOTTING PWA – app.js
// Vanilla JS + Supabase JS v2
// ============================================================

// ── Supabase client ──────────────────────────────────────────
const SUPABASE_URL = 'https://nmtglfbqgovtghzxhtfi.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5tdGdsZmJxZ292dGdoenhodGZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1OTQ1NTgsImV4cCI6MjA5NDE3MDU1OH0.6n3uJDh9TX_zO4HQhnaHduQ1CZW1CA86_GIz3UbvqUk';
const { createClient } = window.supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TABLE = 'carspotting';

// Purge any stale PWA cache on launch
if ('caches' in window) {
  caches.keys().then(names => {
    names.forEach(name => {
      if (name !== 'carspotting-v7') caches.delete(name);
    });
  });
}

/** Column real name → display alias */
const COLUMN_ALIASES = {
  id: 'ID',
  marca: 'Marca',
  modelo: 'Modelo',
  version: 'Versión',
  generacion: 'Generación',
  edicion_limitada: 'Ed. Limitada',
  motor: 'Motor',
  color: 'Color',
  donde: 'Ubicación',
  parking: 'Parking',
  matricula: 'Matrícula',
  fecha: 'Fecha_Visto',
  rareza: 'Rareza',
  subido: 'Subido',
  comentario: 'Comentario',
  dudas_o_falso: 'Dudas',
  created_at: 'Momento_Subido',
  spotter: 'Spotter',
};

// ── App State ────────────────────────────────────────────────
let allSpots = [];
let filteredSpots = [];
let allChatMessages = [];
let chatChannel = null;
let notesChannel = null;
let activeProfile = null;
let currentEditId = null;
let toastTimer = null;
let notesSaveTimeout = null;
let isUnlocked = localStorage.getItem('app_unlocked') === 'true';

// ── Passcode Gate Logic ──────────────────────────────────────
function checkAccess() {
  const gateOverlay = document.getElementById('login-gate');
  const mainContent = document.getElementById('app-container');

  const isUnlocked = localStorage.getItem('app_unlocked') === 'true';

  if (isUnlocked) {
    if (gateOverlay) gateOverlay.style.display = 'none';
    if (mainContent) mainContent.classList.remove('hidden');
    return true;
  } else {
    if (gateOverlay) gateOverlay.style.display = 'flex';
    if (mainContent) mainContent.classList.add('hidden');
    return false;
  }
}

// Función auxiliar para calcular el hash SHA-256
async function hashPassword(string) {
  const msgBuffer = new TextEncoder().encode(string);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function setupGateListeners() {
  const gateForm = document.getElementById('gate-form');
  const gatePassword = document.getElementById('gate-password');
  const gateError = document.getElementById('gate-error');

  if (gateForm) {
    gateForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const inputPassword = gatePassword ? gatePassword.value : '';
      const hashedInput = await hashPassword(inputPassword);

      // Pega aquí los 64 caracteres completos de tu hash SHA-256
      const TARGET_HASH = '0495538f5570a6757ae424534ab37b78d612c919cad65f1ec115ac856da89c69';

      if (hashedInput === TARGET_HASH) {
        localStorage.setItem('app_unlocked', 'true');
        if (gateError) gateError.classList.add('hidden');
        checkAccess();

        if (typeof fetchSpots === 'function') fetchSpots();
      } else {
        if (gateError) gateError.classList.remove('hidden');
        if (gatePassword) gatePassword.value = '';
      }
    });
  }
}

// 🚀 Ejecutar directamente
setupGateListeners();
if (checkAccess()) {
  if (typeof fetchSpots === 'function') fetchSpots();
}

// Inicializar al cargar el DOM
document.addEventListener('DOMContentLoaded', () => {
  setupGateListeners();
  if (checkAccess()) {
    if (typeof fetchSpots === 'function') fetchSpots();
  }
});

// ============================================================
// TABLE SORTING (NUEVO)  <--- AQUÍ
// ============================================================

let tableSortState = {
  column: null,
  ascending: true
};

/** Ordenar la tabla de spots por una columna concreta */
function sortTableBy(columnKey) {
  if (tableSortState.column === columnKey) {
    tableSortState.ascending = !tableSortState.ascending;
  } else {
    tableSortState.column = columnKey;
    tableSortState.ascending = true;
  }

  filteredSpots.sort((a, b) => {
    let valA = a[columnKey];
    let valB = b[columnKey];

    if (valA === null || valA === undefined) valA = '';
    if (valB === null || valB === undefined) valB = '';

    if (typeof valA === 'number' && typeof valB === 'number') {
      return tableSortState.ascending ? valA - valB : valB - valA;
    }

    const strA = String(valA).toLowerCase();
    const strB = String(valB).toLowerCase();

    if (strA < strB) return tableSortState.ascending ? -1 : 1;
    if (strA > strB) return tableSortState.ascending ? 1 : -1;
    return 0;
  });

  renderTable(filteredSpots);
}

// ============================================================
// PROFILE MANAGEMENT
// ============================================================

/**
 * Select a user profile, persist it and boot the app.
 * @param {string} name - 'Afrenchcarspotter' | 'Lonkyon'
 */
function selectProfile(name) {
  activeProfile = name;
  localStorage.setItem('carspotting_profile', name);

  // Update UI
  const emoji = name === 'Afrenchcarspotter' ? '🇫🇷' : '🎯';
  document.getElementById('profileEmoji').textContent = emoji;
  document.getElementById('profileName').textContent = name;
  document.getElementById('spotterLabel').textContent = name;
  document.getElementById('spotterInput').value = name;

  // Hide modal, show app
  document.getElementById('profileModal').style.display = 'none';
  const app = document.getElementById('app');
  app.style.display = 'flex';

  loadTableData();
  initRealtimeSubscriptions();
  loadChatMessages();
  loadNotes();
}

/** Open the profile-selection modal again. */
function openProfileModal() {
  document.getElementById('profileModal').style.display = 'flex';
}

/** Boot: restore saved profile or show the selector modal. */
function initProfile() {
  const saved = localStorage.getItem('carspotting_profile');
  if (saved === 'Afrenchcarspotter' || saved === 'Lonkyon') {
    selectProfile(saved);
  }
  // If no saved profile, the modal is already visible in HTML
}

// ============================================================
// TAB MANAGEMENT
// ============================================================

/**
 * Switch between the three tabs.
 * @param {'table'|'new'|'sql'} tabName
 */
function switchTab(tabName) {
  document.querySelectorAll('.tab-view').forEach(v => v.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));

  document.getElementById(`view-${tabName}`).classList.remove('hidden');
  document.getElementById(`tab-${tabName}`).classList.add('active');

  if (tabName === 'new') {
    setTodayDate();
    document.getElementById('spotterInput').value = activeProfile || '';
    document.getElementById('spotterLabel').textContent = activeProfile || '';
    hideAlert('newSpotAlert');
  } else if (tabName === 'verify') { //Aquí añadí lo de verificar solo matrículas.
    document.getElementById('verify-input').focus();
  } else if (tabName === 'chat') {
    loadChatMessages();
    setTimeout(scrollChatToBottom, 50);
  } else if (tabName === 'notes') {
    loadNotes();
  }
}

// ============================================================
// TABLE EDITOR
// ============================================================

/** Fetch all rows from Supabase and render the table. */
async function loadTableData() {
  setTableState('loading');

  try {
    const { data, error } = await db
      .from(TABLE)
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    allSpots = data || [];
    filteredSpots = [...allSpots];
    document.getElementById('countNum').textContent = allSpots.length;
    renderTable(filteredSpots);
  } catch (err) {
    console.error('[loadTableData]', err);
    document.getElementById('tableLoading').innerHTML = `
      <div class="text-4xl mb-3">❌</div>
      <p class="text-sm text-red-400 font-semibold">Error al cargar datos</p>
      <p class="text-xs text-slate-500 mt-1">${escHtml(err.message)}</p>
    `;
  }
}

/**
 * Control which UI state is shown in the table tab.
 * @param {'loading'|'empty'|'data'} state
 */
function setTableState(state) {
  const loading = document.getElementById('tableLoading');
  const empty = document.getElementById('tableEmpty');
  const container = document.getElementById('tableContainer');

  loading.classList.toggle('hidden', state !== 'loading');
  empty.classList.toggle('hidden', state !== 'empty');
  container.classList.toggle('hidden', state !== 'data');

  if (state === 'loading') {
    loading.innerHTML = `
      <div class="spinner mb-4"></div>
      <p class="text-sm font-medium">Cargando spots…</p>
    `;
  }
}

/** Render the spots table body from the provided array. */
function renderTable(data) {
  if (!data || data.length === 0) {
    setTableState('empty');
    document.getElementById('tableFooter').textContent = '';
    return;
  }

  setTableState('data');

  const tbody = document.getElementById('spotsTableBody');
  tbody.innerHTML = '';

  data.forEach(spot => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="text-slate-400 font-mono text-xs font-semibold">#${spot.id}</td>
      <td class="font-bold text-white">${escHtml(spot.marca || '—')}</td>
      <td class="font-semibold text-slate-100">${escHtml(spot.modelo || '—')}</td>
      <td class="text-slate-200 text-xs">${escHtml(spot.version || '—')}</td>
      <td class="text-slate-200 text-xs">${escHtml(spot.generacion || '—')}</td>
      <td>${formatEdicionBadge(spot.edicion_limitada)}</td>
      <td class="text-slate-200 text-xs font-mono">${escHtml(spot.motor || '—')}</td>
      <td class="text-slate-200 text-xs">${escHtml(spot.color || '—')}</td>
      <td class="text-white font-medium">${escHtml(spot.donde || '—')}</td>
      <td class="text-slate-200 text-xs">${escHtml(spot.parking || '—')}</td>
      <td><span class="plate-text">${escHtml(spot.matricula || '—')}</span></td>
      <td class="text-slate-200 font-mono text-xs">${formatDate(spot.fecha)}</td>
      <td>${formatRarezaBadge(spot.rareza)}</td>
      <td>${formatSubidoBadge(spot.subido)}</td>
      <td class="text-slate-200 text-xs max-w-[200px] truncate" title="${escAttr(spot.comentario || '')}">${escHtml(spot.comentario || '—')}</td>
      <td>${formatDudasBadge(spot.dudas_o_falso)}</td>
      <td class="text-slate-300 font-mono text-xs">${formatTimestamp(spot.created_at)}</td>
      <td><span class="${getSpotterBadgeClass(spot.spotter)}">${escHtml(spot.spotter || '—')}</span></td>
      <td class="text-center whitespace-nowrap">
        <button class="edit-btn" onclick="openEditModal(${spot.id}); event.stopPropagation();" title="Editar spot">✏️ Editar</button>
        <button class="google-search-btn" onclick="openGoogleSearch(${spot.id}); event.stopPropagation();" title="Buscar ficha técnica en Google">🔍</button>
      </td>
    `;
    tr.addEventListener('click', () => openEditModal(spot.id));
    tbody.appendChild(tr);
  });

  const footerText = filteredSpots.length < allSpots.length
    ? `Mostrando ${data.length} de ${allSpots.length} spots`
    : `${data.length} spot${data.length !== 1 ? 's' : ''} en total`;
  document.getElementById('tableFooter').textContent = footerText;
}

/** Live filter the table based on search input + dropdowns. */
function filterTable() {
  const q = (document.getElementById('searchInput').value || '').toLowerCase().trim();
  const spotter = document.getElementById('filterSpotter').value;
  const rareza = document.getElementById('filterRareza').value;
  const subido = document.getElementById('filterSubido').value;

  filteredSpots = allSpots.filter(s => {
    if (q) {
      const haystack = [
        s.marca, s.modelo, s.matricula, s.donde, s.parking,
        s.spotter, s.color, s.version, s.generacion, s.edicion_limitada, s.comentario
      ].map(v => (v || '').toLowerCase()).join(' ');
      if (!haystack.includes(q)) return false;
    }
    if (spotter && s.spotter !== spotter) return false;
    if (rareza) {
      const r = parseFloat(s.rareza);
      if (isNaN(r)) return false;
      if (rareza === 'low') {
        if (r >= 5.0) return false;
      } else {
        const minR = parseFloat(rareza);
        if (r < minR) return false;
      }
    }
    if (subido) {
      const sub = (s.subido || '').toLowerCase();
      if (subido === 'stories' && sub !== 'stories') return false;
      if (subido === 'post' && sub !== 'post') return false;
      if (subido === 'subido_any' && !sub) return false;
      if (subido === 'pendiente' && sub) return false;
    }
    return true;
  });

  renderTable(filteredSpots);
}

/** Reset all filters to their defaults. */
function resetFilters() {
  document.getElementById('searchInput').value = '';
  document.getElementById('filterSpotter').value = '';
  document.getElementById('filterRareza').value = '';
  document.getElementById('filterSubido').value = '';
  filteredSpots = [...allSpots];
  renderTable(filteredSpots);
}

// ============================================================
// VERIFICAR MATRÍCULA
// ============================================================

/** Verificar si una matrícula ya existe en allSpots */
function verifyPlate(event) {
  event.preventDefault();
  const inputEl = document.getElementById('verify-input');
  // Normalización: elimina espacios y convierte a mayúsculas
  const query = normalizeMatricula(inputEl.value);
  // Actualizar el input con el valor normalizado
  inputEl.value = query;
  const resultContainer = document.getElementById('verifyResult');

  if (!query) return;

  resultContainer.classList.remove('hidden');

  // Buscamos coincidencias normalizando también las matrículas almacenadas
  const matches = allSpots.filter(s =>
    s.matricula && normalizeMatricula(s.matricula).includes(query)
  );

  if (matches.length === 0) {
    resultContainer.innerHTML = `
      <div class="glass-card rounded-2xl p-6 text-center border border-emerald-500/30 bg-emerald-500/5">
        <div class="text-4xl mb-2">✨</div>
        <h3 class="text-base font-bold text-emerald-400">¡Matrícula nueva!</h3>
        <p class="text-xs text-slate-300 mt-1">No hay ningún registro con la matrícula <strong class="font-mono">${escHtml(query)}</strong>.</p>
        <p class="text-xs text-slate-500 mt-2">Puedes registrarla tranquilamente en la pestaña de Nuevo Spot.</p>
      </div>
    `;
  } else {
    resultContainer.innerHTML = `
      <div class="glass-card rounded-2xl p-5 border border-amber-500/30 bg-amber-500/5">
        <div class="flex items-center gap-2 mb-3">
          <span class="text-2xl">⚠️</span>
          <div>
            <h3 class="text-base font-bold text-amber-400">¡Vehículo ya registrado!</h3>
            <p class="text-xs text-slate-300">Se ha encontrado ${matches.length} coincidencia para la matrícula <strong class="font-mono">${escHtml(query)}</strong>:</p>
          </div>
        </div>
        <div class="space-y-2 mt-3">
          ${matches.map(spot => `
            <div class="bg-slate-900/80 rounded-xl p-3 border border-white/10 text-xs space-y-1">
              <div class="flex justify-between items-center">
                <span class="font-bold text-white text-sm">
                  ${[spot.marca, spot.modelo, spot.version, spot.generacion].filter(Boolean).map(escHtml).join(' ')}
                </span>
                <span class="font-mono text-slate-400">#${spot.id}</span>
              </div>
              <div class="text-slate-300 grid grid-cols-2 gap-1 pt-1">
                <div>📅 Fecha: <span class="text-white">${formatDate(spot.fecha)}</span></div>
                <div>📍 Dónde: <span class="text-white">${escHtml(spot.donde || '—')}</span></div>
                <div>👤 Spotter: <span class="text-white">${escHtml(spot.spotter || '—')}</span></div>
                <div>🎨 Color: <span class="text-white">${escHtml(spot.color || '—')}</span></div>
              </div>
              ${spot.comentario ? `<div class="text-slate-400 italic pt-1 border-t border-white/5 mt-1">"${escHtml(spot.comentario)}"</div>` : ''}
              <div class="pt-2 border-t border-white/5 mt-1 flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-xs">
                  <span class="text-slate-400">📝 Matrícula:</span>
                  <span class="font-mono font-semibold text-yellow-400 bg-yellow-400/10 px-1.5 py-0.5 rounded border border-yellow-400/20 whitespace-nowrap">
                    ${escHtml(spot.matricula || '—')}
                  </span>
                </div>
                <button
                  onclick="openGoogleSearch(${spot.id})"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors cursor-pointer shrink-0"
                  title="Buscar ficha técnica en Google"
                >🔍 Ficha técnica</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }
}

// ============================================================
// BÚSQUEDA RÁPIDA EN GOOGLE
// ============================================================

/**
 * Configura el escuchador del formulario de búsqueda rápida en Google.
 * Captura la consulta, añade la coletilla "ficha técnica", la codifica
 * y abre los resultados en una nueva pestaña.
 */
function initQuickSearch() {
  const form = document.getElementById('quick-search-form');
  const input = document.getElementById('quick-search-input');

  if (!form || !input) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    const rawQuery = input.value.trim();
    if (!rawQuery) return;

    // Añade automáticamente "ficha técnica" (evitando duplicar si ya la incluye)
    const finalQuery = /ficha t[eé]cnica$/i.test(rawQuery)
      ? rawQuery
      : `${rawQuery} ficha técnica`;

    const encodedQuery = encodeURIComponent(finalQuery);
    window.open(`https://www.google.com/search?q=${encodedQuery}`, '_blank', 'noopener,noreferrer');

    // Restablecer el campo tras la ejecución
    input.value = '';
    input.blur();
  });
}

// ============================================================
// EDIT MODAL
// ============================================================

/** Open the edit bottom-sheet and populate it with spot data. */
function openEditModal(id) {
  const spot = allSpots.find(s => s.id === id);
  if (!spot) return;

  currentEditId = id;

  // Populate
  document.getElementById('editId').value = spot.id;
  document.getElementById('e-marca').value = spot.marca || '';
  document.getElementById('e-modelo').value = spot.modelo || '';
  document.getElementById('e-version').value = spot.version || '';
  document.getElementById('e-gen').value = spot.generacion || '';
  document.getElementById('e-donde').value = spot.donde || '';
  document.getElementById('e-parking').value = spot.parking || '';
  document.getElementById('e-color').value = spot.color || '';
  document.getElementById('e-motor').value = spot.motor || '';
  document.getElementById('e-matricula').value = spot.matricula || '';
  document.getElementById('e-fecha').value = spot.fecha || '';
  document.getElementById('e-rareza').value = spot.rareza != null ? spot.rareza : '';
  document.getElementById('e-spotter').value = spot.spotter || 'Afrenchcarspotter';
  document.getElementById('e-edLimitada').value = spot.edicion_limitada || '';
  document.getElementById('e-subido').value = spot.subido || '';
  document.getElementById('e-dudas').checked = Boolean(spot.dudas_o_falso);
  document.getElementById('e-comentario').value = spot.comentario || '';

  hideAlert('editAlertModal');

  const modal = document.getElementById('editModal');
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

/** Close the edit modal. */
function closeEditModal() {
  document.getElementById('editModal').style.display = 'none';
  document.body.style.overflow = '';
  currentEditId = null;
}

/** Submit the edit form to Supabase. */
async function submitEdit(event) {
  event.preventDefault();

  const btn = document.getElementById('editSubmitBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Guardando…';
  hideAlert('editAlertModal');

  const form = document.getElementById('editForm');
  const fd = new FormData(form);
  const rarezaRaw = fd.get('rareza');
  const rarezaVal = rarezaRaw && !isNaN(parseFloat(rarezaRaw)) ? parseFloat(rarezaRaw) : null;

  // Normalizar matrícula: elimina espacios y mayúsculas antes de guardar
  const matriculaRaw = fd.get('matricula');
  const matriculaNorm = matriculaRaw ? normalizeMatricula(matriculaRaw) : null;

  const payload = {
    marca: nullify(fd.get('marca')),
    modelo: nullify(fd.get('modelo')),
    version: nullify(fd.get('version')),
    generacion: nullify(fd.get('generacion')),
    donde: nullify(fd.get('donde')),
    parking: nullify(fd.get('parking')),
    color: nullify(fd.get('color')),
    motor: nullify(fd.get('motor')),
    matricula: nullify(matriculaNorm),
    fecha: nullify(fd.get('fecha')),
    rareza: rarezaVal,
    edicion_limitada: nullify(fd.get('edicion_limitada')),
    subido: nullify(fd.get('subido')),
    dudas_o_falso: document.getElementById('e-dudas').checked,
    comentario: nullify(fd.get('comentario')),
    spotter: fd.get('spotter') || activeProfile,
  };

  try {
    const { error } = await db.from(TABLE).update(payload).eq('id', currentEditId);
    if (error) {
      if (error.code === '23505') {
        showAlert('editAlertModal',
          `⚠️ La matrícula <strong>${escHtml(payload.matricula || '')}</strong> ya existe en otro registro.`,
          'warning');
      } else {
        throw error;
      }
      return;
    }

    closeEditModal();
    showToast('✅', 'Spot actualizado correctamente');
    await loadTableData();
  } catch (err) {
    console.error('[submitEdit]', err);
    showAlert('editAlertModal', `❌ Error: ${escHtml(err.message)}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Guardar';
  }
}

/** Delete the current spot from Supabase. */
async function deleteCurrentSpot() {
  if (!currentEditId) return;
  const spot = allSpots.find(s => s.id === currentEditId);
  const spotDesc = spot ? `${spot.marca || ''} ${spot.modelo || ''}`.trim() : `Spot #${currentEditId}`;

  if (!confirm(`¿Eliminar permanentemente este registro (${spotDesc})?`)) {
    return;
  }

  try {
    const { error } = await db.from(TABLE).delete().eq('id', currentEditId);
    if (error) throw error;

    closeEditModal();
    showToast('🗑️', 'Spot eliminado correctamente');
    await loadTableData();
  } catch (err) {
    console.error('[deleteCurrentSpot]', err);
    showAlert('editAlertModal', `❌ Error al eliminar: ${escHtml(err.message)}`, 'error');
  }
}

// ============================================================
// NEW SPOT FORM
// ============================================================

/** Set the fecha field to today's date (YYYY-MM-DD). */
function setTodayDate() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  document.getElementById('f-fecha').value = `${yyyy}-${mm}-${dd}`;
}

/** Handle the "Nuevo Spot" form submission. */
async function submitNewSpot(event) {
  event.preventDefault();

  // Basic validation
  const marca = document.getElementById('f-marca').value.trim();
  const modelo = document.getElementById('f-modelo').value.trim();
  const donde = document.getElementById('f-donde').value.trim();
  const color = document.getElementById('f-color').value.trim();
  const fecha = document.getElementById('f-fecha').value;

  if (!marca || !modelo || !donde || !fecha || !color) {
    showAlert('newSpotAlert', '⚠️ Los campos Marca, Modelo, Dónde, Color y Fecha son obligatorios.', 'warning');
    return;
  }

  const btn = document.getElementById('submitSpotBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Registrando…';
  hideAlert('newSpotAlert');

  const form = document.getElementById('newSpotForm');
  const fd = new FormData(form);
  const rarezaRaw = fd.get('rareza');
  const rarezaVal = rarezaRaw && !isNaN(parseFloat(rarezaRaw)) ? parseFloat(rarezaRaw) : null;

  // Normalizar matrícula: elimina espacios y convierte a mayúsculas
  const matriculaRaw = fd.get('matricula');
  const matricula = matriculaRaw ? nullify(normalizeMatricula(matriculaRaw)) : null;

  const payload = {
    marca,
    modelo,
    version: nullify(fd.get('version')),
    generacion: nullify(fd.get('generacion')),
    donde,
    parking: nullify(fd.get('parking')),
    color: nullify(fd.get('color')),
    motor: nullify(fd.get('motor')),
    fecha,
    rareza: rarezaVal,
    edicion_limitada: nullify(fd.get('edicion_limitada')),
    subido: nullify(fd.get('subido')),
    dudas_o_falso: document.getElementById('f-dudas').checked,
    comentario: nullify(fd.get('comentario')),
    spotter: activeProfile,
  };

  // Only include matricula if provided (avoids unique-constraint clash with empty strings)
  if (matricula) payload.matricula = matricula;

  try {
    const { data, error } = await db.from(TABLE).insert([payload]).select().single();

    if (error) {
      if (error.code === '23505') {
        // Duplicate matricula detected
        showAlert('newSpotAlert',
          `⚠️ <strong>¡Duplicado detectado!</strong><br>
           La matrícula <strong class="font-mono tracking-widest">${escHtml(matricula || '')}</strong>
           ya está registrada en la base de datos. Este coche ya fue spoteado anteriormente.`,
          'warning');
      } else {
        throw error;
      }
      return;
    }

    // ✅ Success
    showAlert('newSpotAlert',
      `✅ <strong>${escHtml(marca)} ${escHtml(modelo)}</strong> registrado correctamente como <em>${escHtml(activeProfile)}</em>.`,
      'success');

    // Reset form, keep today's date + spotter
    form.reset();
    setTodayDate();
    document.getElementById('spotterInput').value = activeProfile;
    document.getElementById('spotterLabel').textContent = activeProfile;

    // Scroll alert into view
    document.getElementById('newSpotAlert').scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    showToast('🏎️', `${marca} ${modelo} registrado`);

    // Silently refresh the table in background
    loadTableData();
  } catch (err) {
    console.error('[submitNewSpot]', err);
    showAlert('newSpotAlert', `❌ Error al registrar: ${escHtml(err.message)}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '🏁 Registrar Spot';
  }
}

// ============================================================
// SQL CONSOLE
// ============================================================

/** Preset a SQL query into the editor. */
function setSQLQuery(query) {
  document.getElementById('sqlInput').value = query;
  document.getElementById('sqlInput').focus();
  // Clear old results
  document.getElementById('sqlResults').classList.add('hidden');
  document.getElementById('sqlSuccessMsg').classList.add('hidden');
  hideAlert('sqlAlert');
}

/** Clear the SQL editor and results. */
function clearSQL() {
  document.getElementById('sqlInput').value = '';
  document.getElementById('sqlResults').classList.add('hidden');
  document.getElementById('sqlSuccessMsg').classList.add('hidden');
  hideAlert('sqlAlert');
}

/** Execute the current SQL query via the Supabase RPC. */
async function executeSQL() {
  const query = (document.getElementById('sqlInput').value || '').trim();

  if (!query) {
    showAlert('sqlAlert', '⚠️ Escribe una instrucción SQL antes de ejecutar.', 'warning');
    return;
  }

  const btn = document.getElementById('executeSQLBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Ejecutando…';
  hideAlert('sqlAlert');
  document.getElementById('sqlResults').classList.add('hidden');
  document.getElementById('sqlSuccessMsg').classList.add('hidden');

  try {
    const { data, error } = await db.rpc('execute_sql_query', { query_text: query });

    if (error) throw error;

    // The RPC returns:
    //   – a JSONB array  → SELECT result
    //   – { status, message } → non-SELECT result
    if (Array.isArray(data)) {
      if (data.length === 0) {
        showAlert('sqlAlert', 'ℹ️ La query retornó 0 filas.', 'warning');
      } else {
        renderSQLResults(data);
      }
    } else if (data && typeof data === 'object' && data.status === 'success') {
      document.getElementById('sqlSuccessText').textContent = data.message;
      document.getElementById('sqlSuccessMsg').classList.remove('hidden');
      loadTableData(); // refresh after a DML operation
    } else if (data !== null && data !== undefined) {
      // Fallback: wrap in array
      renderSQLResults(Array.isArray(data) ? data : [data]);
    } else {
      showAlert('sqlAlert', 'ℹ️ Consulta ejecutada (sin resultado).', 'warning');
    }
  } catch (err) {
    console.error('[executeSQL]', err);
    showAlert('sqlAlert', `❌ Error SQL: ${escHtml(err.message)}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '▶ Ejecutar Query';
  }
}

/** Render an array of row objects as an HTML table. */
function renderSQLResults(rows) {
  if (!rows || rows.length === 0) return;

  const cols = Object.keys(rows[0]);

  // Header
  document.getElementById('sqlResultHead').innerHTML =
    `<tr>${cols.map(c => `<th>${escHtml(COLUMN_ALIASES[c] || c)}</th>`).join('')}</tr>`;

  // Body
  document.getElementById('sqlResultBody').innerHTML = rows
    .map(row =>
      `<tr>${cols.map(c => `<td title="${escAttr(String(row[c] ?? ''))}">${formatSQLCell(row[c])}</td>`).join('')}</tr>`
    ).join('');

  document.getElementById('sqlResultCount').textContent =
    `${rows.length} fila${rows.length !== 1 ? 's' : ''}`;

  document.getElementById('sqlResults').classList.remove('hidden');
}

// ============================================================
// CHAT (SUPABASE REALTIME)
// ============================================================

const TABLE_CHAT = 'chat_messages';
const TABLE_NOTES = 'notes';

/** Initialize Realtime subscriptions for Chat and Notes. */
function initRealtimeSubscriptions() {
  // Clean up previous channels if existing
  if (chatChannel) {
    try { db.removeChannel(chatChannel); } catch (e) { }
    chatChannel = null;
  }
  if (notesChannel) {
    try { db.removeChannel(notesChannel); } catch (e) { }
    notesChannel = null;
  }

  // ── Chat Realtime ──
  chatChannel = db.channel('public:chat_messages')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: TABLE_CHAT }, payload => {
      const newMsg = payload.new;
      if (!newMsg) return;

      if (!allChatMessages.some(m => m.id === newMsg.id)) {
        allChatMessages.push(newMsg);
        allChatMessages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        renderChatMessages();
        scrollChatToBottom();
      }
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: TABLE_CHAT }, () => {
      loadChatMessages();
    })
    .subscribe((status, err) => {
      if (err) console.error('[Realtime chat_messages error]', err);
    });

  // ── Notes Realtime ──
  notesChannel = db.channel('public:notes')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE_NOTES }, payload => {
      const note = payload.new;
      if (!note || note.id !== 1) return;

      const area = document.getElementById('notesArea');
      // If user is not currently focused on the textarea, update it live
      if (area && document.activeElement !== area) {
        area.value = note.content || '';
        updateNotesStats(area.value);
        const statusEl = document.getElementById('notesStatus');
        if (statusEl) {
          statusEl.innerHTML = '✓ <span>Sincronizado en tiempo real</span>';
          statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-medium flex items-center gap-1';
        }
      }
    })
    .subscribe((status, err) => {
      if (err) console.error('[Realtime notes error]', err);
    });
}

/** Fetch chat messages from Supabase ordered chronologically. */
async function loadChatMessages() {
  const container = document.getElementById('chatMessages');
  if (!container) return;

  if (allChatMessages.length === 0) {
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full py-16 text-slate-500">
        <div class="spinner mb-3"></div>
        <p class="text-xs text-slate-400">Cargando chat desde Supabase…</p>
      </div>
    `;
  }

  try {
    const { data, error } = await db
      .from(TABLE_CHAT)
      .select('*')
      .order('created_at', { ascending: true });

    if (error) throw error;
    allChatMessages = data || [];
    renderChatMessages();
    scrollChatToBottom();
  } catch (err) {
    console.error('[loadChatMessages]', err);
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full py-16 text-slate-500">
        <div class="text-3xl mb-2">⚠️</div>
        <p class="text-xs text-rose-400">Error al cargar chat: ${escHtml(err.message)}</p>
      </div>
    `;
  }
}

/** Render all chat messages into the chat container. */
function renderChatMessages() {
  const container = document.getElementById('chatMessages');
  if (!container) return;

  if (allChatMessages.length === 0) {
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full py-16 text-slate-500">
        <div class="text-4xl mb-2 opacity-50">💬</div>
        <p class="text-sm font-semibold text-slate-300">Sin mensajes todavía</p>
        <p class="text-xs text-slate-500 mt-1">Escribe el primer mensaje para conversar en tiempo real con Supabase.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = allChatMessages.map(msg => {
    const isMe = msg.spotter === activeProfile;
    const emoji = msg.spotter === 'Afrenchcarspotter' ? '🇫🇷' : '🎯';
    const alignClass = isMe ? 'items-end' : 'items-start';
    const bubbleClass = isMe ? 'chat-bubble-me' : 'chat-bubble-other';
    const senderColor = msg.spotter === 'Afrenchcarspotter' ? 'text-blue-300 font-bold' : 'text-purple-300 font-bold';
    const headerTitle = isMe ? `Tú (${emoji} ${escHtml(msg.spotter || 'Spotter')})` : `${emoji} ${escHtml(msg.spotter || 'Spotter')}`;
    const formattedTime = formatChatTimestamp(msg.created_at);

    return `
      <div class="flex flex-col ${alignClass} space-y-1">
        <div class="flex items-center gap-1.5 text-[11px] px-1 text-slate-400 font-medium">
          <span class="${senderColor}">${headerTitle}</span>
          <span class="text-slate-600">·</span>
          <span class="text-slate-400 font-mono text-[10px]">${escHtml(formattedTime)}</span>
        </div>
        <div class="${bubbleClass} px-4 py-2.5 max-w-[85%] sm:max-w-[75%] text-sm shadow-md leading-relaxed whitespace-pre-wrap break-words">
          ${escHtml(msg.mensaje || '')}
        </div>
      </div>
    `;
  }).join('');
}

/** Scroll chat container to bottom. */
function scrollChatToBottom() {
  const container = document.getElementById('chatMessages');
  if (container) {
    container.scrollTop = container.scrollHeight;
  }
}

/** Send chat message to Supabase. */
async function sendChatMessage(event) {
  event.preventDefault();
  const input = document.getElementById('chatInput');
  const text = (input.value || '').trim();
  if (!text) return;

  const btn = document.getElementById('chatSendBtn');
  btn.disabled = true;

  const payload = {
    spotter: activeProfile || 'Afrenchcarspotter',
    mensaje: text
  };

  try {
    const { data, error } = await db.from(TABLE_CHAT).insert([payload]).select().single();
    if (error) throw error;

    input.value = '';

    // Optimistically append if not received via realtime immediately
    if (data && !allChatMessages.some(m => m.id === data.id)) {
      allChatMessages.push(data);
      allChatMessages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      renderChatMessages();
      scrollChatToBottom();
    }
  } catch (err) {
    console.error('[sendChatMessage]', err);
    showToast('❌', `Error al enviar: ${err.message}`);
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

/** Clear all chat messages from Supabase after confirmation. */
async function clearChatHistory() {
  if (!confirm('¿Eliminar todos los mensajes del chat en Supabase? Esta acción no se puede deshacer y borrará el historial para ambos usuarios.')) {
    return;
  }

  try {
    const { error } = await db.from(TABLE_CHAT).delete().neq('id', 0);
    if (error) throw error;

    allChatMessages = [];
    renderChatMessages();
    showToast('🗑️', 'Chat vaciado en Supabase');
  } catch (err) {
    console.error('[clearChatHistory]', err);
    showToast('❌', `Error al vaciar chat: ${err.message}`);
  }
}

// ============================================================
// NOTAS (SUPABASE SYNC & AUTO-SAVE)
// ============================================================

/** Load note id=1 from Supabase into textarea. */
async function loadNotes() {
  const statusEl = document.getElementById('notesStatus');
  if (statusEl) {
    statusEl.innerHTML = '⏳ <span class="text-slate-400">Cargando…</span>';
    statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 border border-slate-700 font-medium flex items-center gap-1';
  }

  try {
    const { data, error } = await db.from(TABLE_NOTES).select('*').eq('id', 1).maybeSingle();
    if (error) throw error;

    let noteContent = '';
    if (!data) {
      // Initialize row with id=1
      await db.from(TABLE_NOTES).upsert({ id: 1, content: '' });
    } else {
      noteContent = data.content || '';
    }

    const area = document.getElementById('notesArea');
    if (area) {
      area.value = noteContent;
      updateNotesStats(noteContent);
    }

    if (statusEl) {
      statusEl.innerHTML = '✓ <span>Sincronizado</span>';
      statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-medium flex items-center gap-1';
    }
  } catch (err) {
    console.error('[loadNotes]', err);
    if (statusEl) {
      statusEl.innerHTML = '⚠️ <span class="text-rose-400">Error al sincronizar</span>';
      statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-medium flex items-center gap-1';
    }
  }
}

/** Debounced auto-save on typing. */
function handleNotesInput() {
  const area = document.getElementById('notesArea');
  if (!area) return;

  const text = area.value;
  updateNotesStats(text);

  const statusEl = document.getElementById('notesStatus');
  if (statusEl) {
    statusEl.innerHTML = '⏳ <span class="text-amber-300">Guardando en Supabase…</span>';
    statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium flex items-center gap-1';
  }

  clearTimeout(notesSaveTimeout);
  notesSaveTimeout = setTimeout(() => {
    saveNoteToSupabase(text);
  }, 700);
}

/** Commit note content to Supabase table notes row id=1. */
async function saveNoteToSupabase(content) {
  const statusEl = document.getElementById('notesStatus');
  try {
    const { error } = await db.from(TABLE_NOTES).upsert({
      id: 1,
      content: content,
      updated_at: new Date().toISOString()
    });

    if (error) throw error;

    if (statusEl) {
      statusEl.innerHTML = '✓ <span>Guardado en Supabase</span>';
      statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-medium flex items-center gap-1';
    }
  } catch (err) {
    console.error('[saveNoteToSupabase]', err);
    if (statusEl) {
      statusEl.innerHTML = '❌ <span class="text-rose-400">Error al guardar</span>';
      statusEl.className = 'text-xs px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-medium flex items-center gap-1';
    }
    showToast('❌', `Error guardando nota: ${err.message}`);
  }
}

/** Manual save button action. */
async function saveNoteToSupabaseManual() {
  clearTimeout(notesSaveTimeout);
  const area = document.getElementById('notesArea');
  if (!area) return;
  await saveNoteToSupabase(area.value);
  showToast('💾', 'Nota guardada en Supabase');
}

/** Update character and word count for the notes textarea. */
function updateNotesStats(text) {
  const statsEl = document.getElementById('notesStats');
  if (!statsEl) return;

  const charCount = text.length;
  const wordCount = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
  statsEl.textContent = `${charCount} caracteres · ${wordCount} palabra${wordCount !== 1 ? 's' : ''}`;
}

/** Copy notes content to clipboard. */
async function copyNotesToClipboard() {
  const area = document.getElementById('notesArea');
  if (!area || !area.value) {
    showToast('ℹ️', 'El bloc de notas está vacío');
    return;
  }

  try {
    await navigator.clipboard.writeText(area.value);
    showToast('📋', 'Notas copiadas al portapapeles');
  } catch (e) {
    area.select();
    document.execCommand('copy');
    showToast('📋', 'Notas copiadas');
  }
}

/** Clear shared notes in Supabase. */
async function clearNotes() {
  const area = document.getElementById('notesArea');
  if (!area || !area.value) return;

  if (!confirm('¿Limpiar el bloc de notas compartido en Supabase? Esta acción se reflejará para ambos usuarios.')) {
    return;
  }

  area.value = '';
  updateNotesStats('');
  await saveNoteToSupabase('');
  showToast('🗑️', 'Notas limpiadas en Supabase');
}

/** Format created_at date/time for chat bubble. */
function formatChatTimestamp(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const hr = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${mon} ${hr}:${min}`;
  } catch {
    return String(ts);
  }
}

// ============================================================
// UTILITIES
// ============================================================

/**
 * Normalize a license plate: remove all whitespace and convert to uppercase.
 * Ensures "3984 MMV" and "3984MMV" are treated as the same plate.
 * @param {string} val - Raw plate input from the user.
 * @returns {string} Normalized plate string (e.g. "3984MMV").
 */
function normalizeMatricula(val) {
  if (!val) return '';
  return String(val).replace(/\s+/g, '').toUpperCase();
}

/**
 * Open a Google search for a spot's ficha técnica in a new tab.
 * Query format: "[marca] [modelo] [version] [generacion] ficha técnica"
 * @param {number} spotId - The spot's ID to look up in allSpots.
 */
function openGoogleSearch(spotId) {
  const spot = allSpots.find(s => s.id === spotId);
  if (!spot) return;

  const parts = [
    spot.marca,
    spot.modelo,
    spot.version,
    spot.generacion,
    'ficha técnica'
  ].filter(Boolean);

  const query = encodeURIComponent(parts.join(' '));
  window.open(`https://www.google.com/search?q=${query}`, '_blank', 'noopener,noreferrer');
}

/** Convert an empty string to null (for nullable DB fields). */
function nullify(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

/** Format a date string as dd/mm/yy. */
function formatDate(dateStr) {
  if (!dateStr) return '<span class="text-slate-600">—</span>';
  try {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${String(y).slice(-2)}`;
  } catch {
    return dateStr;
  }
}

/** Format timestamp (created_at). */
function formatTimestamp(ts) {
  if (!ts) return '<span class="text-slate-600">—</span>';
  try {
    const d = new Date(ts);
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const yr = String(d.getFullYear()).slice(-2);
    const hr = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${mon}/${yr} ${hr}:${min}`;
  } catch {
    return escHtml(String(ts));
  }
}

/** Format rareza (decimal 1.0 - 10.0) with custom badge. */
function formatRarezaBadge(n) {
  if (n === null || n === undefined || n === '') return '<span class="text-slate-600">—</span>';
  const num = parseFloat(n);
  if (isNaN(num)) return escHtml(String(n));

  const numStr = num.toFixed(1).replace(/\.0$/, '');
  let badgeStyle = 'bg-slate-800 text-slate-300 border-slate-700/60';
  let icon = '⭐';

  if (num >= 9.0) {
    badgeStyle = 'bg-amber-500/15 text-amber-300 border-amber-500/40 font-bold shadow-sm shadow-amber-500/20';
    icon = '🔥';
  } else if (num >= 7.5) {
    badgeStyle = 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30 font-semibold';
    icon = '⭐';
  } else if (num >= 5.0) {
    badgeStyle = 'bg-sky-500/15 text-sky-300 border-sky-500/30 font-medium';
    icon = '✨';
  } else {
    badgeStyle = 'bg-slate-700/30 text-slate-400 border-slate-600/30';
    icon = '⚪';
  }

  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border ${badgeStyle}">${icon} ${numStr}</span>`;
}

/** Format subido state badge (stories, post, etc.) */
function formatSubidoBadge(val) {
  if (!val) return '<span class="text-slate-600 text-xs">No</span>';
  const s = String(val).toLowerCase();
  if (s === 'stories') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-pink-500/15 text-pink-300 border border-pink-500/30">📸 stories</span>';
  }
  if (s === 'post') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-purple-500/15 text-purple-300 border border-purple-500/30">🖼️ post</span>';
  }
  if (s === 'true') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">✅ Sí</span>';
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-slate-800 text-slate-300 border border-slate-700">${escHtml(val)}</span>`;
}

/** Format edicion_limitada badge. */
function formatEdicionBadge(val) {
  if (!val) return '<span class="text-slate-600 text-xs">—</span>';
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-amber-500/10 text-amber-200 border border-amber-500/20" title="${escAttr(val)}">✨ ${escHtml(val)}</span>`;
}

/** Format dudas_o_falso badge. */
function formatDudasBadge(val) {
  if (val) {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">❓ Sí</span>';
  }
  return '<span class="text-slate-600 text-xs">No</span>';
}

/** Return the CSS class for a spotter badge. */
function getSpotterBadgeClass(spotter) {
  return spotter === 'Lonkyon' ? 'badge-lonkyon' : 'badge-french';
}

/** Format a SQL result cell value for display. */
function formatSQLCell(val) {
  if (val === null || val === undefined) return '<span class="text-slate-700 italic">null</span>';
  if (typeof val === 'boolean') return val ? '✅' : '❌';
  if (typeof val === 'object') return escHtml(JSON.stringify(val)).slice(0, 80);
  const s = String(val);
  return escHtml(s.length > 80 ? s.slice(0, 80) + '…' : s);
}

/** Escape HTML special characters to prevent XSS. */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Escape an HTML attribute value. */
function escAttr(str) {
  return escHtml(str).replace(/'/g, '&#39;');
}

// ── Alert helpers ────────────────────────────────────────────

/**
 * Show an alert message in the given element.
 * @param {string} elementId
 * @param {string} html       - Can contain basic HTML (bold, em, br)
 * @param {'success'|'warning'|'error'} type
 */
function showAlert(elementId, html, type = 'error') {
  const el = document.getElementById(elementId);
  el.innerHTML = html;
  el.className = `mb-4 rounded-xl p-4 text-sm font-medium leading-snug alert-${type}`;
  el.style.display = '';
  el.classList.remove('hidden');
}

function hideAlert(elementId) {
  const el = document.getElementById(elementId);
  el.classList.add('hidden');
}

// ── Toast ────────────────────────────────────────────────────

/**
 * Show a toast notification.
 * @param {string} icon
 * @param {string} message
 * @param {number} duration  - ms to display (default 3 s)
 */
function showToast(icon, message, duration = 3000) {
  const toast = document.getElementById('toast');
  document.getElementById('toastIcon').textContent = icon;
  document.getElementById('toastMessage').textContent = message;

  toast.classList.add('toast-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('toast-show'), duration);
}

// ============================================================
// PWA – Service Worker registration
// ============================================================

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // SW registration failed – app still works as a regular web page
    });
  });
}

// ============================================================
// INIT
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  // Restore or prompt for profile
  initProfile();

  // Default tab
  switchTab('table');

  // Default date on new-spot form
  setTodayDate();

  // Close edit modal when clicking the backdrop
  const editModal = document.getElementById('editModal');
  editModal.addEventListener('click', e => {
    if (e.target === editModal) closeEditModal();
  });

  // Ctrl/Cmd + Enter → execute SQL
  document.getElementById('sqlInput').addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      executeSQL();
    }
  });

  // Inicializar búsqueda rápida en Google
  initQuickSearch();
});
