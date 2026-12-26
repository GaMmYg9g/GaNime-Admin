
"use strict";

import {
  db,
  comprobarAdministrador,
  errorMessage
} from "./supabase.js";

const $ = (id) => document.getElementById(id);

const BUCKET = "anime-images";
const PAGE_SIZE = 24;
const PUBLICATION_TYPES = ["noticia", "informacion", "evento"];

let currentUser = null;
let animes = [];
let filteredAnimes = [];
let currentPage = 1;
let currentCoverUrl = "";
let selectedCoverFile = null;
let removeCurrentCover = false;
let seasonEntries = [];
let downloadEntries = [];
let editingAnime = false;
let previewObjectURL = null;

let publications = [];
let currentPublicationType = "noticia";
let currentPublicationImageUrl = "";
let selectedPublicationImageFile = null;
let removeCurrentPublicationImage = false;
let publicationPreviewObjectURL = null;
let publicationReturnView = "noticias";
let editingPublication = false;

const form = $("anime-form");
const publicationForm = $("publication-form");

// =====================================================
// UTILIDADES
// =====================================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function showToast(message, type = "success") {
  const container = $("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => toast.classList.add("toast-visible"), 20);

  setTimeout(() => {
    toast.classList.remove("toast-visible");
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function setFormMessage(message, type = "error") {
  const element = $("anime-form-message");
  if (!element) return;

  element.textContent = message;
  element.className = `form-message ${type}`;
}

function clearFormMessage() {
  const element = $("anime-form-message");
  if (!element) return;

  element.textContent = "";
  element.className = "form-message";
}

function setSaving(saving) {
  const button = $("save-anime-button");
  if (!button) return;

  button.disabled = saving;
  button.textContent = saving
    ? "Guardando..."
    : editingAnime ? "Guardar cambios" : "Guardar anime";
}

function normalizeNumber(value) {
  if (value === "" || value === null || value === undefined) return null;

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeText(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function splitLines(value) {
  return String(value ?? "")
    .split("\n")
    .map(item => item.trim())
    .filter(Boolean);
}

function splitCategories(value) {
  return String(value ?? "")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
}

// Convierte extra_data en un objeto sin perder sus propiedades.
function normalizeExtraData(value) {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }

  if (
    typeof value !== "object" ||
    Array.isArray(value) ||
    value === null
  ) {
    return {};
  }

  return { ...value };
}

function generateSlug(title) {
  return String(title ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "publicacion";
}

async function createUniqueSlug(title, excludeId = null) {
  const base = generateSlug(title);
  let candidate = base;
  let counter = 2;

  while (true) {
    const { data, error } = await db
      .from("animes")
      .select("id")
      .eq("slug", candidate)
      .limit(1);

    if (error) throw error;

    const conflict = (data || []).some(item => item.id !== excludeId);

    if (!conflict) return candidate;

    candidate = `${base}-${counter++}`;

    if (counter > 1000) {
      throw new Error("No se pudo generar un identificador único.");
    }
  }
}

async function createUniquePublicationSlug(title, excludeId = null, requestedSlug = "") {
  const base = generateSlug(requestedSlug || title);
  let candidate = base;
  let counter = 2;

  while (true) {
    let query = db
      .from("publicaciones")
      .select("id")
      .eq("slug", candidate)
      .limit(1);

    const { data, error } = await query;

    if (error) throw error;

    const conflict = (data || []).some(item => item.id !== excludeId);

    if (!conflict) return candidate;

    candidate = `${base}-${counter++}`;

    if (counter > 1000) {
      throw new Error("No se pudo generar una dirección única.");
    }
  }
}

function formatDate(value) {
  if (!value) return "Sin fecha";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";

  return date.toLocaleDateString("es", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatDateTime(value) {
  if (!value) return "Sin fecha";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";

  return date.toLocaleString("es", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function isValidHttpUrl(value) {
  if (!value) return true;

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function toLocalDateTimeInput(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromDateTimeInput(value) {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// =====================================================
// NAVEGACIÓN
// =====================================================

const viewTitles = {
  dashboard: "Dashboard",
  animes: "Todos los animes",
  crear: "Agregar anime",
  sagas: "Sagas",
  ajustes: "Ajustes",
  noticias: "Noticias",
  informaciones: "Informaciones",
  eventos: "Eventos",
  "publicacion-form": "Crear publicación"
};

function showView(viewName) {
  const target = $(`view-${viewName}`);
  if (!target) return;

  document.querySelectorAll(".panel-view").forEach(section => {
    section.classList.remove("active");
  });

  target.classList.add("active");

  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === viewName);
  });

  if ($("page-title")) {
    $("page-title").textContent = viewTitles[viewName] || "GaNime Admin";
  }

  closeMobileMenu();

  if (viewName === "animes") renderAnimeList();
  if (viewName === "sagas") renderSagas();

  if (PUBLICATION_TYPES.includes(viewName)) {
    renderPublications(viewName);
  }
}

function closeMobileMenu() {
  $("sidebar")?.classList.remove("sidebar-open");
  $("panel-overlay")?.classList.remove("visible");
}

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

document.querySelectorAll("[data-action]").forEach(button => {
  button.addEventListener("click", () => {
    const action = button.dataset.action;

    if (action === "crear") {
      resetAnimeForm();
      showView("crear");
    }

    if (action === "animes") showView("animes");
    if (action === "sagas") showView("sagas");
    if (action === "noticias") showView("noticias");
    if (action === "informaciones") showView("informaciones");
    if (action === "eventos") showView("eventos");
  });
});

$("mobile-menu-button")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("sidebar-open");
  $("panel-overlay")?.classList.toggle("visible");
});

$("panel-overlay")?.addEventListener("click", closeMobileMenu);

$("cancel-anime-form")?.addEventListener("click", () => {
  resetAnimeForm();
  showView("animes");
});

// =====================================================
// SESIÓN Y AUTORIZACIÓN
// =====================================================

async function verifyAdminSession() {
  const { data, error } = await db.auth.getSession();

  if (error) throw error;

  if (!data.session) {
    window.location.replace("./index.html");
    return false;
  }

  currentUser = data.session.user;

  const result = await comprobarAdministrador();

  if (!result.correcto || !result.esAdmin) {
    await db.auth.signOut();
    window.location.replace("./index.html");
    return false;
  }

  const email = currentUser.email || "Administrador";

  if ($("admin-name")) {
    $("admin-name").textContent =
      currentUser.user_metadata?.nombre || email.split("@")[0];
  }

  if ($("settings-email")) {
    $("settings-email").textContent = email;
  }

  return true;
}

async function logout() {
  try {
    const { error } = await db.auth.signOut();
    if (error) throw error;

    window.location.replace("./index.html");
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

$("logout-button")?.addEventListener("click", logout);
$("settings-logout")?.addEventListener("click", logout);

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT" || !session) {
    window.location.replace("./index.html");
  }
});

// =====================================================
// CARGA DE ANIMES
// =====================================================

async function loadAnimes() {
  const list = $("anime-list");

  if (list) {
    list.innerHTML = `
      <div class="empty-state">
        <span>▣</span>
        <p>Cargando catálogo...</p>
      </div>
    `;
  }

  try {
    const { data, error } = await db
      .from("animes")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    animes = data || [];

    updateDashboard();
    applyAnimeFilters();
    renderRecentAnimes();
    renderSagas();

  } catch (error) {
    console.error("Error cargando animes:", error);
    showToast(errorMessage(error), "error");

    if (list) {
      list.innerHTML = `
        <div class="empty-state">
          <span>⚠</span>
          <p>No se pudo cargar el catálogo.</p>
        </div>
      `;
    }
  }
}

function updateDashboard() {
  const total = animes.length;
  const active = animes.filter(item => item.activo).length;
  const featured = animes.filter(item => item.destacado).length;

  if ($("stat-total")) $("stat-total").textContent = total;
  if ($("stat-active")) $("stat-active").textContent = active;
  if ($("stat-featured")) $("stat-featured").textContent = featured;
  if ($("stat-inactive")) $("stat-inactive").textContent = total - active;
}

// =====================================================
// LISTADO Y FILTROS DE ANIMES
// =====================================================

function applyAnimeFilters() {
  const search = ($("anime-search")?.value || "").trim().toLowerCase();
  const status = $("anime-status-filter")?.value || "all";
  const sort = $("anime-sort")?.value || "recent";

  filteredAnimes = animes.filter(anime => {
    const searchable = [
      anime.titulo,
      ...(anime.aliases || []),
      anime.saga_name,
      anime.estudio
    ].join(" ").toLowerCase();

    if (search && !searchable.includes(search)) return false;
    if (status === "active" && !anime.activo) return false;
    if (status === "inactive" && anime.activo) return false;
    if (status === "featured" && !anime.destacado) return false;

    return true;
  });

  if (sort === "recent") {
    filteredAnimes.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  if (sort === "oldest") {
    filteredAnimes.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }

  if (sort === "alphabetical") {
    filteredAnimes.sort((a, b) =>
      (a.titulo || "").localeCompare(b.titulo || "", "es")
    );
  }

  if (sort === "rating") {
    filteredAnimes.sort((a, b) =>
      (Number(b.valoracion) || 0) - (Number(a.valoracion) || 0)
    );
  }

  currentPage = 1;
  renderAnimeList();
}

$("anime-search")?.addEventListener("input", applyAnimeFilters);
$("anime-status-filter")?.addEventListener("change", applyAnimeFilters);
$("anime-sort")?.addEventListener("change", applyAnimeFilters);
$("refresh-animes")?.addEventListener("click", loadAnimes);

function renderAnimeList() {
  const container = $("anime-list");
  const count = $("anime-results-count");
  const pagination = $("anime-pagination");

  if (!container) return;

  const total = filteredAnimes.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  currentPage = Math.min(currentPage, pages);

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredAnimes.slice(start, start + PAGE_SIZE);

  if (count) {
    count.textContent =
      `${total} anime${total === 1 ? "" : "s"} encontrado${total === 1 ? "" : "s"}`;
  }

  if (!total) {
    container.innerHTML = `
      <div class="empty-state">
        <span>⌕</span>
        <p>No se encontraron animes.</p>
      </div>
    `;

    if (pagination) pagination.innerHTML = "";
    return;
  }

  container.innerHTML = pageItems.map(anime => {
    const title = escapeHTML(anime.titulo);
    const image = anime.portada_url
      ? `<img src="${escapeHTML(anime.portada_url)}" alt="${title}" loading="lazy">`
      : `<div class="anime-no-cover">▣</div>`;

    const status = anime.activo
      ? `<span class="anime-status active">Activo</span>`
      : `<span class="anime-status inactive">Oculto</span>`;

    const featured = anime.destacado
      ? `<span class="anime-featured">★ Destacado</span>`
      : "";

    const details = [anime.year, anime.tipo, anime.estado]
      .filter(Boolean).map(escapeHTML).join(" · ");

    return `
      <article class="anime-admin-card" data-id="${escapeHTML(anime.id)}">
        <div class="anime-admin-cover">
          ${image}
          ${anime.destacado ? `<span class="cover-star">★</span>` : ""}
        </div>

        <div class="anime-admin-info">
          <h3>${title}</h3>
          <p>${details || "Sin información adicional"}</p>

          <div class="anime-card-badges">
            ${status}
            ${featured}
          </div>

          <div class="anime-card-date">${formatDate(anime.created_at)}</div>

          <div class="anime-card-actions">
            <button type="button" class="secondary-button"
              data-edit="${escapeHTML(anime.id)}">Editar</button>

            <button type="button" class="danger-button"
              data-delete="${escapeHTML(anime.id)}">Eliminar</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  if (pagination) {
    pagination.innerHTML = `
      <button type="button" class="secondary-button"
        data-page="${currentPage - 1}"
        ${currentPage <= 1 ? "disabled" : ""}>← Anterior</button>

      <span>Página ${currentPage} de ${pages}</span>

      <button type="button" class="secondary-button"
        data-page="${currentPage + 1}"
        ${currentPage >= pages ? "disabled" : ""}>Siguiente →</button>
    `;
  }
}

$("anime-list")?.addEventListener("click", event => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");

  if (editButton) {
    const anime = animes.find(item => item.id === editButton.dataset.edit);
    if (anime) editAnime(anime);
  }

  if (deleteButton) deleteAnime(deleteButton.dataset.delete);
});

$("anime-pagination")?.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button || button.disabled) return;

  currentPage = Number(button.dataset.page);
  renderAnimeList();

  $("view-animes")?.scrollIntoView({ behavior: "smooth" });
});

// =====================================================
// ÚLTIMOS REGISTROS
// =====================================================

function renderRecentAnimes() {
  const container = $("recent-animes");
  if (!container) return;

  const recent = [...animes]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  if (!recent.length) {
    container.innerHTML = `
      <div class="empty-state">
        <span>▣</span>
        <p>Aún no hay animes registrados.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = recent.map(anime => `
    <div class="recent-anime-item">
      <div class="recent-anime-image">
        ${anime.portada_url
          ? `<img src="${escapeHTML(anime.portada_url)}" alt="" loading="lazy">`
          : "▣"}
      </div>

      <div class="recent-anime-info">
        <strong>${escapeHTML(anime.titulo)}</strong>
        <small>${formatDate(anime.created_at)}</small>
      </div>

      <button type="button" class="text-button"
        data-recent-edit="${escapeHTML(anime.id)}">Editar</button>
    </div>
  `).join("");
}

$("recent-animes")?.addEventListener("click", event => {
  const button = event.target.closest("[data-recent-edit]");
  if (!button) return;

  const anime = animes.find(item => item.id === button.dataset.recentEdit);
  if (anime) editAnime(anime);
});

// =====================================================
// VISTA PREVIA DE PORTADA DE ANIME
// =====================================================

function showCoverPreview(url) {
  const image = $("cover-preview");
  const placeholder = $("cover-placeholder");

  if (!image || !placeholder) return;

  if (!url) {
    image.removeAttribute("src");
    image.hidden = true;
    placeholder.hidden = false;
    return;
  }

  image.src = url;
  image.hidden = false;
  placeholder.hidden = true;
}

function releasePreviewURL() {
  if (previewObjectURL) {
    URL.revokeObjectURL(previewObjectURL);
    previewObjectURL = null;
  }
}

function CONFIG_FILE_TYPE_ALLOWED(file) {
  return [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif"
  ].includes(file.type);
}

$("anime-cover")?.addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!CONFIG_FILE_TYPE_ALLOWED(file)) {
    showToast("Formato de imagen no permitido.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("La imagen supera el límite de 5 MB.", "error");
    event.target.value = "";
    return;
  }

  releasePreviewURL();

  selectedCoverFile = file;
  removeCurrentCover = false;

  previewObjectURL = URL.createObjectURL(file);
  showCoverPreview(previewObjectURL);
});

$("remove-cover-button")?.addEventListener("click", () => {
  selectedCoverFile = null;
  removeCurrentCover = true;

  $("anime-cover").value = "";

  releasePreviewURL();
  showCoverPreview("");

  showToast("La portada se eliminará al guardar.");
});

async function uploadCover(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const path = `portadas/${crypto.randomUUID()}.${extension}`;

  const { error } = await db.storage
    .from(BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type
    });

  if (error) throw error;

  const { data } = db.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// =====================================================
// TEMPORADAS DINÁMICAS
// =====================================================

function renderSeasons() {
  const container = $("seasons-container");
  if (!container) return;

  if (!seasonEntries.length) {
    container.innerHTML = `
      <div class="dynamic-empty">
        Todavía no has agregado temporadas detalladas.
      </div>
    `;
    return;
  }

  container.innerHTML = seasonEntries.map((season, index) => `
    <div class="dynamic-item season-item" data-index="${index}">
      <div class="dynamic-item-heading">
        <strong>Temporada ${index + 1}</strong>
        <button type="button" class="text-button danger-text"
          data-remove-season="${index}">Eliminar</button>
      </div>

      <div class="form-grid">
        <div class="form-group">
          <label>Nombre</label>
          <input type="text" data-season-field="name"
            data-index="${index}"
            value="${escapeHTML(season.name || "")}"
            placeholder="Temporada 1">
        </div>

        <div class="form-group">
          <label>Número de episodios</label>
          <input type="number" min="0"
            data-season-field="episodes"
            data-index="${index}"
            value="${escapeHTML(season.episodes ?? "")}">
        </div>

        <div class="form-group full-width">
          <label>Enlace de temporada (opcional)</label>
          <input type="url" data-season-field="link"
            data-index="${index}"
            value="${escapeHTML(season.link || "")}"
            placeholder="https://...">
        </div>
      </div>
    </div>
  `).join("");
}

$("add-season-button")?.addEventListener("click", () => {
  seasonEntries.push({
    name: `Temporada ${seasonEntries.length + 1}`,
    episodes: null,
    link: ""
  });

  renderSeasons();
});

$("seasons-container")?.addEventListener("input", event => {
  const field = event.target.dataset.seasonField;
  const index = Number(event.target.dataset.index);

  if (!field || !seasonEntries[index]) return;

  seasonEntries[index][field] = field === "episodes"
    ? normalizeNumber(event.target.value)
    : event.target.value;
});

$("seasons-container")?.addEventListener("click", event => {
  const button = event.target.closest("[data-remove-season]");
  if (!button) return;

  seasonEntries.splice(Number(button.dataset.removeSeason), 1);
  renderSeasons();
});

// =====================================================
// DESCARGAS DINÁMICAS
// =====================================================

function renderDownloads() {
  const container = $("downloads-container");
  if (!container) return;

  if (!downloadEntries.length) {
    container.innerHTML = `
      <div class="dynamic-empty">
        Todavía no has agregado enlaces adicionales.
      </div>
    `;
    return;
  }

  container.innerHTML = downloadEntries.map((download, index) => `
    <div class="dynamic-item download-item" data-index="${index}">
      <div class="dynamic-item-heading">
        <strong>Enlace ${index + 1}</strong>
        <button type="button" class="text-button danger-text"
          data-remove-download="${index}">Eliminar</button>
      </div>

      <div class="form-grid">
        <div class="form-group">
          <label>Nombre o descripción</label>
          <input type="text" data-download-field="title"
            data-index="${index}"
            value="${escapeHTML(download.title || "")}"
            placeholder="Descarga completa">
        </div>

        <div class="form-group">
          <label>Calidad</label>
          <input type="text" data-download-field="quality"
            data-index="${index}"
            value="${escapeHTML(download.quality || "")}"
            placeholder="1080p">
        </div>

        <div class="form-group">
          <label>Tamaño</label>
          <input type="text" data-download-field="size"
            data-index="${index}"
            value="${escapeHTML(download.size || "")}"
            placeholder="2 GB">
        </div>

        <div class="form-group">
          <label>Enlace</label>
          <input type="url" data-download-field="url"
            data-index="${index}"
            value="${escapeHTML(download.url || "")}"
            placeholder="https://...">
        </div>
      </div>
    </div>
  `).join("");
}

$("add-download-button")?.addEventListener("click", () => {
  downloadEntries.push({
    title: "",
    quality: "",
    size: "",
    url: ""
  });

  renderDownloads();
});

$("downloads-container")?.addEventListener("input", event => {
  const field = event.target.dataset.downloadField;
  const index = Number(event.target.dataset.index);

  if (!field || !downloadEntries[index]) return;

  downloadEntries[index][field] = event.target.value;
});

$("downloads-container")?.addEventListener("click", event => {
  const button = event.target.closest("[data-remove-download]");
  if (!button) return;

  downloadEntries.splice(Number(button.dataset.removeDownload), 1);
  renderDownloads();
});

// =====================================================
// COLORES
// =====================================================

function updateColorLabel(inputId, labelId) {
  const input = $(inputId);
  const label = $(labelId);

  if (!input || !label) return;

  label.textContent = input.value.toUpperCase();
}

$("anime-color")?.addEventListener("input", () => {
  updateColorLabel("anime-color", "anime-color-value");
});

$("anime-card-bg")?.addEventListener("input", () => {
  updateColorLabel("anime-card-bg", "anime-card-bg-value");
});

// =====================================================
// RECOGER DATOS DEL FORMULARIO DE ANIME
// =====================================================

function collectAnimeData() {
  const title = $("anime-title").value.trim();

  if (!title) throw new Error("El título principal es obligatorio.");

  const rating = normalizeNumber($("anime-rating").value);

  if (rating !== null && (rating < 0 || rating > 10)) {
    throw new Error("La valoración debe estar entre 0 y 10.");
  }

  const seasons = seasonEntries.map(season => ({
    name: normalizeText(season.name),
    episodes: normalizeNumber(season.episodes),
    link: normalizeText(season.link)
  }));

  const downloads = downloadEntries.map(download => ({
    title: normalizeText(download.title),
    quality: normalizeText(download.quality),
    size: normalizeText(download.size),
    url: normalizeText(download.url)
  }));

  for (const season of seasons) {
    if (!isValidHttpUrl(season.link)) {
      throw new Error("Hay un enlace de temporada que no es válido.");
    }
  }

  for (const download of downloads) {
    if (download.url && !isValidHttpUrl(download.url)) {
      throw new Error("Hay un enlace de descarga que no es válido.");
    }
  }

  const mainDownload = $("anime-download-link").value.trim();

  if (!isValidHttpUrl(mainDownload)) {
    throw new Error("El enlace principal de descarga no es válido.");
  }

  // Conserva los datos JSON adicionales existentes.
  let extraData = {};
  const extraText = $("anime-extra").value.trim();

  if (extraText) {
    try {
      extraData = JSON.parse(extraText);
    } catch {
      throw new Error("Los datos adicionales no contienen JSON válido.");
    }

    if (!extraData || typeof extraData !== "object" || Array.isArray(extraData)) {
      throw new Error("Los datos adicionales deben ser un objeto JSON.");
    }
  }

  // Duración, audio y subtítulos se guardan dentro de extra_data.
  // No requieren crear columnas nuevas en Supabase.
  extraData = {
    ...extraData,
    duration_minutes: normalizeNumber($("anime-duration")?.value),
    audio: normalizeText($("anime-audio")?.value),
    subtitles: normalizeText($("anime-subtitles")?.value)
  };

  return {
    titulo: title,
    aliases: splitLines($("anime-aliases").value),
    descripcion: normalizeText($("anime-description").value),
    tipo: normalizeText($("anime-type").value),
    year: normalizeNumber($("anime-year").value),
    estudio: normalizeText($("anime-studio").value),
    creador: normalizeText($("anime-creator").value),
    estado: normalizeText($("anime-status").value),
    valoracion: rating,
    categorias: splitCategories($("anime-categories").value),

    saga_name: normalizeText($("anime-saga").value),
    saga_order: normalizeNumber($("anime-saga-order").value),

    temporadas_totales: normalizeNumber($("anime-seasons-total").value),
    temporada_actual: normalizeNumber($("anime-season-current").value),
    episodios_totales: normalizeNumber($("anime-episodes-total").value),
    episodios_actuales: normalizeNumber($("anime-episodes-current").value),
    partes_totales: normalizeNumber($("anime-parts-total").value),
    parte_actual: normalizeNumber($("anime-part-current").value),

    quality: normalizeText($("anime-quality").value),
    episode_size: normalizeText($("anime-episode-size").value),
    total_size: normalizeText($("anime-total-size").value),
    download_link: normalizeText(mainDownload),
    opening: normalizeText($("anime-opening").value),

    color: $("anime-color").value,
    card_bg: $("anime-card-bg").value,

    activo: $("anime-active").checked,
    destacado: $("anime-featured").checked,

    seasons_data: seasons,
    downloads_data: downloads,
    extra_data: extraData
  };
}

// =====================================================
// GUARDAR ANIME
// =====================================================

async function saveAnime(event) {
  event.preventDefault();
  clearFormMessage();

  let uploadedUrl = null;

  try {
    const animeData = collectAnimeData();
    const animeId = $("anime-id").value.trim();

    setSaving(true);

    if (selectedCoverFile) {
      setFormMessage("Subiendo portada...", "info");
      uploadedUrl = await uploadCover(selectedCoverFile);
      animeData.portada_url = uploadedUrl;
    } else if (removeCurrentCover) {
      animeData.portada_url = null;
    } else {
      animeData.portada_url = currentCoverUrl || null;
    }

    animeData.slug = await createUniqueSlug(animeData.titulo, animeId || null);

    let result;

    if (animeId) {
      result = await db.from("animes")
        .update(animeData)
        .eq("id", animeId)
        .select()
        .single();
    } else {
      result = await db.from("animes")
        .insert(animeData)
        .select()
        .single();
    }

    if (result.error) throw result.error;

    showToast(animeId
      ? "Cambios guardados correctamente."
      : "Anime agregado al catálogo.");

    await loadAnimes();

    resetAnimeForm();
    showView("animes");

  } catch (error) {
    console.error("Error guardando anime:", error);
    setFormMessage(errorMessage(error), "error");
    showToast(errorMessage(error), "error");

    if (uploadedUrl) {
      console.warn("Portada subida; el registro no se completó.");
    }
  } finally {
    setSaving(false);
  }
}

form?.addEventListener("submit", saveAnime);

// =====================================================
// EDITAR ANIME
// =====================================================

function editAnime(anime) {
  resetAnimeForm();

  editingAnime = true;

  $("form-title").textContent = "Editar anime";
  $("save-anime-button").textContent = "Guardar cambios";

  $("anime-id").value = anime.id;
  $("anime-title").value = anime.titulo || "";
  $("anime-aliases").value = (anime.aliases || []).join("\n");
  $("anime-description").value = anime.descripcion || "";

  $("anime-type").value = anime.tipo || "";
  $("anime-year").value = anime.year ?? "";
  $("anime-studio").value = anime.estudio || "";
  $("anime-creator").value = anime.creador || "";
  $("anime-status").value = anime.estado || "";
  $("anime-rating").value = anime.valoracion ?? "";

  $("anime-categories").value = (anime.categorias || []).join(", ");

  $("anime-saga").value = anime.saga_name || "";
  $("anime-saga-order").value = anime.saga_order ?? "";

  $("anime-seasons-total").value = anime.temporadas_totales ?? "";
  $("anime-season-current").value = anime.temporada_actual ?? "";
  $("anime-episodes-total").value = anime.episodios_totales ?? "";
  $("anime-episodes-current").value = anime.episodios_actuales ?? "";
  $("anime-parts-total").value = anime.partes_totales ?? "";
  $("anime-part-current").value = anime.parte_actual ?? "";

  $("anime-quality").value = anime.quality || "";
  $("anime-episode-size").value = anime.episode_size || "";
  $("anime-total-size").value = anime.total_size || "";
  $("anime-download-link").value = anime.download_link || "";
  $("anime-opening").value = anime.opening || "";

  $("anime-color").value = anime.color || "#9b5cff";
  $("anime-card-bg").value = anime.card_bg || "#171323";

  updateColorLabel("anime-color", "anime-color-value");
  updateColorLabel("anime-card-bg", "anime-card-bg-value");

  $("anime-active").checked = anime.activo !== false;
  $("anime-featured").checked = anime.destacado === true;

  // Recupera los datos adicionales, incluidos duración, audio y subtítulos.
  const extraData = normalizeExtraData(anime.extra_data);

  $("anime-extra").value = JSON.stringify(extraData, null, 2);

  if ($("anime-duration")) {
    $("anime-duration").value = extraData.duration_minutes ?? "";
  }

  if ($("anime-audio")) {
    $("anime-audio").value = extraData.audio ?? "";
  }

  if ($("anime-subtitles")) {
    $("anime-subtitles").value = extraData.subtitles ?? "";
  }

  currentCoverUrl = anime.portada_url || "";
  selectedCoverFile = null;
  removeCurrentCover = false;

  showCoverPreview(currentCoverUrl);

  seasonEntries = Array.isArray(anime.seasons_data)
    ? anime.seasons_data.map(item => ({ ...item }))
    : [];

  downloadEntries = Array.isArray(anime.downloads_data)
    ? anime.downloads_data.map(item => ({ ...item }))
    : [];

  renderSeasons();
  renderDownloads();

  clearFormMessage();
  showView("crear");

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// =====================================================
// LIMPIAR FORMULARIO DE ANIME
// =====================================================

function resetAnimeForm() {
  form?.reset();

  if ($("anime-id")) $("anime-id").value = "";

  editingAnime = false;

  if ($("form-title")) $("form-title").textContent = "Agregar nuevo anime";
  if ($("save-anime-button")) $("save-anime-button").textContent = "Guardar anime";

  if ($("anime-active")) $("anime-active").checked = true;
  if ($("anime-featured")) $("anime-featured").checked = false;

  if ($("anime-color")) $("anime-color").value = "#9b5cff";
  if ($("anime-card-bg")) $("anime-card-bg").value = "#171323";

  updateColorLabel("anime-color", "anime-color-value");
  updateColorLabel("anime-card-bg", "anime-card-bg-value");

  currentCoverUrl = "";
  selectedCoverFile = null;
  removeCurrentCover = false;

  if ($("anime-cover")) $("anime-cover").value = "";

  releasePreviewURL();
  showCoverPreview("");

  seasonEntries = [];
  downloadEntries = [];

  renderSeasons();
  renderDownloads();

  clearFormMessage();
}

$("reset-anime-form")?.addEventListener("click", () => {
  if (!confirm("¿Deseas limpiar todos los campos del formulario?")) return;

  resetAnimeForm();
  showToast("Formulario limpiado.");
});

// =====================================================
// ELIMINAR ANIME
// =====================================================

async function deleteAnime(id) {
  const anime = animes.find(item => item.id === id);
  if (!anime) return;

  const confirmed = confirm(
    `¿Seguro que deseas eliminar "${anime.titulo}"?\n\nEsta acción no se puede deshacer.`
  );

  if (!confirmed) return;

  try {
    const { error } = await db.from("animes").delete().eq("id", id);
    if (error) throw error;

    showToast("Anime eliminado correctamente.");
    await loadAnimes();

  } catch (error) {
    console.error("Error eliminando anime:", error);
    showToast(errorMessage(error), "error");
  }
}

// =====================================================
// SAGAS
// =====================================================

function renderSagas() {
  const container = $("saga-list");
  if (!container) return;

  const search = ($("saga-search")?.value || "").trim().toLowerCase();
  const sagaMap = new Map();

  animes.forEach(anime => {
    const name = String(anime.saga_name || "").trim();
    if (!name) return;

    const key = name.toLowerCase();

    if (!sagaMap.has(key)) {
      sagaMap.set(key, { name, animes: [] });
    }

    sagaMap.get(key).animes.push(anime);
  });

  const sagas = [...sagaMap.values()]
    .filter(saga => saga.name.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  if (!sagas.length) {
    container.innerHTML = `
      <div class="empty-state">
        <span>◇</span>
        <p>No hay sagas registradas.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = sagas.map(saga => {
    const items = saga.animes.sort((a, b) =>
      (a.saga_order ?? 999999) - (b.saga_order ?? 999999)
    );

    return `
      <article class="saga-card">
        <div class="saga-card-heading">
          <span class="saga-icon">◇</span>
          <div>
            <h3>${escapeHTML(saga.name)}</h3>
            <small>${items.length} anime${items.length === 1 ? "" : "s"}</small>
          </div>
        </div>

        <div class="saga-anime-list">
          ${items.map(anime => `
            <button type="button" class="saga-anime-item"
              data-saga-edit="${escapeHTML(anime.id)}">
              <span class="saga-order">${anime.saga_order ?? "—"}</span>
              <span>${escapeHTML(anime.titulo)}</span>
              <span>→</span>
            </button>
          `).join("")}
        </div>
      </article>
    `;
  }).join("");
}

$("saga-search")?.addEventListener("input", renderSagas);

$("saga-list")?.addEventListener("click", event => {
  const button = event.target.closest("[data-saga-edit]");
  if (!button) return;

  const anime = animes.find(item => item.id === button.dataset.sagaEdit);
  if (anime) editAnime(anime);
});

// =====================================================
// PUBLICACIONES: NOTICIAS, INFORMACIONES Y EVENTOS
// =====================================================

async function loadPublications() {
  try {
    const { data, error } = await db
      .from("publicaciones")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    publications = data || [];

    PUBLICATION_TYPES.forEach(type => renderPublications(type));

  } catch (error) {
    console.error("Error cargando publicaciones:", error);
    showToast("No se pudieron cargar las publicaciones: " + errorMessage(error), "error");
  }
}

function publicationTypeLabel(type) {
  const labels = {
    noticia: "Noticia",
    informacion: "Información",
    evento: "Evento"
  };

  return labels[type] || "Publicación";
}

function getPublicationElements(type) {
  const viewNames = {
    noticia: "noticias",
    informacion: "informaciones",
    evento: "eventos"
  };

  const view = viewNames[type];

  return {
    list: document.querySelector(
      `#view-${view} [data-publication-list]`
    ),
    search: document.querySelector(
      `#view-${view} [data-publication-search]`
    ),
    filter: document.querySelector(
      `#view-${view} [data-publication-filter]`
    ),
    count: $(`${view}-results-count`)
  };
}

function renderPublications(type) {
  if (!PUBLICATION_TYPES.includes(type)) return;

  const elements = getPublicationElements(type);
  const container = elements.list;

  if (!container) return;

  const search = (elements.search?.value || "").trim().toLowerCase();
  const filter = elements.filter?.value || "all";

  let items = publications.filter(item => item.tipo === type);

  items = items.filter(item => {
    const searchable = [
      item.titulo,
      item.resumen,
      item.contenido,
      item.ubicacion,
      item.slug
    ].join(" ").toLowerCase();

    if (search && !searchable.includes(search)) return false;

    if (filter === "published" && !item.publicado) return false;
    if (filter === "draft" && item.publicado) return false;
    if (filter === "featured" && !item.destacado) return false;

    return true;
  });

  if (elements.count) {
    elements.count.textContent =
      `${items.length} publicación${items.length === 1 ? "" : "es"}`;
  }

  if (!items.length) {
    container.innerHTML = `
      <div class="empty-state">
        <span>✦</span>
        <p>No hay publicaciones en esta sección.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map(item => {
    const image = item.imagen_url
      ? `<img src="${escapeHTML(item.imagen_url)}"
          alt="${escapeHTML(item.titulo)}" loading="lazy">`
      : `<div class="anime-no-cover">✦</div>`;

    const status = item.publicado
      ? `<span class="anime-status active">Publicado</span>`
      : `<span class="anime-status inactive">Borrador</span>`;

    const featured = item.destacado
      ? `<span class="anime-featured">★ Destacado</span>`
      : "";

    const date = item.tipo === "evento"
      ? formatDate(item.fecha_inicio || item.fecha_publicacion)
      : formatDate(item.fecha_publicacion || item.created_at);

    return `
      <article class="anime-admin-card publication-admin-card"
        data-publication-id="${escapeHTML(item.id)}">

        <div class="anime-admin-cover publication-admin-cover">
          ${image}
          ${item.destacado ? `<span class="cover-star">★</span>` : ""}
        </div>

        <div class="anime-admin-info">
          <h3>${escapeHTML(item.titulo)}</h3>
          <p>${escapeHTML(item.resumen || "Sin resumen")}</p>

          <div class="anime-card-badges">
            ${status}
            ${featured}
          </div>

          <div class="anime-card-date">${date}</div>

          <div class="anime-card-actions">
            <button type="button" class="secondary-button"
              data-publication-edit="${escapeHTML(item.id)}">Editar</button>

            <button type="button" class="danger-button"
              data-publication-delete="${escapeHTML(item.id)}">Eliminar</button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

// Búsqueda y filtros independientes

PUBLICATION_TYPES.forEach(type => {
  const elements = getPublicationElements(type);

  elements.search?.addEventListener("input", () => {
    renderPublications(type);
  });

  elements.filter?.addEventListener("change", () => {
    renderPublications(type);
  });
});

// Botones de crear y actualizar

document.querySelectorAll("[data-new-publication]").forEach(button => {
  button.addEventListener("click", () => {
    const type = button.dataset.newPublication;

    if (!PUBLICATION_TYPES.includes(type)) return;

    openNewPublication(type);
  });
});

document.querySelectorAll("[data-refresh-publications]").forEach(button => {
  button.addEventListener("click", loadPublications);
});

// Delegación de eventos para editar y eliminar

PUBLICATION_TYPES.forEach(type => {
  const elements = getPublicationElements(type);

  elements.list?.addEventListener("click", event => {
    const editButton = event.target.closest("[data-publication-edit]");
    const deleteButton = event.target.closest("[data-publication-delete]");

    if (editButton) {
      const item = publications.find(
        publication => publication.id === editButton.dataset.publicationEdit
      );

      if (item) editPublication(item);
    }

    if (deleteButton) {
      deletePublication(deleteButton.dataset.publicationDelete);
    }
  });
});

// =====================================================
// IMAGEN DE PUBLICACIÓN: VISTA PREVIA
// =====================================================

function releasePublicationPreviewURL() {
  if (publicationPreviewObjectURL) {
    URL.revokeObjectURL(publicationPreviewObjectURL);
    publicationPreviewObjectURL = null;
  }
}

function showPublicationImagePreview(url) {
  const image = $("publication-image-preview");
  const placeholder = $("publication-image-placeholder");
  const container = $("publication-image-preview-container");

  if (!image || !placeholder) return;

  if (!url) {
    image.removeAttribute("src");
    image.hidden = true;
    placeholder.hidden = false;

    if (container) container.classList.remove("has-image");
    return;
  }

  image.src = url;
  image.hidden = false;
  placeholder.hidden = true;

  if (container) container.classList.add("has-image");
}

$("publication-image")?.addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!CONFIG_FILE_TYPE_ALLOWED(file)) {
    showToast("Formato de imagen no permitido.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("La imagen supera el límite de 5 MB.", "error");
    event.target.value = "";
    return;
  }

  releasePublicationPreviewURL();

  selectedPublicationImageFile = file;
  removeCurrentPublicationImage = false;

  publicationPreviewObjectURL = URL.createObjectURL(file);
  showPublicationImagePreview(publicationPreviewObjectURL);
});

$("publication-remove-image")?.addEventListener("click", () => {
  selectedPublicationImageFile = null;
  removeCurrentPublicationImage = true;

  if ($("publication-image")) {
    $("publication-image").value = "";
  }

  releasePublicationPreviewURL();
  showPublicationImagePreview("");

  showToast("La imagen se eliminará al guardar.");
});

async function uploadPublicationImage(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const path = `publicaciones/${crypto.randomUUID()}.${extension}`;

  const { error } = await db.storage
    .from(BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type
    });

  if (error) throw error;

  const { data } = db.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// =====================================================
// FORMULARIO DE PUBLICACIONES
// =====================================================

function openNewPublication(type) {
  publicationReturnView = type;
  resetPublicationForm();

  currentPublicationType = type;

  if ($("publication-type")) {
    $("publication-type").value = type;
  }

  if ($("publication-form-title")) {
    $("publication-form-title").textContent =
      `Crear ${publicationTypeLabel(type).toLowerCase()}`;
  }

  if ($("publication-form-description")) {
    $("publication-form-description").textContent =
      `Completa los datos de esta ${publicationTypeLabel(type).toLowerCase()}.`;
  }

  showView("publicacion-form");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetPublicationForm() {
  publicationForm?.reset();

  editingPublication = false;
  currentPublicationImageUrl = "";
  selectedPublicationImageFile = null;
  removeCurrentPublicationImage = false;

  releasePublicationPreviewURL();

  if ($("publication-id")) $("publication-id").value = "";
  if ($("publication-published")) $("publication-published").checked = false;
  if ($("publication-featured")) $("publication-featured").checked = false;

  if ($("publication-image")) $("publication-image").value = "";

  if ($("publication-form-title")) {
    $("publication-form-title").textContent = "Crear publicación";
  }

  if ($("publication-form-description")) {
    $("publication-form-description").textContent = "";
  }

  if ($("publication-save-button")) {
    $("publication-save-button").textContent = "Guardar publicación";
    $("publication-save-button").disabled = false;
  }

  if ($("publication-message")) {
    $("publication-message").textContent = "";
    $("publication-message").className = "form-message";
  }

  showPublicationImagePreview("");
}

function editPublication(item) {
  resetPublicationForm();

  editingPublication = true;
  currentPublicationType = item.tipo;
  publicationReturnView = item.tipo === "noticia"
    ? "noticias"
    : item.tipo === "informacion"
      ? "informaciones"
      : "eventos";

  if ($("publication-id")) $("publication-id").value = item.id;
  if ($("publication-type")) $("publication-type").value = item.tipo;
  if ($("publication-title")) $("publication-title").value = item.titulo || "";
  if ($("publication-slug")) $("publication-slug").value = item.slug || "";
  if ($("publication-summary")) $("publication-summary").value = item.resumen || "";
  if ($("publication-content")) $("publication-content").value = item.contenido || "";

  if ($("publication-published")) {
    $("publication-published").checked = item.publicado === true;
  }

  if ($("publication-featured")) {
    $("publication-featured").checked = item.destacado === true;
  }

  if ($("publication-date")) {
    $("publication-date").value = toLocalDateTimeInput(item.fecha_publicacion);
  }

  if ($("publication-start")) {
    $("publication-start").value = toLocalDateTimeInput(item.fecha_inicio);
  }

  if ($("publication-end")) {
    $("publication-end").value = toLocalDateTimeInput(item.fecha_fin);
  }

  if ($("publication-location")) {
    $("publication-location").value = item.ubicacion || "";
  }

  currentPublicationImageUrl = item.imagen_url || "";
  selectedPublicationImageFile = null;
  removeCurrentPublicationImage = false;

  showPublicationImagePreview(currentPublicationImageUrl);

  if ($("publication-form-title")) {
    $("publication-form-title").textContent =
      `Editar ${publicationTypeLabel(item.tipo).toLowerCase()}`;
  }

  if ($("publication-form-description")) {
    $("publication-form-description").textContent =
      "Modifica los datos y guarda los cambios.";
  }

  showView("publicacion-form");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setPublicationMessage(message, type = "error") {
  const element = $("publication-message");
  if (!element) return;

  element.textContent = message;
  element.className = `form-message ${type}`;
}

function collectPublicationData() {
  const type = $("publication-type")?.value || currentPublicationType;
  const title = $("publication-title")?.value.trim() || "";
  const content = $("publication-content")?.value.trim() || "";

  if (!PUBLICATION_TYPES.includes(type)) {
    throw new Error("El tipo de publicación no es válido.");
  }

  if (!title) {
    throw new Error("El título es obligatorio.");
  }

  if (!content) {
    throw new Error("El contenido de la publicación es obligatorio.");
  }

  const startValue = $("publication-start")?.value || "";
  const endValue = $("publication-end")?.value || "";

  if (startValue && endValue) {
    if (new Date(endValue) < new Date(startValue)) {
      throw new Error("La fecha de finalización no puede ser anterior al inicio.");
    }
  }

  return {
    tipo: type,
    titulo: title,
    resumen: normalizeText($("publication-summary")?.value),
    contenido: content,
    publicado: $("publication-published")?.checked === true,
    destacado: $("publication-featured")?.checked === true,
    fecha_publicacion: fromDateTimeInput($("publication-date")?.value || ""),
    fecha_inicio: fromDateTimeInput(startValue),
    fecha_fin: fromDateTimeInput(endValue),
    ubicacion: normalizeText($("publication-location")?.value)
  };
}

async function savePublication(event) {
  event.preventDefault();

  const saveButton = $("publication-save-button");
  const publicationId = $("publication-id")?.value.trim() || "";

  let uploadedUrl = null;

  try {
    const data = collectPublicationData();

    if (saveButton) {
      saveButton.disabled = true;
      saveButton.textContent = "Guardando...";
    }

    if (selectedPublicationImageFile) {
      setPublicationMessage("Subiendo imagen...", "info");
      uploadedUrl = await uploadPublicationImage(selectedPublicationImageFile);
      data.imagen_url = uploadedUrl;
    } else if (removeCurrentPublicationImage) {
      data.imagen_url = null;
    } else {
      data.imagen_url = currentPublicationImageUrl || null;
    }

    data.slug = await createUniquePublicationSlug(
      data.titulo,
      publicationId || null,
      $("publication-slug")?.value.trim() || ""
    );

    data.updated_at = new Date().toISOString();

    let result;

    if (publicationId) {
      result = await db
        .from("publicaciones")
        .update(data)
        .eq("id", publicationId)
        .select()
        .single();
    } else {
      result = await db
        .from("publicaciones")
        .insert(data)
        .select()
        .single();
    }

    if (result.error) throw result.error;

    showToast(publicationId
      ? "Publicación actualizada correctamente."
      : "Publicación creada correctamente.");

    await loadPublications();

    resetPublicationForm();
    showView(publicationReturnView);

  } catch (error) {
    console.error("Error guardando publicación:", error);
    setPublicationMessage(errorMessage(error), "error");
    showToast(errorMessage(error), "error");

    if (uploadedUrl) {
      console.warn("Imagen subida; el registro no se completó.");
    }
  } finally {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = editingPublication
        ? "Guardar cambios"
        : "Guardar publicación";
    }
  }
}

publicationForm?.addEventListener("submit", savePublication);

// Cancelar formulario

function cancelPublicationForm() {
  resetPublicationForm();
  showView(publicationReturnView);
}

$("publication-cancel-button")?.addEventListener("click", cancelPublicationForm);
$("publication-cancel-form-button")?.addEventListener("click", cancelPublicationForm);

// =====================================================
// ELIMINAR PUBLICACIÓN
// =====================================================

async function deletePublication(id) {
  const item = publications.find(publication => publication.id === id);
  if (!item) return;

  const confirmed = confirm(
    `¿Seguro que deseas eliminar "${item.titulo}"?\n\nEsta acción no se puede deshacer.`
  );

  if (!confirmed) return;

  try {
    const { error } = await db
      .from("publicaciones")
      .delete()
      .eq("id", id);

    if (error) throw error;

    showToast("Publicación eliminada correctamente.");
    await loadPublications();

  } catch (error) {
    console.error("Error eliminando publicación:", error);
    showToast(errorMessage(error), "error");
  }
}

// =====================================================
// INICIALIZACIÓN
// =====================================================

async function initializePanel() {
  try {
    const authorized = await verifyAdminSession();

    if (!authorized) return;

    renderSeasons();
    renderDownloads();

    await loadAnimes();
    await loadPublications();

    showView("dashboard");

  } catch (error) {
    console.error("Error inicializando panel:", error);
    showToast(errorMessage(error), "error");

    await db.auth.signOut();
    window.location.replace("./index.html");
  }
}

initializePanel();
