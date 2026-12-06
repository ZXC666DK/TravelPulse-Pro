const authContainer = document.getElementById("authContainer");
const portalContainer = document.getElementById("portalContainer");
const siteNav = document.getElementById("siteNav");
const adminNavItem = document.getElementById("adminNavItem");
const adminSection = document.getElementById("admin-section");
const message = document.getElementById("message");

// Модальное окно
const locationDialog = document.getElementById("locationDialog");
const modalTitle = document.getElementById("modalTitle");
const locationForm = document.getElementById("locationForm");

// Поля локации
const titleInput = document.getElementById("title");
const categoryInput = document.getElementById("category");
const ratingInput = document.getElementById("rating");
const imageFileInput = document.getElementById("imageFile"); // Инпут выбора файла с устройства
const descriptionInput = document.getElementById("description");

// Фильтры
const searchInput = document.getElementById("searchInput");
const filterCategory = document.getElementById("filterCategory");
const sortSelect = document.getElementById("sortSelect");
const locationsContainer = document.getElementById("locationsContainer");

// Слайдер
const sliderTrack = document.getElementById("sliderTrack");
const sliderDots = document.getElementById("sliderDots");
let currentSlide = 0;
let slideInterval;
let editingId = null;
let currentUser = null;

/* ==================== ТЕМНАЯ / СВЕТЛАЯ ТЕМА ==================== */
const themeToggle = document.getElementById("themeToggle");
if (localStorage.getItem("theme") === "dark") {
  document.body.classList.add("dark-theme");
  if (themeToggle) themeToggle.textContent = "☀️ Светлая тема";
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    document.body.classList.toggle("dark-theme");
    const isDark = document.body.classList.contains("dark-theme");
    localStorage.setItem("theme", isDark ? "dark" : "light");
    themeToggle.textContent = isDark ? "☀️ Светлая тема" : "🌙 Темная тема";
  });
}

/* ==================== УТИЛИТА ЗАПРОСОВ И УВЕДОМЛЕНИЙ ==================== */
function showNotification(text, isError = false) {
  if (!message) return;
  message.textContent = text;
  message.hidden = false;
  message.style.background = isError ? "#fee2e2" : "#dcfce7";
  message.style.color = isError ? "#991b1b" : "#166534";
  setTimeout(() => { message.hidden = true; }, 4500);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers }
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    throw new Error("Сервер вернул некорректный ответ");
  }

  if (!res.ok) throw new Error(data.error || "Ошибка запроса");
  return data;
}

/* ==================== КОНВЕРТАЦИЯ ФАЙЛА В BASE64 ==================== */
function convertFileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });
}

/* ==================== АВТОРИЗАЦИЯ И ПРОФИЛЬ ==================== */
async function checkSession() {
  try {
    const user = await api("/api/me");
    currentUser = user;
    showPortal(user);
    await loadLocations();
    if (user.role === "admin") await loadAdminData();
  } catch {
    showAuth();
  }
}

function showAuth() {
  if (authContainer) authContainer.hidden = false;
  if (portalContainer) portalContainer.hidden = true;
  if (siteNav) siteNav.hidden = true;
}

function showPortal(user) {
  if (authContainer) authContainer.hidden = true;
  if (portalContainer) portalContainer.hidden = false;
  if (siteNav) siteNav.hidden = false;

  const profileInfo = document.getElementById("profileInfo");
  const lastLoginInfo = document.getElementById("lastLoginInfo");
  const editName = document.getElementById("editProfileName");
  const editSurname = document.getElementById("editProfileSurname");

  if (profileInfo) profileInfo.textContent = `${user.name} ${user.surname} (${user.email}) — Роль: ${user.role.toUpperCase()}`;
  if (lastLoginInfo) lastLoginInfo.textContent = `Последний вход: ${user.last_login || "Только что"}`;
  if (editName) editName.value = user.name;
  if (editSurname) editSurname.value = user.surname;

  if (user.role === "admin") {
    if (adminNavItem) adminNavItem.hidden = false;
    if (adminSection) adminSection.hidden = false;
  } else {
    if (adminNavItem) adminNavItem.hidden = true;
    if (adminSection) adminSection.hidden = true;
  }
}

