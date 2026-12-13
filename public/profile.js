const $ = s => document.querySelector(s);
let timers = [];
let currentGiftOrderId = null;
let currentPayOrder = null;

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Ошибка сервера');
  return d;
}

function money(v) { return `${Math.round(Number(v))} ₽`; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function statusName(s) { return ({ new: 'Ожидает', accepted: 'Принят', cooking: 'Готовится', ready: 'Готов', completed: 'Завершен', cancelled: 'Отменен' })[s] || s; }

async function loadProfile() {
  try {
    const me = await api('/api/me');
    if (!me.user) { location.href = '/auth'; return; }
    $('#userName').textContent = me.user.username;

    const orders = await api('/api/orders');
    timers.forEach(t => clearInterval(t));
    timers = [];

    if (!orders.length) {
      $('#ordersList').innerHTML = '<p style="color:#777;">У вас пока нет заказов.</p>';
    } else {
      $('#ordersList').innerHTML = orders.map(o => {
        const itemsStr = o.items.map(x => `${esc(x.title)} x${x.quantity}`).join(', ');
        
        let timerHtml = '';
        let giftHtml = '';
        let payHtml = '';

        if (o.ready_at && ['accepted', 'cooking'].includes(o.status)) {
          timerHtml = `<div class="timer-box">Ваш заказ готовится. Осталось: <span class="timer-countdown" id="timer-${o.id}">...</span></div>`;
        }

        if (o.is_late && !o.is_delivered) {
          giftHtml = `<div class="gift-box">
            <p style="margin:0 0 10px;">Курьер доставил заказ?</p>
            <div style="display:flex; gap:10px;">
              <button class="pill" style="background:#2e7d32; padding:10px 20px;" onclick="confirmDelivery(${o.id}, true)">Да</button>
              <button class="pill" style="background:#c62828; padding:10px 20px;" onclick="openGiftModal(${o.id})">Нет</button>
            </div>
          </div>`;
        }

        if (o.gift_choice) {
          giftHtml = `<div class="gift-box">🎁 Ваш подарок: <b>${esc(o.gift_choice)}</b>. Курьер привезет его!</div>`;
        }

        if (!o.is_paid) {
          payHtml = `<div style="margin-top:15px;"><button class="pill" style="background:#2e7d32;" onclick="openPayModal(${o.id}, ${o.total}, '${o.payment_method}')">Оплатить заказ</button></div>`;
        } else {
          payHtml = `<div style="margin-top:15px; color:#2e7d32; font-weight:700;">✅ Заказ оплачен (чек в разделе «Мои чеки»)</div>`;
        }

        return `
          <div class="order-card">
            <div class="order-header">
              <span>Заказ #${o.id}</span>
              <span class="order-status">${statusName(o.status)}</span>
            </div>
            <div class="order-items-list">${itemsStr}</div>
            <div><b>Сумма: ${money(o.total)}</b></div>
            <div style="font-size:12px; color:#777; margin-top:5px;">
              ${o.delivery_type === 'pickup' ? 'Самовывоз' : 'Доставка'} · Оплата: ${o.payment_method === 'card' ? '💳 Картой' : '💵 Наличными'} · ${new Date(o.created_at).toLocaleString('ru-RU')}
            </div>
            ${timerHtml}
            ${giftHtml}
            ${payHtml}
          </div>
        `;
      }).join('');
    }

    // Загрузка чеков
    const receipts = await api('/api/receipts');
    if (!receipts.length) {
      $('#receiptsList').innerHTML = '<p style="color:#777;">У вас пока нет чеков.</p>';
    } else {
      $('#receiptsList').innerHTML = receipts.map(r => `
        <div class="order-card" style="border-color:#2e7d32;">
          <div class="order-header">
            <span>Чек #${r.id} (Заказ #${r.order_id})</span>
            <span style="color:#2e7d32;">✅ Оплачен</span>
          </div>
          <div>Сумма: <b>${money(r.total)}</b></div>
          <div>Способ оплаты: ${r.payment_method === 'card' ? '💳 Картой' : '💵 Наличными'}</div>
          <div style="font-size:12px; color:#777; margin-top:5px;">${new Date(r.created_at).toLocaleString('ru-RU')}</div>
        </div>
      `).join('');
    }

    orders.forEach(o => {
      if (o.ready_at && ['accepted', 'cooking'].includes(o.status)) {
        const el = $(`#timer-${o.id}`);
        const endTime = new Date(o.ready_at).getTime();
        let timerId; 
        const updateTimer = () => {
          const now = Date.now();
          const left = endTime - now;
          if (left <= 0) {
            if(el) {
                el.textContent = 'Время вышло!';
                el.style.color = 'red';
            }
            clearInterval(timerId);
            setTimeout(loadProfile, 1000);
          } else {
            const m = Math.floor(left / 60000);
            const s = Math.floor((left % 60000) / 1000);
            if(el) el.textContent = `${m} мин ${s} сек`;
          }
        };
        updateTimer();
        timerId = setInterval(updateTimer, 1000);
        timers.push(timerId);
      }
    });
  } catch (e) {
    console.error(e);
    $('#ordersList').innerHTML = `<p style="color:red;">Ошибка: ${e.message}</p>`;
  }
}

window.openPayModal = (id, total, method) => {
  currentPayOrder = id;
  $('#payTotal').innerHTML = `Итого: <b>${money(total)}</b>`;
  $('#payMethod').innerHTML = `Способ оплаты: <b>${method === 'card' ? 'Картой' : 'Наличными'}</b>`;
  $('#payModal').style.display = 'flex';
};

$('#closePayModal').onclick = () => { $('#payModal').style.display = 'none'; };

$('#confirmPayBtn').onclick = async () => {
  try {
    await api(`/api/orders/${currentPayOrder}/pay`, { method: 'POST' });
    alert('Оплата прошла успешно! Чек сохранен в профиле.');
    $('#payModal').style.display = 'none';
    loadProfile();
  } catch (e) { alert('Ошибка оплаты: ' + e.message); }
};

window.confirmDelivery = async (id, isDelivered) => {
  try {
    await api(`/api/orders/${id}/delivery`, { method: 'PATCH', body: JSON.stringify({ isDelivered }) });
    alert('Спасибо! Информация отправлена.');
    loadProfile();
  } catch (e) { alert('Ошибка: ' + e.message); }
};

window.openGiftModal = (orderId) => {
  currentGiftOrderId = orderId;
  $('#giftModal').style.display = 'flex';
};

$('#closeGiftModal').onclick = () => { $('#giftModal').style.display = 'none'; };

document.querySelectorAll('.gift-btn').forEach(btn => {
  btn.onclick = async () => {
    const gift = btn.dataset.gift;
    try {
      await api(`/api/orders/${currentGiftOrderId}/delivery`, { method: 'PATCH', body: JSON.stringify({ isDelivered: false, gift }) });
      $('#giftModal').style.display = 'none';
      alert(`Отлично! Вы выбрали: ${gift}.`);
      loadProfile();
    } catch (e) { alert('Ошибка: ' + e.message); }
  };
});

$('#logoutBtn').onclick = async () => {
  await api('/api/logout', { method: 'POST' });
  location.href = '/';
};

$('#reviewForm').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/reviews', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd.entries())) });
    $('#reviewMsg').textContent = 'Отзыв отправлен на модерацию!';
    e.target.reset();
  } catch (err) {
    $('#reviewMsg').textContent = err.message;
  }
};

loadProfile();
setInterval(loadProfile, 10000);