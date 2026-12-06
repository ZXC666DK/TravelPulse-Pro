const express = require("express");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = 3000;

const db = new Database("travel_portal.db");

// Инициализация таблиц с учетом всех доработок
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    surname TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    last_login TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT DEFAULT '',
    rating INTEGER DEFAULT 5,
    image_url TEXT DEFAULT '',
    user_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )
`);

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use(session({
  name: "travel.sid",
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: 60 * 60 * 1000 // 1 час
  }
}));

// Middleware авторизации
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Необходимо войти в систему" });
  }
  next();
}

// Middleware администратора
function requireAdmin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Необходимо войти в систему" });
  }
  const user = db.prepare("SELECT role FROM users WHERE id = ?").get(req.session.userId);
  if (!user || user.role !== "admin") {
    return res.status(403).json({ error: "Доступ запрещен: требуются права администратора" });
  }
  next();
}

/* ==================== АУТЕНТИФИКАЦИЯ И ПРОФИЛЬ ==================== */

// Регистрация
app.post("/api/register", (req, res) => {
  const { name, surname, email, password, confirmPassword, role = "user" } = req.body;

  if (!name || !surname || !email || !password || !confirmPassword) {
    return res.status(400).json({ error: "Заполните все обязательные поля" });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: "Пароли не совпадают" });
  }

  const passwordRegex = /^(?=.*[A-Za-zА-Яа-я])(?=.*\d)[A-Za-zА-Яа-я\d@$!\%*?&]{8,}$/;
  if (!passwordRegex.test(password)) {
    return res.status(400).json({ error: "Пароль: мин. 8 символов, хотя бы 1 буква и 1 цифра" });
  }

  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = bcrypt.hashSync(password, 12);
  const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get().count;
  const assignedRole = userCount === 0 ? "admin" : (role === "admin" ? "admin" : "user");

  try {
    const stmt = db.prepare(`
      INSERT INTO users (name, surname, email, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(name.trim(), surname.trim(), cleanEmail, passwordHash, assignedRole);
    res.status(201).json({ message: "Регистрация прошла успешно!", userId: result.lastInsertRowid });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "Этот email уже зарегистрирован" });
    }
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

// Вход в систему
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Введите email и пароль" });

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Неверный email или пароль" });
  }

  // Обновляем время последнего входа
  const now = new Date().toLocaleString("ru-RU");
  db.prepare("UPDATE users SET last_login = ? WHERE id = ?").run(now, user.id);

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Ошибка сессии" });
    req.session.userId = user.id;
    req.session.save((saveErr) => {
      if (saveErr) return res.status(500).json({ error: "Ошибка сохранения сессии" });
      res.json({
        message: "Добро пожаловать!",
        user: { id: user.id, name: user.name, surname: user.surname, email: user.email, role: user.role, last_login: now }
      });
    });
  });
});

// Текущий профиль
app.get("/api/me", requireAuth, (req, res) => {
  const user = db.prepare("SELECT id, name, surname, email, role, last_login, created_at FROM users WHERE id = ?").get(req.session.userId);
  if (!user) return res.status(401).json({ error: "Пользователь не найден" });
  res.json(user);
});

// Редактирование профиля (Имя, Фамилия)
app.put("/api/profile", requireAuth, (req, res) => {
  const { name, surname } = req.body;
  if (!name || !surname || name.trim().length < 2 || surname.trim().length < 2) {
    return res.status(400).json({ error: "Имя и фамилия должны быть не короче 2 символов" });
  }
  db.prepare("UPDATE users SET name = ?, surname = ? WHERE id = ?").run(name.trim(), surname.trim(), req.session.userId);
  const updated = db.prepare("SELECT id, name, surname, email, role, last_login FROM users WHERE id = ?").get(req.session.userId);
  res.json({ message: "Профиль успешно обновлен!", user: updated });
});

// Смена пароля
app.put("/api/profile/password", requireAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: "Заполните старый и новый пароли" });
  }

  const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.session.userId);
  if (!bcrypt.compareSync(oldPassword, user.password_hash)) {
    return res.status(400).json({ error: "Старый пароль введен неверно" });
  }

  const passwordRegex = /^(?=.*[A-Za-zА-Яа-я])(?=.*\d)[A-Za-zА-Яа-я\d@$!\%*?&]{8,}$/;
  if (!passwordRegex.test(newPassword)) {
    return res.status(400).json({ error: "Новый пароль: мин. 8 символов, хотя бы 1 буква и 1 цифра" });
  }

  const newHash = bcrypt.hashSync(newPassword, 12);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(newHash, req.session.userId);
  res.json({ message: "Пароль успешно изменен!" });
});

// Выход
app.post("/api/logout", requireAuth, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("travel.sid");
    res.json({ message: "Вы вышли из системы" });
  });
});

