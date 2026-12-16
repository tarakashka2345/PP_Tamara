const form = document.querySelector('#authForm');
const msg = document.querySelector('#formMessage');
const title = document.querySelector('#formTitle');
const tabs = document.querySelector('#authTabs');
const nameLabel = document.querySelector('#nameLabel');
const phoneLabel = document.querySelector('#phoneLabel');
const submitBtn = form.querySelector('button[type=submit]');
const adminBtn = document.querySelector('#adminModeBtn');

let mode = 'login'; // 'login' | 'register' | 'admin'

function updateUI() {
  if (mode === 'admin') {
    title.textContent = 'Вход администратора';
    tabs.style.display = 'none';
    nameLabel.hidden = true;     // скрываем поле логина
    phoneLabel.hidden = true;
    submitBtn.textContent = 'Войти как админ';
    adminBtn.textContent = '← Назад к обычному входу';
  } else {
    tabs.style.display = 'flex';
    title.textContent = mode === 'register' ? 'Регистрация' : 'Вход в аккаунт';
    nameLabel.hidden = false;
    phoneLabel.hidden = mode !== 'register';
    submitBtn.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    adminBtn.textContent = 'Войти как администратор';
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  }
  msg.textContent = '';
}

// Переключение вкладок Войти / Регистрация
document.querySelectorAll('.tab').forEach(b => {
  b.onclick = () => {
    mode = b.dataset.mode;
    updateUI();
  };
});

// Кнопка админа внизу
adminBtn.onclick = () => {
  mode = (mode === 'admin') ? 'login' : 'admin';
  updateUI();
};

form.onsubmit = async e => {
  e.preventDefault();
  msg.textContent = '';
  const fd = new FormData(form);

  let body;
  if (mode === 'admin') {
    // Для админа отправляем только пароль, логин подставляем сами
    body = {
      username: 'admin',
      password: fd.get('password')
    };
  } else {
    body = {
      username: fd.get('username'),
      password: fd.get('password'),
      phone: fd.get('phone')
    };
  }

  try {
    const r = await fetch(mode === 'register' ? '/api/register' : '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    location.href = d.user.role === 'admin' ? '/admin' : '/';
  } catch (e) {
    msg.textContent = e.message;
  }
};

updateUI();