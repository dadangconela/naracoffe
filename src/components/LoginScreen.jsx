import { useState } from 'react';
import { IconAlert } from './Icons';

export default function LoginScreen({ users, shopName = 'Nara Coffe', onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      setError('Masukkan username dan password Anda.');
      return;
    }

    const matched = users.find(
      (u) =>
        (u.username || '').trim().toLowerCase() === cleanUsername &&
        String(u.password || '') === password
    );

    if (!matched) {
      setError('Username atau password salah. Periksa kembali data login Anda.');
      return;
    }

    onLoginSuccess(matched.id);
  };

  return (
    <div className="app-shell mx-auto w-full max-w-md sm:my-4 sm:min-h-[calc(100dvh-2rem)] sm:rounded-[28px] sm:border sm:border-[var(--border-subtle)] sm:shadow-xl flex flex-col justify-between overflow-hidden">
      <div className="hero-header-green rounded-b-[32px] px-6 pt-14 pb-18 text-center text-white space-y-3">
        <img
          src="/logo.png"
          alt={`Logo ${shopName}`}
          width="76"
          height="76"
          fetchPriority="high"
          className="mx-auto h-19 w-19 rounded-full border-2 border-white bg-white object-contain p-1 shadow-md"
        />
        <div>
          <h1 className="font-display text-2xl font-bold">{shopName}</h1>
          <p className="text-xs text-[#D7F5DF] mt-1">
            Sistem Absensi Karyawan & Owner
          </p>
        </div>
      </div>

      <main className="flex-1 px-5 -mt-10 pb-8">
        <form
          onSubmit={handleSubmit}
          className="card-elevated rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
          noValidate
        >
          <div>
            <h2 className="text-base font-bold text-[var(--ink-primary)]">
              Masuk ke Akun
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Akun akan tetap tersimpan di perangkat ini setelah masuk.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError('');
              }}
              placeholder="Masukkan username"
              className="w-full min-h-12 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Password
            </label>
            <div className="flex min-h-12 items-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] pl-3.5 pr-1.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand-green)]">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder="Masukkan password"
                className="w-full min-w-0 bg-transparent py-2 text-sm text-[var(--ink-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="press-feedback min-h-9 rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)] hover:text-[var(--ink-primary)]"
              >
                {showPassword ? 'Sembunyi' : 'Lihat'}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]"
            >
              <IconAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="press-feedback w-full min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
          >
            Masuk
          </button>
        </form>
      </main>
    </div>
  );
}