/* ==================== ПАНЕЛЬ АДМИНИСТРАТОРА ==================== */

// Получение статистики и списка всех пользователей
app.get("/api/admin/dashboard", requireAdmin, (req, res) => {
  const users = db.prepare("SELECT id, name, surname, email, role, last_login, created_at FROM users ORDER BY id ASC").all();
  const totalLocations = db.prepare("SELECT COUNT(*) as count FROM locations").get().count;
  res.json({
    stats: {
      totalUsers: users.length,
      totalLocations
    },
    users
  });
});

// Изменение роли пользователя
app.put("/api/admin/users/:id/role", requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  const { role } = req.body;
  if (!["user", "admin"].includes(role)) {
    return res.status(400).json({ error: "Некорректная роль" });
  }
  if (targetId === req.session.userId) {
    return res.status(400).json({ error: "Нельзя изменить роль самому себе" });
  }
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, targetId);
  res.json({ message: "Роль пользователя обновлена" });
});

// Удаление пользователя
app.delete("/api/admin/users/:id", requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.session.userId) {
    return res.status(400).json({ error: "Нельзя удалить собственный аккаунт" });
  }
  db.prepare("DELETE FROM users WHERE id = ?").run(targetId);
  res.json({ message: "Пользователь удален" });
});

/* ==================== CRUD ЛОКАЦИЙ (С ПОИСКОМ И ФИЛЬТРАЦИЕЙ) ==================== */

app.get("/api/locations", requireAuth, (req, res) => {
  const { search = "", category = "", sort = "newest" } = req.query;

  let query = `
    SELECT locations.*, users.name as author_name, users.surname as author_surname 
    FROM locations 
    LEFT JOIN users ON locations.user_id = users.id 
    WHERE 1=1
  `;
  const params = [];

  if (search.trim()) {
    query += " AND (locations.title LIKE ? OR locations.description LIKE ?)";
    params.push(`%${search.trim()}%`, `%${search.trim()}%`);
  }
  if (category.trim()) {
    query += " AND locations.category = ?";
    params.push(category.trim());
  }

  if (sort === "rating") {
    query += " ORDER BY locations.rating DESC, locations.id DESC";
  } else {
    query += " ORDER BY locations.id DESC";
  }

  const locations = db.prepare(query).all(...params);
  res.json(locations);
});

app.post("/api/locations", requireAuth, (req, res) => {
  const { title, category, description = "", rating = 5, image_url = "" } = req.body;
  if (!title || !category) return res.status(400).json({ error: "Название и категория обязательны" });

  const defaultImages = {
    "Горы": "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80",
    "Пляж": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80",
    "Город": "https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=800&q=80",
    "История": "https://images.unsplash.com/photo-1552832230-c0197dd311b5?auto=format&fit=crop&w=800&q=80"
  };

  const finalImage = image_url.trim() || defaultImages[category] || "https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=800&q=80";

  const result = db.prepare(`
    INSERT INTO locations (title, category, description, rating, image_url, user_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(title.trim(), category.trim(), description.trim(), Number(rating), finalImage, req.session.userId);

  const newLoc = db.prepare("SELECT * FROM locations WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json(newLoc);
});

app.put("/api/locations/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { title, category, description = "", rating = 5, image_url = "" } = req.body;
  if (!title || !category) return res.status(400).json({ error: "Название и категория обязательны" });

  const loc = db.prepare("SELECT * FROM locations WHERE id = ?").get(id);
  if (!loc) return res.status(404).json({ error: "Локация не найдена" });

  const currentUser = db.prepare("SELECT role FROM users WHERE id = ?").get(req.session.userId);
  if (loc.user_id !== req.session.userId && currentUser.role !== "admin") {
    return res.status(403).json({ error: "Редактировать может только автор или администратор" });
  }

  db.prepare(`
    UPDATE locations SET title = ?, category = ?, description = ?, rating = ?, image_url = ? WHERE id = ?
  `).run(title.trim(), category.trim(), description.trim(), Number(rating), image_url.trim() || loc.image_url, id);

  res.json({ message: "Локация обновлена" });
});

app.delete("/api/locations/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const loc = db.prepare("SELECT * FROM locations WHERE id = ?").get(id);
  if (!loc) return res.status(404).json({ error: "Локация не найдена" });

  const currentUser = db.prepare("SELECT role FROM users WHERE id = ?").get(req.session.userId);
  if (loc.user_id !== req.session.userId && currentUser.role !== "admin") {
    return res.status(403).json({ error: "Удалить может только автор или администратор" });
  }

  db.prepare("DELETE FROM locations WHERE id = ?").run(id);
  res.json({ message: "Локация удалена" });
});

app.listen(PORT, () => {
  console.log(`TravelPulse PRO запущен: http://localhost:${PORT}`);
});