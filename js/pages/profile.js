import { mountAppShell } from '../components/app-shell.js';
import { supabase, signOut } from '../services/supabase-client.js';
import { showToast } from '../components/toast.js';

const shell = await mountAppShell({
  activeNav: 'profile',
  pageTitle: 'User Profile'
});

const user = shell.user;
document.getElementById('profile-email-display').textContent = user.email || '';

const { data: profile } = await supabase.from('para_profiles').select('*').eq('id', user.id).maybeSingle();
const fullName = profile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
document.getElementById('profile-name-display').textContent = fullName;
document.getElementById('prof-name').value = fullName;
document.getElementById('prof-tz').value = profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

document.getElementById('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nextName = document.getElementById('prof-name').value.trim();
  const nextTz = document.getElementById('prof-tz').value.trim() || 'UTC';
  await supabase.auth.updateUser({ data: { full_name: nextName } });
  await supabase.from('para_profiles').upsert({
    id: user.id,
    email: user.email,
    full_name: nextName,
    timezone: nextTz
  });
  document.getElementById('profile-name-display').textContent = nextName;
  showToast('Profile updated');
});

document.getElementById('password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = document.getElementById('new-pw').value;
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) {
    showToast(error.message);
    return;
  }
  e.target.reset();
  showToast('Password updated successfully');
});

document.getElementById('logout-btn').addEventListener('click', signOut);
