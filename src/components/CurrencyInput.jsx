export default function CurrencyInput({
  id,
  value,
  onChange,
  placeholder = '0',
  className = '',
  disabled = false,
}) {
  const numVal = value === '' || value === null || value === undefined ? '' : Number(value);
  const formatted =
    numVal === '' || Number.isNaN(numVal)
      ? ''
      : Math.max(0, Math.floor(numVal)).toLocaleString('id-ID');

  const handleChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    if (digitsOnly === '') {
      onChange('');
      return;
    }
    onChange(Number(digitsOnly));
  };

  return (
    <div
      className={`flex min-h-11 items-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand-green)] ${
        disabled ? 'opacity-60 bg-[var(--surface-tint)]' : ''
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="mr-1.5 select-none text-xs font-bold text-[var(--ink-secondary)]"
      >
        Rp.
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={formatted}
        disabled={disabled}
        onChange={handleChange}
        placeholder={placeholder}
        className="w-full min-w-0 bg-transparent py-2 text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none"
      />
    </div>
  );
}