// Регистрация
const registerForm = document.getElementById("registerForm");
if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: document.getElementById("regName").value,
        surname: document.getElementById("regSurname").value,
        email: document.getElementById("regEmail").value,
        password: document.getElementById("regPassword").value,
        confirmPassword: document.getElementById("regConfirmPassword").value,
        role: document.getElementById("regRole").value
      };
      const res = await api("/api/register", { method: "POST", body: JSON.stringify(payload) });
      showNotification(res.message + " Теперь войдите.");
      e.target.reset();
    } catch (err) {
      showNotification(err.message, true);
    }
  });
}

// Вход
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/login", {
        method: "POST",
        body: JSON.stringify({
          email: document.getElementById("loginEmail").value,
          password: document.getElementById("loginPassword").value
        })
      });
      currentUser = res.user;
      showPortal(res.user);
      showNotification(res.message);
      await loadLocations();
      if (res.user.role === "admin") await loadAdminData();
    } catch (err) {
      showNotification(err.message, true);
    }
  });
}

// Выход
const logoutBtn = document.getElementById("logoutButton");
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await api("/api/logout", { method: "POST" });
    currentUser = null;
    showAuth();
    showNotification("Вы вышли из системы");
  });
}

// Редактирование профиля
const updateProfileForm = document.getElementById("updateProfileForm");
if (updateProfileForm) {
  updateProfileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          name: document.getElementById("editProfileName").value,
          surname: document.getElementById("editProfileSurname").value
        })
      });
      currentUser = res.user;
      showPortal(res.user);
      showNotification(res.message);
      await loadLocations();
    } catch (err) {
      showNotification(err.message, true);
    }
  });
}

// Смена пароля
const changePasswordForm = document.getElementById("changePasswordForm");
if (changePasswordForm) {
  changePasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/profile/password", {
        method: "PUT",
        body: JSON.stringify({
          oldPassword: document.getElementById("oldPassword").value,
          newPassword: document.getElementById("newPassword").value
        })
      });
      showNotification(res.message);
      e.target.reset();
    } catch (err) {
      showNotification(err.message, true);
    }
  });
}

