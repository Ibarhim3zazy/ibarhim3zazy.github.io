/* Where Daftari syncs. The key is Supabase's public "anon" key: it only lets people sign up and reach their own rows. */
window.DAFTARI_SYNC = /^(127\.0\.0\.1|localhost):8098$/.test(location.host)
  ? { url: location.origin + '/__mock', key: 'mock-anon-key' }   /* local test server (dev/router.php) */
  : { url: '', key: '' };
