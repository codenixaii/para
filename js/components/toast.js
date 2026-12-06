export function showToast(message, durationMs = 3400) {
  let stack = document.getElementById('para-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'para-toast-stack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, durationMs);
}