/* ==================== ПАНЕЛЬ АДМИНИСТРАТОРА ==================== */
async function loadAdminData() {
  try {
    const data = await api("/api/admin/dashboard");
    const statsElem = document.getElementById("adminStats");
    if (statsElem) {
      statsElem.innerHTML = `
        <div class="stat-badge">👥 Пользователей: ${data.stats.totalUsers}</div>
        <div class="stat-badge">📍 Локаций в базе: ${data.stats.totalLocations}</div>
      `;
    }

    const tbody = document.getElementById("adminUsersTable");
    if (!tbody) return;
    tbody.replaceChildren();

    data.users.forEach(u => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${u.id}</td>
        <td>${u.name} ${u.surname}</td>
        <td>${u.email}</td>
        <td><strong>${u.role.toUpperCase()}</strong></td>
        <td>${u.last_login || "—"}</td>
        <td>
          ${u.id !== currentUser.id ? `
            <button class="btn-secondary" onclick="toggleUserRole(${u.id}, '${u.role}')">Сменить роль</button>
            <button class="btn-danger" onclick="deleteUser(${u.id})">Удалить</button>
          ` : "<em>Вы</em>"}
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error(err);
  }
}

window.toggleUserRole = async (id, currentRole) => {
  const newRole = currentRole === "admin" ? "user" : "admin";
  try {
    await api(`/api/admin/users/${id}/role`, { method: "PUT", body: JSON.stringify({ role: newRole }) });
    showNotification(`Роль изменена на ${newRole.toUpperCase()}`);
    await loadAdminData();
  } catch (err) { showNotification(err.message, true); }
};

window.deleteUser = async (id) => {
  if (!confirm("Удалить пользователя и все его локации?")) return;
  try {
    await api(`/api/admin/users/${id}`, { method: "DELETE" });
    showNotification("Пользователь удален");
    await loadAdminData();
    await loadLocations();
  } catch (err) { showNotification(err.message, true); }
};

/* ==================== CRUD ЛОКАЦИЙ И МОДАЛЬНОЕ ОКНО ==================== */
const openAddModalBtn = document.getElementById("openAddModalBtn");
if (openAddModalBtn) {
  openAddModalBtn.addEventListener("click", () => {
    editingId = null;
    if (modalTitle) modalTitle.textContent = "Добавить новую локацию";
    if (locationForm) locationForm.reset();
    if (locationDialog) locationDialog.showModal();
  });
}

const closeDialogBtn = document.getElementById("closeDialogBtn");
const cancelDialogBtn = document.getElementById("cancelDialogBtn");
if (closeDialogBtn && locationDialog) closeDialogBtn.addEventListener("click", () => locationDialog.close());
if (cancelDialogBtn && locationDialog) cancelDialogBtn.addEventListener("click", () => locationDialog.close());

async function loadLocations() {
  const params = new URLSearchParams({
    search: searchInput ? searchInput.value : "",
    category: filterCategory ? filterCategory.value : "",
    sort: sortSelect ? sortSelect.value : "newest"
  });

  try {
    const locations = await api(`/api/locations?${params.toString()}`);
    renderCards(locations);
    renderSlider(locations);
  } catch (err) {
    console.error(err);
  }
}

if (searchInput) searchInput.addEventListener("input", loadLocations);
if (filterCategory) filterCategory.addEventListener("change", loadLocations);
if (sortSelect) sortSelect.addEventListener("change", loadLocations);

function renderCards(locations) {
  if (!locationsContainer) return;
  locationsContainer.replaceChildren();
  if (locations.length === 0) {
    locationsContainer.innerHTML = "<p>По вашему запросу ничего не найдено.</p>";
    return;
  }

  locations.forEach(loc => {
    const card = document.createElement("article");
    card.className = "card";
    const canEdit = currentUser && (loc.user_id === currentUser.id || currentUser.role === "admin");

    card.innerHTML = `
      <img src="${loc.image_url}" alt="${loc.title}" class="card-img">
      <div class="card-body">
        <div class="card-top-meta">
          <span class="card-badge">${loc.category}</span>
          <span>⭐ ${loc.rating}/5</span>
        </div>
        <h3>${loc.title}</h3>
        <p style="margin-top:8px; flex:1;">${loc.description || "Описание не добавлено"}</p>
        <div class="card-author">Автор: ${loc.author_name ? `${loc.author_name} ${loc.author_surname}` : "Неизвестен"}</div>
        ${canEdit ? `
          <div class="card-buttons">
            <button class="btn-edit">Редактировать</button>
            <button class="btn-delete">Удалить</button>
          </div>
        ` : ""}
      </div>
    `;

    if (canEdit) {
      card.querySelector(".btn-edit").addEventListener("click", () => {
        editingId = loc.id;
        if (modalTitle) modalTitle.textContent = "Редактировать локацию";
        if (titleInput) titleInput.value = loc.title;
        if (categoryInput) categoryInput.value = loc.category;
        if (ratingInput) ratingInput.value = loc.rating;
        if (descriptionInput) descriptionInput.value = loc.description;
        if (imageFileInput) imageFileInput.value = ""; // сброс инпута файла при открытии редактирования
        if (locationDialog) locationDialog.showModal();
      });

      card.querySelector(".btn-delete").addEventListener("click", async () => {
        if (!confirm(`Удалить "${loc.title}"?`)) return;
        try {
          await api(`/api/locations/${loc.id}`, { method: "DELETE" });
          showNotification("Локация удалена");
          await loadLocations();
          if (currentUser && currentUser.role === "admin") await loadAdminData();
        } catch (err) { showNotification(err.message, true); }
      });
    }

    locationsContainer.appendChild(card);
  });
}

// Обработка отправки формы локации с конвертацией файла устройства
if (locationForm) {
  locationForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    let imageUrl = "";
    if (imageFileInput && imageFileInput.files[0]) {
      try {
        imageUrl = await convertFileToBase64(imageFileInput.files[0]);
      } catch (err) {
        showNotification("Ошибка чтения файла изображения", true);
        return;
      }
    }

    const payload = {
      title: titleInput ? titleInput.value : "",
      category: categoryInput ? categoryInput.value : "",
      rating: ratingInput ? Number(ratingInput.value) : 5,
      image_url: imageUrl,
      description: descriptionInput ? descriptionInput.value : ""
    };

    try {
      if (editingId === null) {
        await api("/api/locations", { method: "POST", body: JSON.stringify(payload) });
        showNotification("Локация успешно добавлена!");
      } else {
        await api(`/api/locations/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
        showNotification("Изменения успешно сохранены!");
      }
      if (locationDialog) locationDialog.close();
      await loadLocations();
      if (currentUser && currentUser.role === "admin") await loadAdminData();
    } catch (err) {
      showNotification(err.message, true);
    }
  });
}

/* ==================== СЛАЙДЕР ==================== */
function renderSlider(locations) {
  if (!sliderTrack || !sliderDots) return;
  sliderTrack.replaceChildren();
  sliderDots.replaceChildren();
  const items = locations.slice(0, 5);
  
  if (items.length === 0) {
    sliderTrack.innerHTML = `<div class="slide-item"><p style="padding:40px;">Добавьте первую локацию, чтобы она появилась в слайдере!</p></div>`;
    return;
  }

  items.forEach((loc, idx) => {
    const slide = document.createElement("div");
    slide.className = "slide-item";
    slide.innerHTML = `
      <img src="${loc.image_url}" alt="${loc.title}">
      <div class="slide-overlay">${loc.title} — ⭐ ${loc.rating}/5</div>
    `;
    sliderTrack.appendChild(slide);

    const dot = document.createElement("div");
    dot.className = `dot ${idx === 0 ? "active" : ""}`;
    dot.addEventListener("click", () => { currentSlide = idx; updateSlider(); resetAuto(); });
    sliderDots.appendChild(dot);
  });
  currentSlide = 0;
  updateSlider();
  startAuto();
}

function updateSlider() {
  if (!sliderTrack || !sliderDots) return;
  const count = sliderTrack.children.length;
  if (count === 0) return;
  sliderTrack.style.transform = `translateX(-${currentSlide * 100}%)`;
  Array.from(sliderDots.children).forEach((d, i) => d.classList.toggle("active", i === currentSlide));
}

const nextSlideBtn = document.getElementById("nextSlide");
const prevSlideBtn = document.getElementById("prevSlide");

if (nextSlideBtn) {
  nextSlideBtn.addEventListener("click", () => {
    if (sliderTrack && sliderTrack.children.length > 0) {
      currentSlide = (currentSlide + 1) % sliderTrack.children.length;
      updateSlider(); resetAuto();
    }
  });
}

if (prevSlideBtn) {
  prevSlideBtn.addEventListener("click", () => {
    if (sliderTrack && sliderTrack.children.length > 0) {
      currentSlide = (currentSlide - 1 + sliderTrack.children.length) % sliderTrack.children.length;
      updateSlider(); resetAuto();
    }
  });
}

function startAuto() {
  clearInterval(slideInterval);
  slideInterval = setInterval(() => {
    if (sliderTrack && sliderTrack.children.length > 1) {
      currentSlide = (currentSlide + 1) % sliderTrack.children.length;
      updateSlider();
    }
  }, 4500);
}
function resetAuto() { startAuto(); }

// Инициализация при загрузке страницы
checkSession();