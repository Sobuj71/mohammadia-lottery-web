// SR accounts cannot type sales or cash: the entry inputs are locked unless an admin is logged in
// (the server refuses an SR's entry anyway).
(function() {
  function isAdminNow() {
    if (typeof isAdminUser === 'function' && currentUser) return isAdminUser();
    var u = String(localStorage.getItem('md_session_user') || '').trim().toUpperCase();
    return u === 'ADMIN' || u === 'MAMUN' || u === 'CHANDAN';
  }
  function lockSrSalesInput() {
    var allowed = isAdminNow();
    ['inpQty', 'inpSaleAmt', 'inpCashPaid', 'inpDiscount', 'inpNote'].forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.disabled = !allowed;
      el.readOnly = !allowed;
      el.style.backgroundColor = allowed ? '' : '#f1f5f9';
      el.style.cursor = allowed ? '' : 'not-allowed';
      el.style.opacity = allowed ? '1' : '0.75';
    });
    var form = document.getElementById('saleForm');
    if (form) {
      form.querySelectorAll('button[type="submit"]').forEach(function(btn) {
        btn.disabled = !allowed;
        btn.style.opacity = allowed ? '1' : '0.45';
        btn.style.cursor = allowed ? '' : 'not-allowed';
      });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { lockSrSalesInput(); setInterval(lockSrSalesInput, 400); });
  } else {
    lockSrSalesInput();
    setInterval(lockSrSalesInput, 400);
  }
  document.addEventListener('submit', function(ev) {
    if (ev.target && ev.target.id === 'saleForm' && !isAdminNow()) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      alert('শুধুমাত্র Admin ডেইলি সেল ও ক্যাশ ইনপুট দিতে পারবেন; SR আইডিতে ইনপুট লক করা আছে।');
    }
  }, true);
})();
