import '../components/para-orb.js';
import { supabase, getSession } from '../services/supabase-client.js';

const alertBox = document.getElementById('auth-alert');
const tabs = document.getElementById('auth-tabs');
const oauthSection = document.getElementById('oauth-section');
const heading = document.getElementById('auth-heading');
const subheading = document.getElementById('auth-subheading');
const orb = document.getElementById('auth-orb');

const forms = {
  login: document.getElementById('login-form'),
  register: document.getElementById('register-form'),
  forgot: document.getElementById('forgot-form'),
  reset: document.getElementById('reset-form')
};

function showAlert(msg, type = 'error') {
  alertBox.textContent = msg;
  alertBox.className = `auth-alert ${type}`;
}

function clearAlert() {
  alertBox.className = 'auth-alert';
  alertBox.textContent = '';
}

function setView(view) {
  clearAlert();
  Object.entries(forms).forEach(([k, el]) => {
    el.style.display = k === view ? 'flex' : 'none';
  });

  const isAuthTab = view === 'login' || view === 'register';
  tabs.style.display = isAuthTab ? 'grid' : 'none';
  oauthSection.style.display = isAuthTab ? 'block' : 'none';

  document.querySelectorAll('.auth-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === view);
  });

  if (view === 'login') {
    heading.textContent = 'Welcome back';
    subheading.textContent = 'Sign in to access your PARA workspace';
  } else if (view === 'register') {
    heading.textContent = 'Create your account';
    subheading.textContent = 'Start your private PARA AI Agent workspace';
  } else if (view === 'forgot') {
    heading.textContent = 'Reset password';
    subheading.textContent = 'We will send a secure recovery link to your email';
  } else if (view === 'reset') {
    heading.textContent = 'Choose new password';
    subheading.textContent = 'Enter a strong password for your account';
  }
}

function validatePassword(pw) {
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(pw)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(pw)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9]/.test(pw)) return 'Password must include at least one number.';
  return null;
}

function redirectAfterLogin() {
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) {
    window.location.replace(next);
  } else {
    window.location.replace('/chat.html');
  }
}

// Check URL mode or existing session
const params = new URLSearchParams(window.location.search);
const mode = params.get('mode');

if (mode === 'reset' || window.location.hash.includes('type=recovery')) {
  setView('reset');
} else {
  const existing = await getSession();
  if (existing?.user) {
    redirectAfterLogin();
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    setView('reset');
  }
});

document.querySelectorAll('.auth-tab').forEach((btn) => {
  btn.addEventListener('click', () => setView(btn.getAttribute('data-view')));
});
document.getElementById('goto-forgot').addEventListener('click', () => setView('forgot'));
document.getElementById('back-to-login-1').addEventListener('click', () => setView('login'));

forms.login.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const submitBtn = document.getElementById('login-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';
  if (orb) orb.setAttribute('state', 'processing');

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    showAlert(error.message);
    if (orb) orb.setAttribute('state', 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In to PARA';
    return;
  }
  redirectAfterLogin();
});

forms.register.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const fullName = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;

  const pwErr = validatePassword(password);
  if (pwErr) {
    showAlert(pwErr);
    return;
  }

  const submitBtn = document.getElementById('reg-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating account...';

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${window.location.origin}/auth-callback.html`
    }
  });

  submitBtn.disabled = false;
  submitBtn.textContent = 'Create PARA Account';

  if (error) {
    showAlert(error.message);
    return;
  }

  if (data.session) {
    redirectAfterLogin();
  } else {
    showAlert('Account created! Please check your email to confirm your address before signing in.', 'success');
  }
});

forms.forgot.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const submitBtn = document.getElementById('forgot-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Sending...';

  const email = document.getElementById('forgot-email').value.trim();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth-callback.html?type=recovery`
  });

  submitBtn.disabled = false;
  submitBtn.textContent = 'Send Reset Link';

  if (error) {
    showAlert(error.message);
    return;
  }
  showAlert('Password reset email sent. Check your inbox for the recovery link.', 'success');
});

forms.reset.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const pw = document.getElementById('reset-password').value;
  const confirm = document.getElementById('reset-password-confirm').value;

  if (pw !== confirm) {
    showAlert('Passwords do not match.');
    return;
  }
  const pwErr = validatePassword(pw);
  if (pwErr) {
    showAlert(pwErr);
    return;
  }

  const submitBtn = document.getElementById('reset-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Updating...';

  const { error } = await supabase.auth.updateUser({ password: pw });
  submitBtn.disabled = false;
  submitBtn.textContent = 'Update Password';

  if (error) {
    showAlert(error.message);
    return;
  }
  showAlert('Password updated! Redirecting to PARA...', 'success');
  setTimeout(redirectAfterLogin, 900);
});

document.getElementById('google-oauth-btn').addEventListener('click', async () => {
  clearAlert();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth-callback.html`
    }
  });
  if (error) {
    showAlert(error.message);
  }
});
