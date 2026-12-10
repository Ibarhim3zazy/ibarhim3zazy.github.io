/* Where the app syncs. The key is Supabase's public "publishable" key: it only lets people sign up and reach their own rows. */
window.DAFTARI_SYNC = /^(127\.0\.0\.1|localhost):8098$/.test(location.host)
  ? { url: location.origin + '/__mock', key: 'mock-anon-key', codes: true }   /* local test server (dev/router.php) */
  : { url: 'https://cwdxrxzewarhzkildejt.supabase.co', key: 'sb_publishable_x8me3nAr58lASilrRMEh0Q_B-fMN9Mu', codes: false };
