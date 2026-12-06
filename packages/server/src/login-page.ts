/**
 * The sign-in page. It stands apart from the app, which only a signed-in browser may load, so it carries
 * its own few words in the app's five languages and its own small script: it posts the username and
 * password to /api/login and, once signed in, goes on to the page asked for.
 */
const TEXT = {
  en: {
    title: 'Sign in',
    username: 'Username',
    password: 'Password',
    signIn: 'Sign in',
    wrong: 'Wrong username or password.',
    throttled: 'Too many attempts. Try again in {minutes} min.',
    unreachable: 'The server could not be reached. Check the connection and try again.',
    notice: 'Accounts are made by the site’s owner.',
  },
  fr: {
    title: 'Connexion',
    username: 'Nom d’utilisateur',
    password: 'Mot de passe',
    signIn: 'Se connecter',
    wrong: 'Nom d’utilisateur ou mot de passe incorrect.',
    throttled: 'Trop de tentatives. Réessayez dans {minutes} min.',
    unreachable: 'Le serveur est injoignable. Vérifiez la connexion et réessayez.',
    notice: 'Les comptes sont créés par le propriétaire du site.',
  },
  de: {
    title: 'Anmelden',
    username: 'Benutzername',
    password: 'Passwort',
    signIn: 'Anmelden',
    wrong: 'Benutzername oder Passwort falsch.',
    throttled: 'Zu viele Versuche. Erneut versuchen in {minutes} min.',
    unreachable: 'Der Server ist nicht erreichbar. Verbindung prüfen und erneut versuchen.',
    notice: 'Konten werden vom Betreiber der Seite angelegt.',
  },
  es: {
    title: 'Iniciar sesión',
    username: 'Usuario',
    password: 'Contraseña',
    signIn: 'Iniciar sesión',
    wrong: 'Usuario o contraseña incorrectos.',
    throttled: 'Demasiados intentos. Inténtelo de nuevo en {minutes} min.',
    unreachable: 'No se puede acceder al servidor. Compruebe la conexión e inténtelo de nuevo.',
    notice: 'Las cuentas las crea el propietario del sitio.',
  },
  it: {
    title: 'Accedi',
    username: 'Nome utente',
    password: 'Password',
    signIn: 'Accedi',
    wrong: 'Nome utente o password errati.',
    throttled: 'Troppi tentativi. Riprova tra {minutes} min.',
    unreachable: 'Il server non è raggiungibile. Controlla la connessione e riprova.',
    notice: 'Gli account sono creati dal proprietario del sito.',
  },
};

export function loginPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#2a78d6">
<meta name="robots" content="noindex">
<title>Gordon's Legacy</title>
<link rel="icon" href="./icon.svg" type="image/svg+xml">
<link rel="manifest" href="./manifest.webmanifest">
<style>
  :root { font-family: system-ui, -apple-system, sans-serif; color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; }
  main { width: min(22rem, calc(100vw - 2rem)); }
  h1 { font-size: 1.4rem; display: flex; align-items: center; gap: 0.6rem; margin: 0 0 0.2rem; }
  h1 img { width: 2rem; height: 2rem; }
  h2 { font-size: 1rem; font-weight: 500; opacity: 0.75; margin: 0 0 1.2rem; }
  label { display: block; margin: 0 0 0.9rem; font-size: 0.9rem; }
  input { display: block; width: 100%; box-sizing: border-box; margin-top: 0.3rem; padding: 0.7rem; font-size: 1rem;
    border: 1px solid color-mix(in srgb, CanvasText 30%, transparent); border-radius: 6px; background: Field; color: FieldText; }
  button { width: 100%; padding: 0.8rem; font-size: 1rem; font-weight: 600; border: 0; border-radius: 6px; background: #2a78d6; color: white; cursor: pointer; }
  button:disabled { opacity: 0.6; }
  .error { color: #d63a2a; min-height: 1.4em; margin: 0.2rem 0 0.8rem; font-size: 0.9rem; }
  .notice { opacity: 0.65; font-size: 0.8rem; margin-top: 1.2rem; }
</style>
</head>
<body>
<main>
  <h1><img src="./icon.svg" alt=""> Gordon's Legacy</h1>
  <h2 data-text="title"></h2>
  <form>
    <label><span data-text="username"></span><input name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
    <label><span data-text="password"></span><input name="password" type="password" autocomplete="current-password" required></label>
    <p class="error" role="alert"></p>
    <button type="submit" data-text="signIn"></button>
  </form>
  <p class="notice" data-text="notice"></p>
</main>
<script>
  const TEXT = ${JSON.stringify(TEXT)};
  const language = (navigator.languages || [navigator.language]).map((tag) => String(tag).slice(0, 2)).find((code) => code in TEXT) || 'en';
  const text = TEXT[language];
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = text[element.dataset.text];
  document.title = text.title + ' · Gordon\\'s Legacy';
  // Only a path of this site: never somewhere else after signing in.
  const asked = new URLSearchParams(location.search).get('next') || '/';
  const next = asked.startsWith('/') && !asked.startsWith('//') ? asked : '/';
  const form = document.querySelector('form');
  const error = document.querySelector('.error');
  const button = document.querySelector('button');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    button.disabled = true;
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.username.value, password: form.password.value }),
      });
      if (response.ok) { location.replace(next); return; }
      const answer = await response.json().catch(() => ({}));
      error.textContent = response.status === 429
        ? text.throttled.replace('{minutes}', String(Math.max(1, Math.ceil((answer.retryAfterSeconds || 60) / 60))))
        : text.wrong;
    } catch {
      error.textContent = text.unreachable;
    }
    button.disabled = false;
  });
</script>
</body>
</html>
`;
}
