const $ = s => document.querySelector(s);

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Ошибка');
  return d;
}

let userPhone = '';

async function init() {
  try {
    const me = await api('/api/me');
    if (!me.user) { location.href = '/auth'; return; }

    userPhone = me.user.phone || '';

    const cart = await api('/api/cart');
    if (!cart.length) {
      $('#cartSummary').innerHTML = 'Корзина пуста. Добавьте товары в меню!';
      $('#checkoutForm button').disabled = true;
      return;
    }
    const total = cart.reduce((s, x) => s + x.price * x.quantity, 0);
    $('#cartSummary').innerHTML = `Товаров: ${cart.length} | Итого: ${Math.round(total)} ₽`;
  } catch (e) {
    location.href = '/auth';
  }
}

$('#checkoutForm').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const body = Object.fromEntries(fd.entries());

  if (!body.phone) body.phone = userPhone || '+7 000 000-00-00';

  try {
    await api('/api/orders', { method: 'POST', body: JSON.stringify(body) });
    alert('Заказ успешно оформлен! Спасибо за заказ.');
    location.href = '/';
  } catch (err) {
    $('#checkoutMsg').textContent = err.message;
  }
};

init();