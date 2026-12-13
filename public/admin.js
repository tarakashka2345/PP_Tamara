const $ = s => document.querySelector(s);
async function api(u, o = {}) {
  const r = await fetch(u, { headers: { 'Content-Type': 'application/json' }, ...o });
  const d = await r.json();
  if (!r.ok) throw Error(d.error);
  return d;
}

async function load() {
  const me = await api('/api/me');
  if (!me.user || me.user.role !== 'admin') { location.href = '/auth'; return; }
  const st = await api('/api/admin/stats');
  $('#stats').innerHTML = `<div class="pill">Новые: ${st.newOrders}</div><div class="pill">Юзеры: ${st.users}</div><div class="pill">Отзывы: ${st.pendingReviews}</div>`;
  showTab('orders');
}

function showTab(t) {
  ['orders', 'reviews', 'users', 'receipts'].forEach(x => $('#admin' + x[0].toUpperCase() + x.slice(1)).hidden = x !== t);
  if (t === 'orders') orders();
  if (t === 'reviews') reviews();
  if (t === 'users') users();
  if (t === 'receipts') receipts();
}

document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));

async function orders() {
  const rows = await api('/api/admin/orders');
  $('#adminOrders').innerHTML = rows.map(o => `
    <div style="border:1px solid #ccc; padding:10px; margin-bottom:10px; border-radius:8px;">
      <b>Заказ #${o.id}</b> (${o.username}) — статус: <span style="color:#991d20; font-weight:bold;">${o.status}</span><br>
      <b style="color: #991d20;">Оплата: ${o.payment_method === 'card' ? '💳 Картой' : '💵 Наличными'} ${o.is_paid ? '✅ (оплачен)' : '❌ (не оплачен)'}</b><br>
      ${o.items.map(x => x.title + ' x' + x.quantity).join(', ')}<br>
      
      ${o.gift_choice ? `<b style="color: #2e7d32;">🎁 Подарок: ${o.gift_choice}</b><br>` : ''}
      ${o.is_delivered ? `<b style="color: #2e7d32;">✅ Доставлен</b><br>` : ''}
      
      <div style="margin-top: 10px;">
        <select id="st${o.id}">
          <option value="accepted" ${o.status === 'accepted' ? 'selected' : ''}>Принять</option>
          <option value="cooking" ${o.status === 'cooking' ? 'selected' : ''}>Готовится</option>
          <option value="ready" ${o.status === 'ready' ? 'selected' : ''}>Готов</option>
          <option value="completed" ${o.status === 'completed' ? 'selected' : ''}>Завершен</option>
          <option value="cancelled" ${o.status === 'cancelled' ? 'selected' : ''}>Отменить</option>
        </select>
        <input type="number" id="min${o.id}" value="30" style="width:50px;"> мин
        <button onclick="saveOrder(${o.id})">Сохранить</button>
        <button onclick="deleteOrder(${o.id})" style="background: #d32f2f; margin-left: 10px;">Удалить</button>
      </div>
    </div>
  `).join('');
}

window.saveOrder = async (id) => {
  try {
    await api(`/api/admin/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status: $(`#st${id}`).value, readyMinutes: $(`#min${id}`).value }) });
    alert('Статус заказа обновлен!');
    orders();
  } catch (e) { alert(e.message); }
};

window.deleteOrder = async (id) => {
  if (!confirm('Вы уверены, что хотите навсегда удалить этот заказ?')) return;
  try {
    await api(`/api/admin/orders/${id}`, { method: 'DELETE' });
    alert('Заказ удален!');
    orders();
  } catch (e) { alert('Ошибка: ' + e.message); }
};

async function reviews() {
  const rows = await api('/api/admin/reviews');
  $('#adminReviews').innerHTML = rows.map(r => `
    <div style="border:1px solid #ccc; padding:15px; margin-bottom:15px; border-radius:8px; background:#fff;">
      <b>${r.username}</b> (${r.status}) — ${'★'.repeat(r.rating)}<br>
      <p style="margin:10px 0; color:#444; font-style:italic;">"${r.body}"</p>
      <button onclick="pub(${r.id},'published')" style="background:#2e7d32;">Опубликовать</button>
      <button onclick="delReview(${r.id})" style="background:#c62828;">Удалить</button>
    </div>
  `).join('');
}

window.pub = async (id, st) => { await api(`/api/admin/reviews/${id}`, { method: 'PATCH', body: JSON.stringify({ status: st }) }); reviews(); }

window.delReview = async (id) => {
  if (!confirm('Удалить этот отзыв навсегда?')) return;
  try {
    await api(`/api/admin/reviews/${id}`, { method: 'DELETE' });
    reviews();
  } catch (e) { alert(e.message); }
};

async function users() {
  const rows = await api('/api/admin/users');
  $('#adminUsers').innerHTML = rows.map(u => `<div style="padding:10px; border-bottom:1px solid #eee;">${u.username} ${u.is_banned ? '(Бан)' : ''} <button onclick="ban(${u.id}, ${!u.is_banned})">${u.is_banned ? 'Разбанить' : 'Забанить'}</button></div>`).join('');
}

window.ban = async (id, b) => { await api(`/api/admin/users/${id}/ban`, { method: 'PATCH', body: JSON.stringify({ banned: b }) }); users(); }

async function receipts() {
  const rows = await api('/api/admin/receipts');
  $('#adminReceipts').innerHTML = rows.map(r => `
    <div style="border:1px solid #ccc; padding:15px; margin-bottom:15px; border-radius:8px; background:#fff;">
      <b>Чек #${r.id}</b> (Заказ #${r.order_id})<br>
      Пользователь: <b>${r.username}</b><br>
      Сумма: <b>${Math.round(r.total)} ₽</b> · Способ оплаты: ${r.payment_method === 'card' ? '💳 Картой' : '💵 Наличными'}<br>
      Дата: ${new Date(r.created_at).toLocaleString('ru-RU')}
      <div style="margin-top:10px;">
        <button onclick="delReceipt(${r.id})" style="background:#c62828;">Удалить чек</button>
      </div>
    </div>
  `).join('');
}

window.delReceipt = async (id) => {
  if (!confirm('Удалить этот чек навсегда?')) return;
  try {
    await api(`/api/admin/receipts/${id}`, { method: 'DELETE' });
    receipts();
  } catch (e) { alert(e.message); }
};

load();