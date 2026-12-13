const form = document.querySelector('#authForm');
const msg = document.querySelector('#formMessage');
let mode = 'login';

function setMode(m) {
  mode = m;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  document.querySelector('#formTitle').textContent = m === 'register' ? 'Регистрация' : m === 'admin' ? 'Вход администратора' : 'Вход в аккаунт';
  
  // Скрываем поля для админа
  const isAdmin = m === 'admin';
  document.querySelector('#phoneLabel').hidden = m !== 'register';
  document.querySelector('#nameLabel').hidden = isAdmin; 
  
  form.elements.username.required = !isAdmin;
  
  form.querySelector('button[type=submit]').textContent = m === 'register' ? 'Зарегистрироваться' : m === 'admin' ? 'Войти как админ' : 'Войти';
  msg.textContent = '';
}

document.querySelectorAll('.tab').forEach(b => b.onclick = () => setMode(b.dataset.mode));

form.onsubmit = async e => {
  e.preventDefault();
  msg.textContent = '';
  const fd = new FormData(form);
  
  // Если режим админа, отправляем только пароль
  const body = mode === 'admin' 
    ? { username: 'admin', password: fd.get('password') } 
    : { username: fd.get('username'), password: fd.get('password'), phone: fd.get('phone') };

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